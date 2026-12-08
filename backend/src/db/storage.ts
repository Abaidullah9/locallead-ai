import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import {
  Lead,
  CampaignConfig,
  SystemSettings,
  ActivityLog,
  ActivityAgent,
  ActivityLevel,
  RuntimeState,
  SuppressionEntry,
} from '../types/index.js';
import { normalizePhone } from '../lib/phone.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../../data');

const FILES = {
  leads: path.join(DATA_DIR, 'leads.json'),
  campaigns: path.join(DATA_DIR, 'campaigns.json'),
  settings: path.join(DATA_DIR, 'settings.json'),
  logs: path.join(DATA_DIR, 'logs.json'),
  suppression: path.join(DATA_DIR, 'suppression.json'),
  runtime: path.join(DATA_DIR, 'runtime.json'),
};

const todayKey = () => new Date().toISOString().slice(0, 10);

export const DEFAULT_SETTINGS: SystemSettings = {
  autoPilotEnabled: true,
  minScoreThreshold: 55,
  maxEmailsPerDay: 40,
  dripIntervalMinutes: 5,
  outreachChannel: 'EMAIL',
  senderName: process.env.SENDER_NAME || 'Your Name',
  senderEmail: process.env.SENDER_EMAIL || process.env.SMTP_USER || '',
  senderTitle: process.env.SENDER_TITLE || 'Web Developer & Automation Specialist',
  portfolioLink: '',
  servicesOffered: [
    'Custom website design & development',
    'Online ordering & digital menus',
    'Appointment & table booking systems',
    'Speed, SEO and mobile responsiveness',
    'Backend APIs & database integrations',
  ],
  llmProvider: 'gemini',
  llmModel: '',
  llmApiKey: process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY || '',
  smtpHost: process.env.SMTP_HOST || 'smtp.gmail.com',
  smtpPort: Number(process.env.SMTP_PORT) || 587,
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpSecure: false,
};

export const DEFAULT_CAMPAIGNS: CampaignConfig[] = [
  {
    id: 'camp-lahore-restaurants',
    name: 'Lahore Restaurants & Cafes',
    city: 'Lahore',
    category: 'Restaurants & Cafes',
    radiusKm: 12,
    serviceToPitch: 'Direct online ordering & digital menu',
    autoOutreach: false,
    requireContact: true,
    minScoreToContact: 55,
    maxLeadsPerRun: 20,
    isActive: true,
    intervalMinutes: 180,
  },
  {
    id: 'camp-karachi-clinics',
    name: 'Karachi Clinics & Diagnostics',
    city: 'Karachi',
    category: 'Clinics & Hospitals',
    radiusKm: 15,
    serviceToPitch: 'Patient appointment booking portal',
    autoOutreach: false,
    requireContact: true,
    minScoreToContact: 55,
    maxLeadsPerRun: 20,
    isActive: true,
    intervalMinutes: 240,
  },
  {
    id: 'camp-islamabad-boutiques',
    name: 'Islamabad Boutiques & Fashion',
    city: 'Islamabad',
    category: 'Clothing & Boutiques',
    radiusKm: 10,
    serviceToPitch: 'Mobile-first e-commerce catalogue',
    autoOutreach: false,
    requireContact: true,
    minScoreToContact: 55,
    maxLeadsPerRun: 15,
    isActive: true,
    intervalMinutes: 300,
  },
];

function newToken(): string {
  return crypto.randomBytes(10).toString('hex');
}

function emptyRuntime(): RuntimeState {
  return { date: todayKey(), sentToday: 0 };
}

function readJson<T>(file: string, fallback: T): T {
  try {
    if (!fs.existsSync(file)) return fallback;
    const raw = fs.readFileSync(file, 'utf-8').trim();
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    console.error('[storage] Failed to read ' + path.basename(file) + ':', err);
    return fallback;
  }
}

function writeJsonAtomic(file: string, data: unknown): void {
  const payload = JSON.stringify(data, null, 2);
  const tmp = file + '.tmp';
  try {
    fs.writeFileSync(tmp, payload, 'utf-8');
    try {
      fs.renameSync(tmp, file);
    } catch {
      fs.writeFileSync(file, payload, 'utf-8');
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* ignore */
      }
    }
  } catch (err) {
    console.error('[storage] Failed to write ' + path.basename(file) + ':', err);
  }
}

/** Fill fields that older persisted leads may not have. */
export function normalizeLead(raw: Partial<Lead>): Lead {
  const now = new Date().toISOString();
  const breakdown = {
    noWebsite: 0,
    outdatedOrBroken: 0,
    missingBooking: 0,
    reachablePhone: 0,
    verifiedEmail: 0,
    socialPresence: 0,
    profileComplete: 0,
    ...(raw.scoreBreakdown || {}),
  } as Lead['scoreBreakdown'];

  return {
    id: raw.id || crypto.randomUUID(),
    placeId: raw.placeId || 'manual:' + crypto.randomUUID(),
    osmType: raw.osmType,
    osmId: raw.osmId,
    source: raw.source || 'osm',
    sourceUrl: raw.sourceUrl,
    campaignId: raw.campaignId,
    name: raw.name || 'Unknown business',
    category: raw.category || 'General',
    city: raw.city || '',
    address: raw.address || '',
    latitude: raw.latitude,
    longitude: raw.longitude,
    phone: raw.phone,
    phoneE164: raw.phoneE164 || normalizePhone(raw.phone),
    email: raw.email,
    emailVerified: raw.emailVerified ?? false,
    emailMx: raw.emailMx,
    websiteUrl: raw.websiteUrl,
    websiteStatus: raw.websiteStatus || 'UNKNOWN',
    detectedGaps: raw.detectedGaps || [],
    opportunity: raw.opportunity || 'Modern web presence & automation',
    techStackFound: raw.techStackFound || [],
    hasOnlineBooking: raw.hasOnlineBooking ?? false,
    hasOnlineOrdering: raw.hasOnlineOrdering ?? false,
    isMobileResponsive: raw.isMobileResponsive ?? false,
    socialLinks: raw.socialLinks || [],
    openingHours: raw.openingHours,
    description: raw.description,
    loadTimeMs: raw.loadTimeMs,
    score: raw.score || 0,
    scoreBreakdown: breakdown,
    pitches: raw.pitches || {},
    outreach: {
      channel: raw.outreach?.channel || 'NONE',
      status: raw.outreach?.status || 'PENDING',
      sentAt: raw.outreach?.sentAt,
      openedAt: raw.outreach?.openedAt,
      recipientEmail: raw.outreach?.recipientEmail,
      recipientPhone: raw.outreach?.recipientPhone,
      messageId: raw.outreach?.messageId,
      errorMessage: raw.outreach?.errorMessage,
      attempts: raw.outreach?.attempts ?? 0,
      lastAttemptAt: raw.outreach?.lastAttemptAt,
    },
    status: raw.status || 'DISCOVERED',
    notes: raw.notes,
    unsubscribeToken: raw.unsubscribeToken || newToken(),
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
    lastSyncedAt: raw.lastSyncedAt,
  };
}

class StorageEngine {
  private leads = new Map<string, Lead>();
  private campaigns = new Map<string, CampaignConfig>();
  private settings: SystemSettings = { ...DEFAULT_SETTINGS };
  private logs: ActivityLog[] = [];
  private suppression: SuppressionEntry[] = [];
  private runtime: RuntimeState = emptyRuntime();

  private pending = new Set<keyof typeof FILES>();
  private flushTimer: NodeJS.Timeout | null = null;

  constructor() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    this.loadAll();
  }

  private loadAll(): void {
    // Settings
    const storedSettings = readJson<Partial<SystemSettings> | null>(FILES.settings, null);
    if (storedSettings) {
      this.settings = { ...DEFAULT_SETTINGS, ...storedSettings };
    } else {
      this.flushNow('settings');
    }

    // Campaigns
    const storedCampaigns = readJson<CampaignConfig[] | null>(FILES.campaigns, null);
    if (storedCampaigns && Array.isArray(storedCampaigns) && storedCampaigns.length > 0) {
      storedCampaigns.forEach((c) => this.campaigns.set(c.id, c));
    } else {
      DEFAULT_CAMPAIGNS.forEach((c) => this.campaigns.set(c.id, c));
      this.flushNow('campaigns');
    }

    // Leads
    const storedLeads = readJson<Partial<Lead>[]>(FILES.leads, []);
    if (Array.isArray(storedLeads)) {
      storedLeads.forEach((raw) => {
        const lead = normalizeLead(raw);
        this.leads.set(lead.id, lead);
      });
    }

    // Logs
    const storedLogs = readJson<ActivityLog[]>(FILES.logs, []);
    if (Array.isArray(storedLogs)) this.logs = storedLogs.slice(0, 1000);

    // Suppression
    const storedSuppression = readJson<SuppressionEntry[]>(FILES.suppression, []);
    if (Array.isArray(storedSuppression)) this.suppression = storedSuppression;

    // Runtime counters
    this.runtime = readJson<RuntimeState>(FILES.runtime, emptyRuntime());
    this.rolloverRuntimeDay();
  }

  // ---------------------------------------------------------------- leads
  getLeads(): Lead[] {
    return Array.from(this.leads.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  getLead(id: string): Lead | undefined {
    return this.leads.get(id);
  }

  findByPlaceId(placeId: string): Lead | undefined {
    for (const lead of this.leads.values()) {
      if (lead.placeId === placeId) return lead;
    }
    return undefined;
  }

  findByEmail(email?: string): Lead | undefined {
    if (!email) return undefined;
    const needle = email.trim().toLowerCase();
    for (const lead of this.leads.values()) {
      if (lead.email && lead.email.trim().toLowerCase() === needle) return lead;
    }
    return undefined;
  }

  findByPhone(phone?: string): Lead | undefined {
    const norm = normalizePhone(phone);
    if (!norm) return undefined;
    for (const lead of this.leads.values()) {
      if (lead.phoneE164 === norm) return lead;
    }
    return undefined;
  }

  /** Detect an existing lead by OSM key, contact details or name+city. */
  findDuplicate(candidate: Pick<Lead, 'placeId' | 'email' | 'phone' | 'name' | 'city'>): Lead | undefined {
    const byPlace = this.findByPlaceId(candidate.placeId);
    if (byPlace) return byPlace;
    const byEmail = this.findByEmail(candidate.email);
    if (byEmail) return byEmail;
    const byPhone = this.findByPhone(candidate.phone);
    if (byPhone) return byPhone;

    const keyOf = (name: string, city: string, address: string) =>
      (name + '|' + city + '|' + (address || '')).toLowerCase().replace(/[^a-z0-9|]/g, '');
    const key = keyOf(candidate.name, candidate.city, '');
    for (const lead of this.leads.values()) {
      const address = (lead.address || '').toLowerCase();
      const sameCity = lead.city.toLowerCase() === candidate.city.toLowerCase();
      const sameName = lead.name.toLowerCase() === candidate.name.toLowerCase();
      if (sameCity && sameName && (!address || address === key.split('|')[2])) return lead;
    }
    return undefined;
  }

  saveLead(lead: Lead): Lead {
    const normalized = normalizeLead(lead);
    normalized.updatedAt = new Date().toISOString();
    this.leads.set(normalized.id, normalized);
    this.scheduleFlush('leads');
    return normalized;
  }

  saveLeads(leads: Lead[]): void {
    const now = new Date().toISOString();
    leads.forEach((lead) => {
      lead.updatedAt = now;
      this.leads.set(lead.id, lead);
    });
    this.scheduleFlush('leads');
  }

  /** Only authored-by-us fields are overwritten; the caller passes a mutated lead. */
  deleteLead(id: string): boolean {
    const deleted = this.leads.delete(id);
    if (deleted) {
      this.pending.delete('leads');
      this.flushNow('leads');
    }
    return deleted;
  }

  // ------------------------------------------------------------ campaigns
  getCampaigns(): CampaignConfig[] {
    return Array.from(this.campaigns.values());
  }

  getCampaign(id: string): CampaignConfig | undefined {
    return this.campaigns.get(id);
  }

  saveCampaign(campaign: CampaignConfig): CampaignConfig {
    this.campaigns.set(campaign.id, campaign);
    this.scheduleFlush('campaigns');
    return campaign;
  }

  deleteCampaign(id: string): boolean {
    const deleted = this.campaigns.delete(id);
    if (deleted) {
      // Leads stay in the pipeline, but must not point at a campaign that no longer exists.
      for (const lead of this.leads.values()) {
        if (lead.campaignId === id) delete lead.campaignId;
      }
      // Destructive changes are flushed synchronously so a restart can never resurrect them.
      this.pending.delete('campaigns');
      this.pending.delete('leads');
      this.flushNow('campaigns');
      this.flushNow('leads');
    }
    return deleted;
  }

  // ------------------------------------------------------------- settings
  getSettings(): SystemSettings {
    return this.settings;
  }

  /** Partial update. Empty secret strings never erase an existing secret. */
  saveSettings(patch: Partial<SystemSettings>): SystemSettings {
    const next = { ...this.settings, ...patch };
    if (patch.smtpPass === '' || patch.smtpPass === undefined) next.smtpPass = this.settings.smtpPass;
    if (patch.llmApiKey === '' || patch.llmApiKey === undefined) next.llmApiKey = this.settings.llmApiKey;
    next.maxEmailsPerDay = Math.min(500, Math.max(1, Number(next.maxEmailsPerDay) || 40));
    next.dripIntervalMinutes = Math.min(240, Math.max(1, Number(next.dripIntervalMinutes) || 5));
    next.minScoreThreshold = Math.min(100, Math.max(0, Number(next.minScoreThreshold) || 55));
    this.settings = next;
    this.scheduleFlush('settings');
    return this.settings;
  }

  // ---------------------------------------------------------------- logs
  addLog(
    agent: ActivityAgent,
    level: ActivityLevel,
    message: string,
    details?: Record<string, unknown>
  ): ActivityLog {
    const item: ActivityLog = {
      id: crypto.randomBytes(6).toString('hex'),
      timestamp: new Date().toISOString(),
      agent,
      level,
      message,
      details,
    };
    this.logs.unshift(item);
    if (this.logs.length > 1000) this.logs.length = 1000;
    this.scheduleFlush('logs');
    return item;
  }

  getLogs(limit = 150): ActivityLog[] {
    return this.logs.slice(0, limit);
  }

  // --------------------------------------------------------- suppression
  getSuppression(): SuppressionEntry[] {
    return this.suppression;
  }

  isSuppressed(email?: string, phone?: string): boolean {
    const e = email?.trim().toLowerCase();
    const p = normalizePhone(phone);
    return this.suppression.some(
      (s) =>
        (e && s.email && s.email.toLowerCase() === e) ||
        (p && s.phone && s.phone === p)
    );
  }

  addSuppression(entry: SuppressionEntry): void {
    const duplicate = this.suppression.some(
      (s) =>
        (entry.email && s.email?.toLowerCase() === entry.email.toLowerCase()) ||
        (entry.phone && s.phone === normalizePhone(entry.phone))
    );
    if (duplicate) return;
    this.suppression.push({ ...entry, phone: entry.phone ? normalizePhone(entry.phone) : undefined });
    this.scheduleFlush('suppression');
  }

  // ------------------------------------------------------------- runtime
  private rolloverRuntimeDay(): void {
    const today = todayKey();
    if (this.runtime.date !== today) {
      this.runtime = { ...this.runtime, date: today, sentToday: 0 };
      this.scheduleFlush('runtime');
    }
  }

  getRuntime(): RuntimeState {
    this.rolloverRuntimeDay();
    return this.runtime;
  }

  updateRuntime(patch: Partial<RuntimeState>): RuntimeState {
    this.rolloverRuntimeDay();
    this.runtime = { ...this.runtime, ...patch };
    this.scheduleFlush('runtime');
    return this.runtime;
  }

  recordSend(): RuntimeState {
    this.rolloverRuntimeDay();
    this.runtime.sentToday += 1;
    this.runtime.lastSentAt = new Date().toISOString();
    this.scheduleFlush('runtime');
    return this.runtime;
  }

  // ----------------------------------------------------------- persistence
  private scheduleFlush(key: keyof typeof FILES): void {
    this.pending.add(key);
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.flush();
    }, 250);
  }

  flushNow(key: keyof typeof FILES): void {
    switch (key) {
      case 'leads':
        writeJsonAtomic(FILES.leads, Array.from(this.leads.values()));
        break;
      case 'campaigns':
        writeJsonAtomic(FILES.campaigns, Array.from(this.campaigns.values()));
        break;
      case 'settings':
        writeJsonAtomic(FILES.settings, this.settings);
        break;
      case 'logs':
        writeJsonAtomic(FILES.logs, this.logs.slice(0, 400));
        break;
      case 'suppression':
        writeJsonAtomic(FILES.suppression, this.suppression);
        break;
      case 'runtime':
        writeJsonAtomic(FILES.runtime, this.runtime);
        break;
    }
  }

  flush(): void {
    if (this.pending.size === 0) return;
    const keys = Array.from(this.pending);
    this.pending.clear();
    keys.forEach((key) => {
      try {
        this.flushNow(key);
      } catch (err) {
        console.error('[storage] flush failed for ' + key, err);
      }
    });
  }
}

export const storage = new StorageEngine();
export { DATA_DIR };
