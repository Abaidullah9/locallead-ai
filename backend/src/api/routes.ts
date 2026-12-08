import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { storage } from '../db/storage.js';
import { pipeline } from '../orchestrator/pipeline.js';
import { outreachAgent } from '../agents/outreachAgent.js';
import { emailVerifier } from '../agents/emailVerifier.js';
import { scoringAgent } from '../agents/scoringAgent.js';
import { pitchAgent } from '../agents/pitchAgent.js';
import { normalizePhone } from '../lib/phone.js';
import { CATEGORY_OPTIONS, CITIES } from '../agents/meta.js';
import {
  CampaignConfig,
  DashboardStats,
  Lead,
  PublicSettings,
  SystemSettings,
} from '../types/index.js';

export const apiRouter = Router();

// ------------------------------------------------------------------ helpers
const ok = (res: Response, data: unknown, extra: Record<string, unknown> = {}) =>
  res.json({ success: true, data, ...extra });

const fail = (res: Response, status: number, error: string) =>
  res.status(status).json({ success: false, error });

function asString(value: unknown, max = 500): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

function asNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function toPublicSettings(settings: SystemSettings): PublicSettings {
  return {
    ...settings,
    smtpPass: '',
    llmApiKey: '',
    hasSmtpPass: Boolean(settings.smtpPass),
    hasLlmApiKey: Boolean(settings.llmApiKey),
    smtpConfigured: Boolean(settings.smtpUser && settings.smtpPass),
  };
}

function buildStats(): DashboardStats {
  const leads = storage.getLeads();
  const settings = storage.getSettings();
  const runtime = storage.getRuntime();
  const totalScore = leads.reduce((sum, lead) => sum + (lead.score || 0), 0);

  return {
    totalDiscovered: leads.length,
    auditedCount: leads.filter((l) => l.status !== 'DISCOVERED').length,
    highScoreCount: leads.filter((l) => l.score >= settings.minScoreThreshold).length,
    pitchesReady: leads.filter((l) => l.status === 'PITCH_READY').length,
    contactedCount: leads.filter((l) => l.status === 'CONTACTED').length,
    sentTodayCount: runtime.sentToday,
    averageScore: leads.length ? Math.round(totalScore / leads.length) : 0,
    isAutoPilotActive: settings.autoPilotEnabled,
    withPhone: leads.filter((l) => Boolean(l.phoneE164)).length,
    withEmail: leads.filter((l) => Boolean(l.email && l.emailVerified)).length,
    optedOut: leads.filter((l) => l.status === 'OPTED_OUT').length,
    sentTotal: leads.filter((l) => l.outreach.status === 'SENT').length,
    lastDiscoveryAt: leads.reduce<string | undefined>((latest, lead) => {
      if (!latest || new Date(lead.createdAt) > new Date(latest)) return lead.createdAt;
      return latest;
    }, undefined),
  };
}

// --------------------------------------------------------------------- meta
apiRouter.get('/meta', (_req: Request, res: Response) => {
  const cities = new Set<string>(CITIES);
  storage.getLeads().forEach((lead) => lead.city && cities.add(lead.city));
  ok(res, {
    cities: Array.from(cities).sort(),
    categories: CATEGORY_OPTIONS,
    channels: ['EMAIL', 'WHATSAPP', 'BOTH', 'NONE'],
    appUrl: process.env.APP_URL || 'http://localhost:5000',
  });
});

// ------------------------------------------------------------------- system
apiRouter.get('/system', (_req: Request, res: Response) => {
  const settings = storage.getSettings();
  const runtime = storage.getRuntime();
  ok(res, {
    version: '2.0.0',
    uptimeSeconds: Math.round(process.uptime()),
    node: process.version,
    startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
    autoPilotEnabled: settings.autoPilotEnabled,
    smtpConfigured: Boolean(settings.smtpUser && settings.smtpPass),
    llmConfigured: Boolean(settings.llmApiKey),
    llmProvider: settings.llmProvider,
    llmModel: settings.llmModel || (settings.llmProvider === 'openai' ? 'gpt-4.1-mini' : 'gemini-2.5-flash'),
    runtime,
    lastSweepAt: runtime.lastSweepAt,
    pipeline: pipeline.status(),
    counts: {
      leads: storage.getLeads().length,
      campaigns: storage.getCampaigns().length,
      suppressed: storage.getSuppression().length,
    },
    dataSource: 'OpenStreetMap (Photon + Nominatim)',
    dataLicense: '© OpenStreetMap contributors, ODbL',
  });
});

apiRouter.get('/stats', (_req: Request, res: Response) => ok(res, buildStats()));

// -------------------------------------------------------------------- leads
apiRouter.get('/leads', (req: Request, res: Response) => {
  const query = req.query;
  let leads = storage.getLeads();

  const search = asString(query.q || query.search, 120)?.toLowerCase();
  const city = asString(query.city, 80);
  const category = asString(query.category, 80);
  const status = asString(query.status, 30);
  const channel = asString(query.channel, 20);
  const has = asString(query.has, 20);
  const minScore = Number(query.minScore);
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(query.pageSize) || 25));
  const sort = asString(query.sort, 30) || 'newest';

  if (city && city !== 'ALL') leads = leads.filter((l) => l.city.toLowerCase() === city.toLowerCase());
  if (category && category !== 'ALL') {
    leads = leads.filter((l) => l.category.toLowerCase() === category.toLowerCase());
  }
  if (status && status !== 'ALL') leads = leads.filter((l) => l.status === status);
  if (Number.isFinite(minScore) && minScore > 0) leads = leads.filter((l) => l.score >= minScore);
  if (has === 'phone') leads = leads.filter((l) => Boolean(l.phoneE164));
  if (has === 'email') leads = leads.filter((l) => Boolean(l.email));
  if (has === 'verifiedEmail') leads = leads.filter((l) => Boolean(l.email && l.emailVerified));
  if (channel === 'EMAIL') leads = leads.filter((l) => Boolean(l.email));
  if (channel === 'WHATSAPP') leads = leads.filter((l) => Boolean(l.phoneE164));
  if (search) {
    leads = leads.filter(
      (l) =>
        l.name.toLowerCase().includes(search) ||
        l.address.toLowerCase().includes(search) ||
        (l.phone || '').toLowerCase().includes(search) ||
        (l.email || '').toLowerCase().includes(search) ||
        l.opportunity.toLowerCase().includes(search)
    );
  }

  switch (sort) {
    case 'score':
      leads.sort((a, b) => b.score - a.score);
      break;
    case 'name':
      leads.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'oldest':
      leads.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      break;
    default:
      leads.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  const total = leads.length;
  const start = (page - 1) * pageSize;
  ok(res, leads.slice(start, start + pageSize), {
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  });
});

apiRouter.get('/leads/:id', (req: Request, res: Response) => {
  const lead = storage.getLead(req.params.id);
  if (!lead) return fail(res, 404, 'Lead not found');
  ok(res, lead);
});

apiRouter.patch('/leads/:id', async (req: Request, res: Response) => {
  const lead = storage.getLead(req.params.id);
  if (!lead) return fail(res, 404, 'Lead not found');

  const body = req.body || {};
  const changedWebsite = typeof body.websiteUrl === 'string' && body.websiteUrl !== (lead.websiteUrl || '');

  if (typeof body.name === 'string' && body.name.trim()) lead.name = body.name.trim().slice(0, 140);
  if (typeof body.category === 'string' && body.category.trim()) lead.category = body.category.trim().slice(0, 80);
  if (typeof body.city === 'string' && body.city.trim()) lead.city = body.city.trim().slice(0, 80);
  if (typeof body.address === 'string') lead.address = body.address.trim().slice(0, 240);
  if (typeof body.notes === 'string') lead.notes = body.notes.slice(0, 2000);

  if (typeof body.phone === 'string') {
    const phone = body.phone.trim();
    lead.phone = phone || undefined;
    lead.phoneE164 = normalizePhone(phone);
  }
  if (typeof body.email === 'string') {
    const email = body.email.trim().toLowerCase();
    lead.email = email || undefined;
    lead.emailVerified = false;
    lead.emailMx = undefined;
    if (email) {
      const check = await emailVerifier.verify(email);
      lead.emailVerified = check.isValid;
      lead.emailMx = check.mxRecord;
    }
  }
  if (typeof body.websiteUrl === 'string') {
    const url = body.websiteUrl.trim();
    lead.websiteUrl = url || undefined;
    if (!url) lead.websiteStatus = 'NO_WEBSITE';
  }

  if (changedWebsite) {
    const campaign = lead.campaignId ? storage.getCampaign(lead.campaignId) : undefined;
    const enriched = await pipeline.enrichLead(lead, campaign);
    return ok(res, enriched || lead);
  }

  const scoring = scoringAgent.scoreLead(lead);
  lead.score = scoring.score;
  lead.scoreBreakdown = scoring.breakdown;
  if (lead.status !== 'CONTACTED' && lead.status !== 'OPTED_OUT') {
    lead.status = lead.pitches.whatsapp || lead.pitches.email ? 'PITCH_READY' : 'SCORED';
    if (scoring.isEligibleForOutreach) {
      const campaign = lead.campaignId ? storage.getCampaign(lead.campaignId) : undefined;
      lead.pitches = await pitchAgent.generatePitch(lead, campaign?.serviceToPitch, campaign?.category);
    }
  }
  ok(res, storage.saveLead(lead));
});

apiRouter.delete('/leads/:id', (req: Request, res: Response) => {
  const deleted = storage.deleteLead(req.params.id);
  if (!deleted) return fail(res, 404, 'Lead not found');
  ok(res, { deleted: true });
});

apiRouter.post('/leads/bulk', (req: Request, res: Response) => {
  const ids: string[] = Array.isArray(req.body?.ids) ? req.body.ids.filter((id: unknown) => typeof id === 'string') : [];
  const action = asString(req.body?.action, 20);
  if (ids.length === 0) return fail(res, 400, 'No leads selected');
  if (!['delete', 'optout', 'reset'].includes(action || '')) return fail(res, 400, 'Unknown bulk action');

  let affected = 0;
  for (const id of ids) {
    const lead = storage.getLead(id);
    if (!lead) continue;
    if (action === 'delete') {
      if (storage.deleteLead(id)) affected += 1;
    } else if (action === 'optout') {
      outreachAgent.optOut(lead, 'Bulk opt-out');
      affected += 1;
    } else {
      lead.outreach = { ...lead.outreach, status: 'PENDING', errorMessage: undefined };
      if (lead.status === 'CONTACTED') lead.status = 'PITCH_READY';
      storage.saveLead(lead);
      affected += 1;
    }
  }
  storage.addLog('SYSTEM', 'INFO', 'Bulk ' + action + ' applied to ' + affected + ' lead(s).');
  ok(res, { affected });
});

apiRouter.post('/leads/:id/refresh', async (req: Request, res: Response) => {
  try {
    const lead = await pipeline.refreshLead(req.params.id);
    ok(res, lead);
  } catch (err: any) {
    fail(res, 400, err.message);
  }
});

apiRouter.post('/leads/:id/pitch', async (req: Request, res: Response) => {
  try {
    const lead = await pipeline.regeneratePitch(req.params.id);
    ok(res, lead);
  } catch (err: any) {
    fail(res, 400, err.message);
  }
});

apiRouter.post('/leads/:id/email', async (req: Request, res: Response) => {
  const lead = storage.getLead(req.params.id);
  if (!lead) return fail(res, 404, 'Lead not found');
  const result = await outreachAgent.sendEmail(lead, true);
  if (!result.ok) return res.status(400).json({ success: false, error: result.message, data: lead });
  ok(res, lead);
});

apiRouter.post('/leads/:id/whatsapp', async (req: Request, res: Response) => {
  const lead = storage.getLead(req.params.id);
  if (!lead) return fail(res, 404, 'Lead not found');
  const link = await outreachAgent.whatsappLink(lead);
  if (!link.canSend) return res.status(400).json({ success: false, error: link.reason, data: lead });
  outreachAgent.markWhatsAppOpened(lead);
  ok(res, { ...link, lead });
});

apiRouter.post('/leads/:id/whatsapp/sent', (req: Request, res: Response) => {
  const lead = storage.getLead(req.params.id);
  if (!lead) return fail(res, 404, 'Lead not found');
  ok(res, outreachAgent.markWhatsAppSent(lead));
});

apiRouter.post('/leads/:id/opt-out', (req: Request, res: Response) => {
  const lead = storage.getLead(req.params.id);
  if (!lead) return fail(res, 404, 'Lead not found');
  ok(res, outreachAgent.optOut(lead, asString(req.body?.reason, 200) || 'Manual opt-out'));
});

// ----------------------------------------------------------------- campaigns
apiRouter.get('/campaigns', (_req: Request, res: Response) => {
  const campaigns = storage.getCampaigns().map((campaign) => ({
    ...campaign,
    nextRunAt: pipeline.status().nextRuns.find((r) => r.campaignId === campaign.id)?.nextRunAt,
    isDue: pipeline.isDue(campaign),
    leadCount: storage.getLeads().filter((l) => l.campaignId === campaign.id).length,
  }));
  ok(res, campaigns);
});

apiRouter.post('/campaigns', (req: Request, res: Response) => {
  const body = req.body || {};
  const id = asString(body.id, 80) || uuidv4();
  const existing = storage.getCampaign(id);

  const category = asString(body.category, 80) || existing?.category || 'Restaurants & Cafes';
  const city = asString(body.city, 80) || existing?.city || 'Lahore';

  const campaign: CampaignConfig = {
    id,
    name: asString(body.name, 120) || existing?.name || city + ' ' + category,
    city,
    category,
    radiusKm: asNumber(body.radiusKm ?? existing?.radiusKm, 1, 60, 10),
    serviceToPitch: asString(body.serviceToPitch, 160) || existing?.serviceToPitch || 'Modern website & online ordering',
    autoOutreach: body.autoOutreach === undefined ? existing?.autoOutreach ?? false : Boolean(body.autoOutreach),
    requireContact: body.requireContact === undefined ? existing?.requireContact ?? true : Boolean(body.requireContact),
    minScoreToContact: asNumber(body.minScoreToContact ?? existing?.minScoreToContact, 0, 100, 55),
    maxLeadsPerRun: asNumber(body.maxLeadsPerRun ?? existing?.maxLeadsPerRun, 1, 100, 20),
    isActive: body.isActive === undefined ? existing?.isActive ?? true : Boolean(body.isActive),
    intervalMinutes: asNumber(body.intervalMinutes ?? existing?.intervalMinutes, 15, 1440, 180),
    lastRunAt: existing?.lastRunAt,
    lastResult: existing?.lastResult,
  };

  storage.saveCampaign(campaign);
  storage.addLog('SYSTEM', 'SUCCESS', 'Campaign "' + campaign.name + '" saved.');
  ok(res, campaign);
});

apiRouter.patch('/campaigns/:id', (req: Request, res: Response) => {
  const campaign = storage.getCampaign(req.params.id);
  if (!campaign) return fail(res, 404, 'Campaign not found');
  const body = req.body || {};

  if (body.isActive !== undefined) campaign.isActive = Boolean(body.isActive);
  if (body.autoOutreach !== undefined) campaign.autoOutreach = Boolean(body.autoOutreach);
  if (body.requireContact !== undefined) campaign.requireContact = Boolean(body.requireContact);
  if (body.name !== undefined) campaign.name = asString(body.name, 120) || campaign.name;
  if (body.city !== undefined) campaign.city = asString(body.city, 80) || campaign.city;
  if (body.category !== undefined) campaign.category = asString(body.category, 80) || campaign.category;
  if (body.serviceToPitch !== undefined) campaign.serviceToPitch = asString(body.serviceToPitch, 160) || campaign.serviceToPitch;
  if (body.radiusKm !== undefined) campaign.radiusKm = asNumber(body.radiusKm, 1, 60, campaign.radiusKm);
  if (body.minScoreToContact !== undefined) campaign.minScoreToContact = asNumber(body.minScoreToContact, 0, 100, campaign.minScoreToContact);
  if (body.maxLeadsPerRun !== undefined) campaign.maxLeadsPerRun = asNumber(body.maxLeadsPerRun, 1, 100, campaign.maxLeadsPerRun);
  if (body.intervalMinutes !== undefined) campaign.intervalMinutes = asNumber(body.intervalMinutes, 15, 1440, campaign.intervalMinutes);

  storage.saveCampaign(campaign);
  storage.addLog('SYSTEM', 'INFO', 'Campaign "' + campaign.name + '" updated.');
  ok(res, campaign);
});

apiRouter.delete('/campaigns/:id', (req: Request, res: Response) => {
  const deleted = storage.deleteCampaign(req.params.id);
  if (!deleted) return fail(res, 404, 'Campaign not found');
  ok(res, { deleted: true });
});

apiRouter.post('/campaigns/run-all', async (_req: Request, res: Response) => {
  try {
    const leads = await pipeline.runAllActive();
    ok(res, leads, { count: leads.length });
  } catch (err: any) {
    fail(res, 500, err.message);
  }
});

apiRouter.post('/campaigns/:id/run', async (req: Request, res: Response) => {
  try {
    const leads = await pipeline.runCampaign(req.params.id);
    if (leads.length === 0) {
      return ok(res, leads, { count: 0, note: 'No new businesses this round — the area is already covered.' });
    }
    ok(res, leads, { count: leads.length });
  } catch (err: any) {
    fail(res, 500, err.message);
  }
});

// ------------------------------------------------------------------ settings
apiRouter.get('/settings', (_req: Request, res: Response) => ok(res, toPublicSettings(storage.getSettings())));

apiRouter.post('/settings', (req: Request, res: Response) => {
  const body = req.body || {};
  const current = storage.getSettings();
  const patch: Partial<SystemSettings> = {};

  if (body.autoPilotEnabled !== undefined) patch.autoPilotEnabled = Boolean(body.autoPilotEnabled);
  if (body.outreachChannel !== undefined) {
    const channel = asString(body.outreachChannel, 10);
    if (channel && ['EMAIL', 'WHATSAPP', 'BOTH', 'NONE'].includes(channel)) {
      patch.outreachChannel = channel as SystemSettings['outreachChannel'];
    }
  }
  if (body.minScoreThreshold !== undefined) patch.minScoreThreshold = asNumber(body.minScoreThreshold, 0, 100, current.minScoreThreshold);
  if (body.maxEmailsPerDay !== undefined) patch.maxEmailsPerDay = asNumber(body.maxEmailsPerDay, 1, 500, current.maxEmailsPerDay);
  if (body.dripIntervalMinutes !== undefined) patch.dripIntervalMinutes = asNumber(body.dripIntervalMinutes, 1, 240, current.dripIntervalMinutes);

  if (body.senderName !== undefined) patch.senderName = asString(body.senderName, 80) || current.senderName;
  if (body.senderEmail !== undefined) patch.senderEmail = asString(body.senderEmail, 120) || '';
  if (body.senderTitle !== undefined) patch.senderTitle = asString(body.senderTitle, 120) || current.senderTitle;
  if (body.portfolioLink !== undefined) patch.portfolioLink = asString(body.portfolioLink, 300) || '';

  if (Array.isArray(body.servicesOffered)) {
    patch.servicesOffered = body.servicesOffered
      .filter((item: unknown): item is string => typeof item === 'string')
      .map((item: string) => item.trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 10);
  }

  if (body.llmProvider !== undefined) {
    const provider = asString(body.llmProvider, 10);
    patch.llmProvider = provider === 'openai' ? 'openai' : 'gemini';
  }
  if (body.llmModel !== undefined) patch.llmModel = asString(body.llmModel, 80) || '';
  if (typeof body.llmApiKey === 'string' && body.llmApiKey.trim() !== '') patch.llmApiKey = body.llmApiKey.trim();
  if (body.clearLlmApiKey === true) patch.llmApiKey = '';

  if (body.smtpHost !== undefined) patch.smtpHost = asString(body.smtpHost, 120) || 'smtp.gmail.com';
  if (body.smtpPort !== undefined) patch.smtpPort = asNumber(body.smtpPort, 1, 65535, 587);
  if (body.smtpUser !== undefined) patch.smtpUser = asString(body.smtpUser, 160) || '';
  if (body.smtpSecure !== undefined) patch.smtpSecure = Boolean(body.smtpSecure);
  if (typeof body.smtpPass === 'string' && body.smtpPass.trim() !== '') patch.smtpPass = body.smtpPass.trim();
  if (body.clearSmtpPass === true) patch.smtpPass = '';

  const updated = storage.saveSettings(patch);
  storage.addLog('SYSTEM', 'SUCCESS', 'Settings saved.');
  ok(res, toPublicSettings(updated));
});

apiRouter.post('/settings/test-email', async (_req: Request, res: Response) => {
  const result = await outreachAgent.verifySmtp();
  storage.addLog('SYSTEM', result.ok ? 'SUCCESS' : 'ERROR', 'SMTP test: ' + result.message);
  if (!result.ok) return res.status(400).json({ success: false, error: result.message });
  ok(res, result);
});

apiRouter.post('/settings/test-llm', async (_req: Request, res: Response) => {
  const settings = storage.getSettings();
  if (!settings.llmApiKey) return fail(res, 400, 'No LLM API key saved.');
  try {
    const testLead = storage.getLeads()[0];
    if (!testLead) return fail(res, 400, 'Add a lead first so the AI has something to write about.');
    const pitch = await pitchAgent.generatePitch(testLead);
    if (pitch.generatedBy === 'llm') return ok(res, { engine: 'llm', sample: pitch.email?.subject });
    return res.status(400).json({
      success: false,
      error: 'The key was rejected or the model is unavailable — the free built-in copywriter was used instead.',
    });
  } catch (err: any) {
    fail(res, 400, err.message);
  }
});

// ---------------------------------------------------------------------- logs
apiRouter.get('/logs', (req: Request, res: Response) => {
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 150));
  const level = asString(req.query.level, 20);
  const agent = asString(req.query.agent, 20);
  let logs = storage.getLogs(1000);
  if (level && level !== 'ALL') logs = logs.filter((l) => l.level === level);
  if (agent && agent !== 'ALL') logs = logs.filter((l) => l.agent === agent);
  ok(res, logs.slice(0, limit));
});

// --------------------------------------------------------------- unsubscribe
apiRouter.get('/unsubscribe/:token', (req: Request, res: Response) => {
  const lead = storage.getLeads().find((l) => l.unsubscribeToken === req.params.token);
  if (lead && lead.status !== 'OPTED_OUT') outreachAgent.optOut(lead, 'Recipient unsubscribed');

  res
    .status(lead ? 200 : 404)
    .type('html')
    .send(
      '<!doctype html><html><head><meta charset="utf-8"><title>Unsubscribed</title>' +
        '<style>body{font-family:system-ui,sans-serif;background:#0b0f19;color:#e2e8f0;display:grid;place-items:center;height:100vh;margin:0}' +
        '.card{max-width:460px;padding:32px;border:1px solid #1e293b;border-radius:16px;background:#0f172a;text-align:center}' +
        'h1{font-size:20px;margin:0 0 8px}p{color:#94a3b8;line-height:1.6;margin:0}</style></head><body><div class="card">' +
        '<h1>' + (lead ? 'You are unsubscribed' : 'Link not recognised') + '</h1>' +
        '<p>' +
        (lead
          ? 'This business has been removed from all future outreach. No further messages will be sent.'
          : 'This unsubscribe link is invalid or has expired.') +
        '</p></div></body></html>'
    );
});
