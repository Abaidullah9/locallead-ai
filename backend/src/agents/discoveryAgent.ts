import crypto from 'crypto';
import { Lead } from '../types/index.js';
import { storage } from '../db/storage.js';
import { get } from '../lib/http.js';
import { normalizePhone } from '../lib/phone.js';
import { tagsForCategory, labelForTag } from './meta.js';

export interface DiscoveryResult {
  created: Lead[];
  scanned: number;
  source: string;
  skippedDuplicates: number;
  skippedNoContact: number;
}

interface CityGeo {
  name: string;
  lat: number;
  lon: number;
  bbox: [number, number, number, number]; // south, north, west, east
  cachedAt: number;
}

interface OsmRecord {
  placeId: string;
  osmType: 'node' | 'way' | 'relation';
  osmId: number;
  name: string;
  address: string;
  city: string;
  lat?: number;
  lon?: number;
  phone?: string;
  email?: string;
  website?: string;
  openingHours?: string;
  description?: string;
  tags: Record<string, string>;
  osmTag: string;
}

const SOCIAL_HOSTS = ['facebook.com', 'instagram.com', 'twitter.com', 'x.com', 'linkedin.com', 'tiktok.com', 'youtube.com'];
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const cityCache = new Map<string, CityGeo>();
let overpassDisabledUntil = 0;

function clean(value?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = String(value).trim();
  return trimmed.length > 1 ? trimmed : undefined;
}

function normalizeWebsite(raw?: string): { website?: string; social?: string } {
  const value = clean(raw);
  if (!value) return {};
  let url = value;
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (SOCIAL_HOSTS.some((s) => host === s || host.endsWith('.' + s))) {
      return { social: parsed.toString() };
    }
    if (!host.includes('.')) return {};
    return { website: parsed.toString() };
  } catch {
    return {};
  }
}

function buildAddress(address: Record<string, string> | undefined, fallbackCity: string): string {
  if (!address) return fallbackCity;
  const parts = [
    address.house_number,
    address.road || address.pedestrian || address.footway,
    address.suburb || address.neighbourhood,
    address.city || address.town || address.village || fallbackCity,
  ].filter(Boolean);
  return parts.join(', ') || fallbackCity;
}

function pickTag(tags: Record<string, string>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = clean(tags[key]);
    if (value) return value;
  }
  return undefined;
}

function osmPlaceId(type: string, id: number | string): string {
  const normalized = type === 'N' ? 'node' : type === 'W' ? 'way' : type === 'R' ? 'relation' : type;
  return 'osm:' + normalized + '/' + id;
}

export class DiscoveryAgent {
  /**
   * Finds real businesses around a city using only free, keyless open data.
   * Order of preference: Overpass (richest tags) -> Photon + Nominatim lookup.
   */
  async discover(campaign: {
    id: string;
    city: string;
    category: string;
    radiusKm: number;
    maxLeadsPerRun: number;
    requireContact?: boolean;
  }): Promise<DiscoveryResult> {
    const limit = Math.min(100, Math.max(1, campaign.maxLeadsPerRun || 20));
    const tags = tagsForCategory(campaign.category);
    storage.addLog(
      'DISCOVERY',
      'INFO',
      'Scanning OpenStreetMap for "' + campaign.category + '" in ' + campaign.city + ' (' + campaign.radiusKm + ' km radius)'
    );

    const geo = await this.geocodeCity(campaign.city);
    if (!geo) {
      storage.addLog('DISCOVERY', 'ERROR', 'Could not locate "' + campaign.city + '". Check the city name and internet connection.');
      return { created: [], scanned: 0, source: 'none', skippedDuplicates: 0, skippedNoContact: 0 };
    }

    const bbox = this.radiusBbox(geo, campaign.radiusKm || 10);
    let records: OsmRecord[] = [];
    let source = 'nominatim';

    if (Date.now() > overpassDisabledUntil && (await this.overpassReachable())) {
      try {
        records = await this.queryOverpass(bbox, tags, limit * 2);
        source = 'overpass';
      } catch (err: any) {
        overpassDisabledUntil = Date.now() + 1000 * 60 * 60 * 6;
        storage.addLog(
          'DISCOVERY',
          'WARN',
          'Overpass API became unreachable (' + (err?.message || 'timeout') + '). Using Photon + Nominatim instead.'
        );
      }
    }

    if (records.length === 0) {
      records = await this.queryPhoton(bbox, tags, limit * 3, geo);
      source = 'photon+nominatim';
    }

    const created: Lead[] = [];
    let skippedDuplicates = 0;
    let scanned = 0;
    let skippedNoContact = 0;
    const requireContact = campaign.requireContact !== false;

    for (const record of records) {
      if (created.length >= limit) break;
      scanned += 1;

      if (storage.isSuppressed(record.email, record.phone)) continue;

      // A lead nobody can contact is noise — only keep reachable businesses.
      if (requireContact && !record.phone && !record.email && !record.website) {
        skippedNoContact += 1;
        continue;
      }

      const existing = storage.findDuplicate({
        placeId: record.placeId,
        email: record.email,
        phone: record.phone,
        name: record.name,
        city: record.city,
      });
      if (existing) {
        skippedDuplicates += 1;
        continue;
      }

      const websiteInfo = normalizeWebsite(record.website);
      const lead = this.buildLead(record, campaign, websiteInfo, source);
      storage.saveLead(lead);
      created.push(lead);
    }

    storage.addLog(
      'DISCOVERY',
      created.length > 0 ? 'SUCCESS' : 'WARN',
      created.length > 0
        ? 'Added ' + created.length + ' contactable businesses from OpenStreetMap (' +
          skippedDuplicates + ' duplicates, ' + skippedNoContact + ' without contact info skipped)'
        : 'No new contactable businesses found (scanned ' + scanned + ', ' + skippedDuplicates +
          ' already saved, ' + skippedNoContact + ' with no contact info). Try a wider radius, another category, or turn off "require contact info".'
    );

    return { created, scanned, source, skippedDuplicates, skippedNoContact };
  }

  /** Re-fetch the exact OSM element so contact details are current. */
  async refresh(lead: Lead): Promise<Partial<Lead> | null> {
    if (lead.source !== 'osm' || !lead.osmType || !lead.osmId) return null;
    const prefix = lead.osmType === 'node' ? 'N' : lead.osmType === 'way' ? 'W' : 'R';
    const result = await this.lookupOsmIds([prefix + lead.osmId]);
    const record = result[0];
    if (!record) return null;

    const websiteInfo = normalizeWebsite(record.website);
    return {
      name: record.name || lead.name,
      address: record.address || lead.address,
      phone: record.phone || undefined,
      phoneE164: normalizePhone(record.phone),
      email: record.email || undefined,
      websiteUrl: websiteInfo.website,
      socialLinks: websiteInfo.social ? [websiteInfo.social] : [],
      openingHours: record.openingHours,
      description: record.description,
      latitude: record.lat,
      longitude: record.lon,
      lastSyncedAt: new Date().toISOString(),
    };
  }

  private buildLead(
    record: OsmRecord,
    campaign: { id: string; city: string; category: string },
    websiteInfo: { website?: string; social?: string },
    source: string
  ): Lead {
    const now = new Date().toISOString();
    const phone = record.phone;
    return {
      id: crypto.randomUUID(),
      placeId: record.placeId,
      osmType: record.osmType,
      osmId: record.osmId,
      source: 'osm',
      sourceUrl: 'https://www.openstreetmap.org/' + record.osmType + '/' + record.osmId,
      campaignId: campaign.id,
      name: record.name,
      category: campaign.category,
      city: campaign.city,
      address: record.address,
      latitude: record.lat,
      longitude: record.lon,
      phone,
      phoneE164: normalizePhone(phone),
      email: record.email,
      emailVerified: false,
      websiteUrl: websiteInfo.website,
      websiteStatus: websiteInfo.website ? 'UNKNOWN' : 'NO_WEBSITE',
      detectedGaps: [],
      opportunity: 'Modern web presence & automation',
      techStackFound: [],
      hasOnlineBooking: false,
      hasOnlineOrdering: false,
      isMobileResponsive: false,
      socialLinks: websiteInfo.social ? [websiteInfo.social] : [],
      openingHours: record.openingHours,
      description: record.description,
      score: 0,
      scoreBreakdown: {
        noWebsite: 0,
        outdatedOrBroken: 0,
        missingBooking: 0,
        reachablePhone: 0,
        verifiedEmail: 0,
        socialPresence: 0,
        profileComplete: 0,
      },
      pitches: {},
      outreach: { channel: 'NONE', status: 'PENDING', attempts: 0 },
      status: 'DISCOVERED',
      unsubscribeToken: crypto.randomBytes(10).toString('hex'),
      createdAt: now,
      updatedAt: now,
      lastSyncedAt: now,
    };
  }

  private async geocodeCity(city: string): Promise<CityGeo | null> {
    const key = city.toLowerCase().trim();
    const cached = cityCache.get(key);
    if (cached && Date.now() - cached.cachedAt < 1000 * 60 * 60 * 24) return cached;

    try {
      const fetchCity = async (query: string) => {
        const url =
          'https://nominatim.openstreetmap.org/search?q=' +
          encodeURIComponent(query) +
          '&format=jsonv2&limit=1&addressdetails=1';
        const response = await get(url);
        const list = Array.isArray(response.data) ? response.data : [];
        return list[0];
      };
      const first = (await fetchCity(city + ', Pakistan')) || (await fetchCity(city));
      if (!first) return null;
      const bb = (first.boundingbox || []).map(Number);
      const geo: CityGeo = {
        name: first.display_name || city,
        lat: Number(first.lat),
        lon: Number(first.lon),
        bbox: [bb[0], bb[1], bb[2], bb[3]],
        cachedAt: Date.now(),
      };
      if (geo.bbox.some((n) => !Number.isFinite(n))) {
        geo.bbox = [geo.lat - 0.3, geo.lat + 0.3, geo.lon - 0.3, geo.lon + 0.3];
      }
      cityCache.set(key, geo);
      return geo;
    } catch (err: any) {
      storage.addLog('DISCOVERY', 'ERROR', 'City lookup failed for ' + city + ': ' + err.message);
      return null;
    }
  }

  /** Square bounding box of the requested radius around the city centre. */
  private radiusBbox(geo: CityGeo, radiusKm: number): [number, number, number, number] {
    const latDelta = Math.min(0.5, radiusKm / 111);
    const lonDelta = Math.min(0.5, radiusKm / (111 * Math.max(0.2, Math.cos((geo.lat * Math.PI) / 180))));
    return [geo.lat - latDelta, geo.lat + latDelta, geo.lon - lonDelta, geo.lon + lonDelta];
  }

  /** One quick 5s probe — on blocked networks we never waste time again. */
  private async overpassReachable(): Promise<boolean> {
    try {
      const response = await get('https://overpass-api.de/api/status', { timeout: 5000, polite: false });
      const text = String(response.data || '');
      return response.status === 200 && /Connected as/.test(text);
    } catch {
      overpassDisabledUntil = Date.now() + 1000 * 60 * 60 * 6;
      storage.addLog('DISCOVERY', 'INFO', 'Overpass API is not reachable here — using the faster Photon + Nominatim pipeline.');
      return false;
    }
  }

  private async queryOverpass(
    bbox: [number, number, number, number],
    tags: string[],
    limit: number
  ): Promise<OsmRecord[]> {
    const [south, north, west, east] = bbox;
    const clauses = tags
      .map((tag) => {
        const [key, value] = tag.split(':');
        return 'nwr["' + key + '"="' + value + '"](' + south + ',' + west + ',' + north + ',' + east + ');';
      })
      .join('\n');
    const query = '[out:json][timeout:25];(' + clauses + ');out center tags ' + limit + ';';

    let lastError: Error | undefined;
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const response = await get(endpoint + '?data=' + encodeURIComponent(query), { timeout: 15000 });
        const elements = response.data?.elements;
        if (!Array.isArray(elements)) throw new Error('Unexpected Overpass payload');
        return elements.map((el: any) => this.fromOverpass(el, tags)).filter((r: OsmRecord | null): r is OsmRecord => Boolean(r));
      } catch (err: any) {
        lastError = err;
      }
    }
    throw lastError || new Error('Overpass unavailable');
  }

  private fromOverpass(el: any, tagsRequested: string[]): OsmRecord | null {
    const tags: Record<string, string> = el.tags || {};
    const name = clean(tags.name) || clean(tags['name:en']) || clean(tags.brand);
    if (!name) return null;
    const osmType = el.type === 'node' ? 'node' : el.type === 'way' ? 'way' : 'relation';
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    const osmTag =
      tagsRequested.find((t) => {
        const [k, v] = t.split(':');
        return tags[k] === v;
      }) || '';

    return {
      placeId: osmPlaceId(osmType, el.id),
      osmType,
      osmId: Number(el.id),
      name,
      address: buildAddress(tags, ''),
      city: clean(tags['addr:city']) || '',
      lat,
      lon,
      phone: pickTag(tags, ['phone', 'contact:phone', 'mobile', 'contact:mobile', 'contact:whatsapp', 'whatsapp', 'phone:mobile']),
      email: pickTag(tags, ['email', 'contact:email']),
      website: pickTag(tags, ['website', 'contact:website', 'url']),
      openingHours: clean(tags.opening_hours),
      description: clean(tags.description),
      tags,
      osmTag,
    };
  }

  private async queryPhoton(
    bbox: [number, number, number, number],
    tags: string[],
    perTagLimit: number,
    geo: CityGeo
  ): Promise<OsmRecord[]> {
    const [south, north, west, east] = bbox;
    const features: any[] = [];
    const seen = new Set<string>();

    // Photon caps a single request at 50 results, so split larger areas into a
    // 2x2 grid. That roughly quadruples the number of businesses we can see.
    const latSpan = north - south;
    const lonSpan = east - west;
    const wide = latSpan > 0.12 || lonSpan > 0.12;
    const tiles: Array<[number, number, number, number]> = wide
      ? [
          [south, south + latSpan / 2, west, west + lonSpan / 2],
          [south, south + latSpan / 2, west + lonSpan / 2, east],
          [south + latSpan / 2, north, west, west + lonSpan / 2],
          [south + latSpan / 2, north, west + lonSpan / 2, east],
        ]
      : [bbox];
    const perCall = Math.min(50, Math.max(10, Math.ceil(perTagLimit / (wide ? 2 : 1))));

    for (const tile of tiles) {
      for (const tag of tags) {
        try {
          const url =
            'https://photon.komoot.io/api/?q=' +
            encodeURIComponent(tag.split(':')[1].replace(/_/g, ' ')) +
            '&limit=' + perCall +
            '&bbox=' + [tile[2], tile[0], tile[3], tile[1]].join(',') +
            '&osm_tag=' + encodeURIComponent(tag) +
            '&lang=en';
          const response = await get(url);
          const list = response.data?.features;
          if (!Array.isArray(list)) continue;
          for (const feature of list) {
            const props = feature.properties || {};
            const id = osmPlaceId(props.osm_type || 'N', props.osm_id);
            if (seen.has(id)) continue;
            seen.add(id);
            features.push(feature);
          }
        } catch (err: any) {
          storage.addLog('DISCOVERY', 'WARN', 'Photon search failed for ' + tag + ': ' + err.message);
        }
      }
    }

    if (features.length === 0) return [];

    const ids = features
      .map((f) => {
        const type = f.properties?.osm_type === 'W' ? 'W' : f.properties?.osm_type === 'R' ? 'R' : 'N';
        return type + f.properties?.osm_id;
      })
      .filter((id) => !id.includes('undefined'));

    const details = await this.lookupOsmIds(ids);

    // Merge: Nominatim details (contact tags) + Photon geometry/name fallback.
    const detailsByKey = new Map(details.map((d) => [d.placeId, d]));
    const merged: OsmRecord[] = [];

    for (const feature of features) {
      const props = feature.properties || {};
      const type = props.osm_type === 'W' ? 'way' : props.osm_type === 'R' ? 'relation' : 'node';
      const placeId = osmPlaceId(type, props.osm_id);
      const detail = detailsByKey.get(placeId);
      const coords = feature.geometry?.coordinates;
      const name = clean(detail?.name) || clean(props.name);
      if (!name) continue;

      if (detail) {
        merged.push(detail);
      } else {
        merged.push({
          placeId,
          osmType: type,
          osmId: Number(props.osm_id),
          name,
          address: buildAddress(
            {
              housenumber: props.housenumber,
              road: props.street,
              city: props.city || props.district,
              postcode: props.postcode,
            },
            geo.name
          ),
          city: props.city || '',
          lat: coords?.[1],
          lon: coords?.[0],
          tags: {},
          osmTag: (props.osm_key || '') + ':' + (props.osm_value || ''),
        });
      }
    }

    return merged;
  }

  /** Nominatim lookup accepts up to 50 OSM ids per request. */
  private async lookupOsmIds(ids: string[]): Promise<OsmRecord[]> {
    const out: OsmRecord[] = [];
    const unique = Array.from(new Set(ids)).filter((id) => /^[NWR]\d+$/.test(id));
    for (let i = 0; i < unique.length; i += 50) {
      const chunk = unique.slice(i, i + 50);
      try {
        const url =
          'https://nominatim.openstreetmap.org/lookup?osm_ids=' +
          chunk.join(',') +
          '&format=jsonv2&extratags=1&addressdetails=1';
        const response = await get(url);
        const list = Array.isArray(response.data) ? response.data : [];
        for (const item of list) {
          const tags: Record<string, string> = item.extratags || {};
          const type = item.osm_type === 'way' ? 'way' : item.osm_type === 'relation' ? 'relation' : 'node';
          const name = clean(item.name) || clean(item.display_name?.split(',')[0]);
          if (!name) continue;
          out.push({
            placeId: osmPlaceId(type, item.osm_id),
            osmType: type,
            osmId: Number(item.osm_id),
            name,
            address: buildAddress(item.address, ''),
            city: item.address?.city || item.address?.town || item.address?.village || '',
            lat: Number(item.lat),
            lon: Number(item.lon),
            phone: pickTag(tags, ['phone', 'contact:phone', 'mobile', 'contact:mobile', 'contact:whatsapp', 'whatsapp', 'phone:mobile']),
            email: pickTag(tags, ['email', 'contact:email']),
            website: pickTag(tags, ['website', 'contact:website', 'url']),
            openingHours: clean(tags.opening_hours),
            description: clean(tags.description),
            tags,
            osmTag: (item.category || '') + ':' + (item.type || ''),
          });
        }
      } catch (err: any) {
        storage.addLog('DISCOVERY', 'WARN', 'OSM detail lookup failed: ' + err.message);
      }
    }
    return out;
  }
}

export const discoveryAgent = new DiscoveryAgent();
