import { storage } from '../db/storage.js';
import { discoveryAgent } from '../agents/discoveryAgent.js';
import { websiteAgent } from '../agents/websiteAgent.js';
import { researchAgent } from '../agents/researchAgent.js';
import { scoringAgent } from '../agents/scoringAgent.js';
import { pitchAgent } from '../agents/pitchAgent.js';
import { outreachAgent } from '../agents/outreachAgent.js';
import { CampaignConfig, Lead } from '../types/index.js';
import { runConcurrent } from '../lib/concurrent.js';

const TICK_MS = 30_000;
const STARTUP_GRACE_MS = 45_000;

export interface PipelineStatus {
  running: boolean;
  currentCampaign?: string;
  lastTickAt?: string;
  nextRuns: Array<{ campaignId: string; name: string; nextRunAt: string; isActive: boolean }>;
}

export class PipelineOrchestrator {
  private timer: NodeJS.Timeout | null = null;
  private sweeping = false;
  private startedAt = Date.now();
  private lastTickAt?: string;
  private runningCampaign?: string;
  private lastQueueAttempt = 0;

  startScheduler(): void {
    if (this.timer) clearInterval(this.timer);
    storage.addLog('SYSTEM', 'INFO', 'Autopilot scheduler online — checking every 30 seconds, running each campaign on its own interval.');

    this.timer = setInterval(() => {
      void this.tick();
    }, TICK_MS);

    // First tick after a short grace period so a restart never re-scans immediately.
    setTimeout(() => void this.tick(), STARTUP_GRACE_MS);
  }

  stopScheduler(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      storage.addLog('SYSTEM', 'INFO', 'Autopilot scheduler stopped.');
    }
  }

  private async tick(): Promise<void> {
    this.lastTickAt = new Date().toISOString();
    const settings = storage.getSettings();
    if (!settings.autoPilotEnabled || this.sweeping) return;

    try {
      await this.runDueCampaigns();
      await this.drainBacklog();
      await this.processQueue();
    } catch (err: any) {
      storage.addLog('SYSTEM', 'ERROR', 'Autopilot tick failed: ' + err.message);
    }
  }

  isDue(campaign: CampaignConfig): boolean {
    if (!campaign.isActive) return false;
    if (!campaign.lastRunAt) return true;
    const interval = Math.max(15, campaign.intervalMinutes || 180) * 60_000;
    return Date.now() - new Date(campaign.lastRunAt).getTime() >= interval;
  }

  async runDueCampaigns(): Promise<void> {
    const due = storage.getCampaigns().filter((c) => this.isDue(c));
    if (due.length === 0) return;
    storage.updateRuntime({ lastSweepAt: new Date().toISOString() });
    for (const campaign of due) {
      await this.runCampaign(campaign.id);
    }
  }

  async runAllActive(): Promise<Lead[]> {
    const results: Lead[] = [];
    for (const campaign of storage.getCampaigns().filter((c) => c.isActive)) {
      try {
        results.push(...(await this.runCampaign(campaign.id)));
      } catch (err: any) {
        storage.addLog('SYSTEM', 'ERROR', 'Campaign "' + campaign.name + '" failed: ' + err.message);
      }
    }
    return results;
  }

  async runCampaign(campaignId: string): Promise<Lead[]> {
    const campaign = storage.getCampaign(campaignId);
    if (!campaign) throw new Error('Campaign not found');
    if (this.sweeping || this.runningCampaign) {
      storage.addLog('SYSTEM', 'WARN', 'A campaign is already running — "' + campaign.name + '" queued for the next cycle.');
      return [];
    }

    this.sweeping = true;
    this.runningCampaign = campaign.id;

    try {
      storage.addLog('SYSTEM', 'INFO', 'Starting campaign "' + campaign.name + '" (' + campaign.city + ' · ' + campaign.category + ')');

      const discovery = await discoveryAgent.discover({
        id: campaign.id,
        city: campaign.city,
        category: campaign.category,
        radiusKm: campaign.radiusKm,
        maxLeadsPerRun: campaign.maxLeadsPerRun,
        requireContact: campaign.requireContact !== false,
      });

      // Enrich in parallel (bounded) so a big sweep does not block for minutes.
      const deadline = Date.now() + 75_000;
      const enrichedResults = await runConcurrent(
        discovery.created,
        4,
        (lead) => this.enrichLead(lead, campaign),
        deadline
      );
      const processed = enrichedResults.filter((lead): lead is Lead => Boolean(lead));

      campaign.lastRunAt = new Date().toISOString();
      campaign.lastResult = {
        ranAt: campaign.lastRunAt,
        discovered: discovery.created.length,
        enriched: processed.length,
        pitched: processed.filter((l) => l.status === 'PITCH_READY').length,
      };
      storage.saveCampaign(campaign);

      storage.addLog(
        'SYSTEM',
        'SUCCESS',
        'Campaign "' + campaign.name + '" finished: ' + discovery.created.length + ' discovered, ' +
          processed.filter((l) => l.status === 'PITCH_READY').length + ' pitches ready.'
      );

      return processed;
    } catch (err: any) {
      campaign.lastRunAt = new Date().toISOString();
      campaign.lastResult = {
        ranAt: campaign.lastRunAt,
        discovered: 0,
        enriched: 0,
        pitched: 0,
        error: err.message,
      };
      storage.saveCampaign(campaign);
      storage.addLog('SYSTEM', 'ERROR', 'Campaign "' + campaign.name + '" failed: ' + err.message);
      throw err;
    } finally {
      this.sweeping = false;
      this.runningCampaign = undefined;
    }
  }

  /** Website audit -> research -> score -> pitch. Safe to re-run (used by "Refresh details"). */
  async enrichLead(lead: Lead, campaign?: CampaignConfig): Promise<Lead | null> {
    try {
      const wasContacted = lead.outreach.status === 'SENT' || lead.status === 'CONTACTED';
      const audit = await websiteAgent.auditWebsite(lead);
      lead.websiteStatus = audit.status;
      lead.isMobileResponsive = audit.isMobileResponsive;
      lead.loadTimeMs = audit.loadTimeMs;
      if (audit.finalUrl && !lead.websiteUrl) lead.websiteUrl = audit.finalUrl;
      lead.status = 'AUDITED';

      const research = await researchAgent.research(lead, audit);
      lead.email = research.email;
      lead.emailVerified = research.emailVerified;
      lead.emailMx = research.emailMx;
      lead.phone = research.phone;
      lead.phoneE164 = research.phoneE164;
      lead.hasOnlineBooking = research.hasOnlineBooking;
      lead.hasOnlineOrdering = research.hasOnlineOrdering;
      lead.isMobileResponsive = research.isMobileResponsive;
      lead.detectedGaps = research.detectedGaps;
      lead.opportunity = research.opportunity;
      lead.socialLinks = research.socialLinks;
      lead.techStackFound = research.techStack;
      lead.status = 'SCORED';

      const scoring = scoringAgent.scoreLead(lead);
      lead.score = scoring.score;
      lead.scoreBreakdown = scoring.breakdown;

      const threshold = Math.max(
        0,
        campaign?.minScoreToContact ?? storage.getSettings().minScoreThreshold
      );
      const reachable = Boolean(lead.phoneE164 || (lead.email && lead.emailVerified));
      if (scoring.score >= threshold && reachable) {
        lead.pitches = await pitchAgent.generatePitch(lead, campaign?.serviceToPitch, campaign?.category);
        lead.status = wasContacted ? 'CONTACTED' : 'PITCH_READY';
      } else if (!wasContacted) {
        // Never leave a stale pitch attached to a lead that no longer qualifies.
        lead.pitches = {};
      }
      if (wasContacted) lead.status = 'CONTACTED';

      lead.lastSyncedAt = new Date().toISOString();
      return storage.saveLead(lead);
    } catch (err: any) {
      storage.addLog('SYSTEM', 'ERROR', 'Could not enrich "' + lead.name + '": ' + err.message);
      storage.saveLead(lead);
      return null;
    }
  }

  /** Finishes enrichment for leads that ran past the sweep's time budget. */
  async drainBacklog(): Promise<void> {
    const pending = storage
      .getLeads()
      .filter((lead) => lead.status === 'DISCOVERED')
      .slice(0, 8);
    if (pending.length === 0) return;

    storage.addLog('SYSTEM', 'INFO', 'Finishing website audits for ' + pending.length + ' lead(s) discovered earlier.');
    await runConcurrent(pending, 4, (lead) => {
      const campaign = lead.campaignId ? storage.getCampaign(lead.campaignId) : undefined;
      return this.enrichLead(lead, campaign);
    });
  }

  /** Re-fetch the live OSM record, then re-audit everything. */
  async refreshLead(leadId: string): Promise<Lead> {
    const lead = storage.getLead(leadId);
    if (!lead) throw new Error('Lead not found');

    storage.addLog('SYSTEM', 'INFO', 'Refreshing live details for "' + lead.name + '"');
    const previousPhone = lead.phone;
    const previousPhoneE164 = lead.phoneE164;
    const previousEmail = lead.email;
    const previousEmailVerified = lead.emailVerified;
    const previousEmailMx = lead.emailMx;
    const fresh = await discoveryAgent.refresh(lead);
    if (fresh) {
      Object.assign(lead, fresh);
      // OSM may have dropped a phone/email that the user added by hand. Never erase it on refresh.
      if (!fresh.phone || !lead.phoneE164) {
        lead.phone = previousPhone;
        lead.phoneE164 = previousPhoneE164;
      }
      if (!fresh.email) {
        lead.email = previousEmail;
        lead.emailVerified = previousEmailVerified;
        lead.emailMx = previousEmailMx;
      } else {
        lead.emailVerified = false;
        lead.emailMx = undefined;
      }
      storage.saveLead(lead);
    }

    const campaign = lead.campaignId ? storage.getCampaign(lead.campaignId) : undefined;
    const enriched = await this.enrichLead(lead, campaign);
    if (!enriched) throw new Error('Refresh failed — could not audit this lead right now');
    return enriched;
  }

  async regeneratePitch(leadId: string): Promise<Lead> {
    const lead = storage.getLead(leadId);
    if (!lead) throw new Error('Lead not found');
    const campaign = lead.campaignId ? storage.getCampaign(lead.campaignId) : undefined;
    lead.pitches = await pitchAgent.generatePitch(lead, campaign?.serviceToPitch, campaign?.category);
    lead.status = lead.outreach.status === 'SENT' ? 'CONTACTED' : 'PITCH_READY';
    return storage.saveLead(lead);
  }

  /**
   * Sends at most one email per tick, strictly respecting the daily cap and drip pacing.
   * WhatsApp is never auto-sent: it must be opened by the user.
   */
  async processQueue(): Promise<void> {
    const settings = storage.getSettings();
    if (!settings.autoPilotEnabled) return;
    if (Date.now() - this.lastQueueAttempt < 20_000) return;
    this.lastQueueAttempt = Date.now();

    const campaigns = new Map(storage.getCampaigns().map((c) => [c.id, c]));
    const candidates = storage
      .getLeads()
      .filter((lead) => {
        if (lead.status !== 'PITCH_READY') return false;
        if (lead.outreach.status !== 'PENDING') return false;
        if (!lead.email || !lead.emailVerified) return false;
        if (lead.score < settings.minScoreThreshold) return false;
        const campaign = lead.campaignId ? campaigns.get(lead.campaignId) : undefined;
        // A lead with no campaign is manual-only; never auto-email it.
        return campaign ? campaign.autoOutreach : false;
      })
      .sort((a, b) => b.score - a.score);

    if (candidates.length === 0) return;
    if (settings.outreachChannel === 'WHATSAPP') return;

    await outreachAgent.sendEmail(candidates[0]);
  }

  status(): PipelineStatus {
    const campaigns = storage.getCampaigns();
    return {
      running: Boolean(this.runningCampaign),
      currentCampaign: this.runningCampaign,
      lastTickAt: this.lastTickAt,
      nextRuns: campaigns.map((c) => {
        const interval = Math.max(15, c.intervalMinutes || 180) * 60_000;
        const last = c.lastRunAt ? new Date(c.lastRunAt).getTime() : this.startedAt;
        return {
          campaignId: c.id,
          name: c.name,
          nextRunAt: new Date(last + interval).toISOString(),
          isActive: c.isActive,
        };
      }),
    };
  }
}

export const pipeline = new PipelineOrchestrator();
