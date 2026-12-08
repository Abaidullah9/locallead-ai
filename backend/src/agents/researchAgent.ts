import { Lead } from '../types/index.js';
import { storage } from '../db/storage.js';
import { normalizePhone } from '../lib/phone.js';
import { emailVerifier } from './emailVerifier.js';
import { WebsiteAuditResult } from './websiteAgent.js';


export interface DeepResearchResult {
  email?: string;
  emailVerified: boolean;
  emailMx?: string;
  phone?: string;
  phoneE164?: string;
  hasOnlineBooking: boolean;
  hasOnlineOrdering: boolean;
  isMobileResponsive: boolean;
  detectedGaps: string[];
  opportunity: string;
  socialLinks: string[];
  techStack: string[];
}

const CATEGORY_PLAYBOOK: Array<{
  match: string[];
  missing: string;
  opportunity: string;
  noWebsiteOpportunity: string;
  noWebsite: string;
}> = [
  {
    match: ['restaurant', 'cafe', 'food', 'bakery', 'fast'],
    missing: 'No direct online ordering or table reservation — customers must call or use commission-heavy delivery apps',
    opportunity: 'Direct online ordering & digital menu',
    noWebsiteOpportunity: 'a website with direct online ordering',
    noWebsite: 'No website: guests cannot see the menu, timings or book a table before visiting',
  },
  {
    match: ['pharma', 'chemist', 'medical store', 'medical hall'],
    missing: 'No online stock check or refill request — customers must visit or call for every order',
    opportunity: 'Online medicine ordering & WhatsApp refills',
    noWebsiteOpportunity: 'a website with online medicine ordering & WhatsApp refills',
    noWebsite: 'No website: patients cannot check stock, prices or request a refill online',
  },
  {
    match: ['clinic', 'hospital', 'medical', 'doctor', 'dental', 'diagnostic'],
    missing: 'No online appointment booking — the front desk handles every booking by phone',
    opportunity: 'Patient appointment booking portal',
    noWebsiteOpportunity: 'a website with online appointment booking',
    noWebsite: 'No website: patients cannot check doctors, timings or book an appointment online',
  },
  {
    match: ['cloth', 'boutique', 'fashion', 'apparel', 'shoe', 'jewel'],
    missing: 'No shoppable catalogue — the full collection only exists in-store or on social media',
    opportunity: 'Mobile-first e-commerce catalogue',
    noWebsiteOpportunity: 'a website with a shoppable catalogue',
    noWebsite: 'No website: the collection is invisible to customers searching online',
  },
  {
    match: ['salon', 'spa', 'beauty', 'hair'],
    missing: 'No online booking — every appointment is coordinated manually over calls or DMs',
    opportunity: 'Appointment booking & service menu',
    noWebsiteOpportunity: 'a website with online booking',
    noWebsite: 'No website: clients cannot see services, prices or book a slot',
  },
  {
    match: ['gym', 'fitness', 'sport'],
    missing: 'No online membership signup or class schedule',
    opportunity: 'Membership signup & class schedule',
    noWebsiteOpportunity: 'a website with membership signup',
    noWebsite: 'No website: membership plans and timings are not discoverable online',
  },
  {
    match: ['hotel', 'guest', 'tourism'],
    missing: 'No direct booking engine — every reservation goes through OTA commissions',
    opportunity: 'Direct room booking engine',
    noWebsiteOpportunity: 'a website with direct room booking',
    noWebsite: 'No website: rooms can only be booked through commission-based platforms',
  },
  {
    match: ['shop', 'retail', 'store', 'supermarket', 'electronics', 'furniture', 'mall'],
    missing: 'No online catalogue or enquiry flow — stock cannot be browsed remotely',
    opportunity: 'Online catalogue & enquiry checkout',
    noWebsiteOpportunity: 'a website with an online catalogue',
    noWebsite: 'No website: inventory cannot be discovered or enquired about online',
  },
  {
    match: ['car', 'auto', 'workshop'],
    missing: 'No service booking or parts enquiry form',
    opportunity: 'Service booking & parts catalogue',
    noWebsiteOpportunity: 'a website with service booking',
    noWebsite: 'No website: services and stock are not searchable online',
  },
  {
    match: ['estate', 'property', 'real'],
    missing: 'No searchable listings or lead-capture form',
    opportunity: 'Property listings & lead capture',
    noWebsiteOpportunity: 'a website with searchable listings',
    noWebsite: 'No website: listings live only in social posts and cannot be filtered',
  },
  {
    match: ['travel'],
    missing: 'No online enquiry or package booking flow',
    opportunity: 'Package catalogue & enquiry funnel',
    noWebsiteOpportunity: 'a website with package enquiries',
    noWebsite: 'No website: packages cannot be compared or booked online',
  },
  {
    match: ['law', 'legal', 'office'],
    missing: 'No service pages or consultation booking',
    opportunity: 'Practice website & consultation booking',
    noWebsiteOpportunity: 'a website with service pages & consultation booking',
    noWebsite: 'No website: credibility and services are invisible to search traffic',
  },
  {
    match: ['school', 'college', 'education', 'academy'],
    missing: 'No online admission enquiry or fee information',
    opportunity: 'Admissions portal & programme pages',
    noWebsiteOpportunity: 'a website with admissions information',
    noWebsite: 'No website: admissions and programmes are not discoverable online',
  },
];

export class ResearchAgent {
  /** Enriches a lead with the contacts and gaps we can actually prove. */
  async research(lead: Lead, audit: WebsiteAuditResult): Promise<DeepResearchResult> {
    storage.addLog('RESEARCH', 'INFO', 'Researching contact channels & opportunity for "' + lead.name + '"');

    const gaps: string[] = [...audit.detectedGaps];
    const socialLinks = Array.from(new Set([...(lead.socialLinks || []), ...audit.socialLinks]));
    const playbook = this.playbookFor(lead.category);

    // ---- Contact email: only what was published, then MX-verified ----
    const candidates: string[] = [];
    if (lead.email) candidates.push(lead.email);
    const siteHost = this.hostOf(lead.websiteUrl);
    const sameDomain = audit.emails.filter((e) => siteHost && e.endsWith('@' + siteHost));
    const otherDomain = audit.emails.filter((e) => !sameDomain.includes(e));
    candidates.push(...sameDomain, ...otherDomain);

    let email: string | undefined;
    let emailVerified = false;
    let emailMx: string | undefined;

    for (const candidate of Array.from(new Set(candidates)).slice(0, 4)) {
      const result = await emailVerifier.verify(candidate);
      if (result.isValid) {
        email = result.email;
        emailVerified = true;
        emailMx = result.mxRecord;
        break;
      }
    }
    if (!email && lead.email) {
      // Keep the published address visible even if its mail server looks broken.
      email = lead.email;
    }

    // ---- Phone: prefer published source, else the website's tel: links ----
    let phone: string | undefined = lead.phone || audit.phones[0] || undefined;
    if (!phone && lead.websiteUrl) phone = audit.phones[0];
    const phoneE164 = normalizePhone(phone);
    if (!phoneE164) phone = undefined;

    // ---- Gaps ----
    if (!lead.websiteUrl) {
      gaps.unshift(playbook.noWebsite);
    } else {
      if (!audit.hasOnlineOrdering && !audit.hasOnlineBooking && audit.status !== 'POTENTIALLY_BROKEN') {
        gaps.push(playbook.missing);
      }
      if (!audit.hasContactForm && audit.status === 'HAS_WEBSITE') {
        gaps.push('No contact or enquiry form on the landing page');
      }
      if (audit.techStack.length > 0) {
        gaps.push('Built on ' + audit.techStack.slice(0, 3).join(' + ') + ' — needs a modern stack for speed & SEO');
      }
    }

    // ---- Primary opportunity ----
    let opportunity = playbook.opportunity;
    if (!lead.websiteUrl) {
      opportunity = playbook.noWebsiteOpportunity;
    } else if (audit.status === 'POTENTIALLY_BROKEN' || audit.status === 'OUTDATED') {
      opportunity = 'Website rebuild & speed upgrade';
    } else if (audit.status === 'POOR_MOBILE') {
      opportunity = 'Mobile-first redesign';
    } else if (lead.websiteUrl && (audit.hasOnlineOrdering || audit.hasOnlineBooking)) {
      opportunity = 'Website modernisation & conversion optimisation';
    }

    storage.addLog(
      'RESEARCH',
      'SUCCESS',
      '"' + lead.name + '" — ' +
        (email ? 'email ' + email + (emailVerified ? ' (MX verified)' : ' (unverified)') : 'no email found') +
        ', ' + (phone ? 'phone ' + phone : 'no phone') +
        ', ' + gaps.length + ' gap(s)'
    );

    return {
      email,
      emailVerified,
      emailMx,
      phone,
      phoneE164,
      hasOnlineBooking: audit.hasOnlineBooking,
      hasOnlineOrdering: audit.hasOnlineOrdering,
      isMobileResponsive: audit.isMobileResponsive,
      detectedGaps: Array.from(new Set(gaps)).slice(0, 8),
      opportunity,
      socialLinks: socialLinks.slice(0, 6),
      techStack: audit.techStack,
    };
  }

  private hostOf(url?: string): string | undefined {
    if (!url) return undefined;
    try {
      return new URL(url.startsWith('http') ? url : 'https://' + url).hostname.replace(/^www\./, '').toLowerCase();
    } catch {
      return undefined;
    }
  }

  private playbookFor(category: string) {
    const needle = (category || '').toLowerCase();
    return (
      CATEGORY_PLAYBOOK.find((entry) => entry.match.some((m) => needle.includes(m))) || {
        missing: 'No clear online conversion path (ordering, booking or enquiry)',
        opportunity: 'Modern website with a clear conversion path',
        noWebsiteOpportunity: 'a modern website with a clear conversion path',
        noWebsite: 'No website: customers searching online cannot find or contact this business',
      }
    );
  }

}

export const researchAgent = new ResearchAgent();
