export type WebsiteStatus =
  | 'NO_WEBSITE'
  | 'HAS_WEBSITE'
  | 'POTENTIALLY_BROKEN'
  | 'OUTDATED'
  | 'POOR_MOBILE'
  | 'UNKNOWN';

export type LeadStatus = 'DISCOVERED' | 'AUDITED' | 'SCORED' | 'PITCH_READY' | 'CONTACTED' | 'OPTED_OUT' | 'ARCHIVED';

export type OutreachChannel = 'EMAIL' | 'WHATSAPP' | 'BOTH' | 'NONE';
export type OutreachState = 'PENDING' | 'OPENED' | 'SENT' | 'FAILED' | 'SKIPPED' | 'OPTED_OUT' | 'NO_CREDENTIALS';

export interface ScoreBreakdown {
  noWebsite: number;
  outdatedOrBroken: number;
  missingBooking: number;
  reachablePhone: number;
  verifiedEmail: number;
  socialPresence: number;
  profileComplete: number;
}

export interface PitchEmail {
  subject: string;
  body: string;
}

export interface Pitches {
  email?: PitchEmail;
  whatsapp?: string;
  generatedBy?: 'template' | 'llm';
  generatedAt?: string;
}

export interface OutreachStatus {
  channel: OutreachChannel;
  status: OutreachState;
  sentAt?: string;
  openedAt?: string;
  recipientEmail?: string;
  recipientPhone?: string;
  messageId?: string;
  errorMessage?: string;
  attempts: number;
  lastAttemptAt?: string;
}

export interface Lead {
  id: string;
  placeId: string;
  osmType?: 'node' | 'way' | 'relation';
  osmId?: number;
  source: 'osm' | 'manual';
  sourceUrl?: string;
  campaignId?: string;
  name: string;
  category: string;
  city: string;
  address: string;
  latitude?: number;
  longitude?: number;
  phone?: string;
  phoneE164?: string;
  email?: string;
  emailVerified?: boolean;
  emailMx?: string;
  websiteUrl?: string;
  websiteStatus: WebsiteStatus;
  detectedGaps: string[];
  opportunity: string;
  techStackFound: string[];
  hasOnlineBooking: boolean;
  hasOnlineOrdering: boolean;
  isMobileResponsive: boolean;
  socialLinks: string[];
  openingHours?: string;
  description?: string;
  loadTimeMs?: number;
  score: number;
  scoreBreakdown: ScoreBreakdown;
  pitches: Pitches;
  outreach: OutreachStatus;
  status: LeadStatus;
  notes?: string;
  unsubscribeToken: string;
  createdAt: string;
  updatedAt: string;
  lastSyncedAt?: string;
}

export interface CampaignResult {
  ranAt: string;
  discovered: number;
  enriched: number;
  pitched: number;
  error?: string;
}

export interface Campaign {
  id: string;
  name: string;
  city: string;
  category: string;
  radiusKm: number;
  serviceToPitch: string;
  autoOutreach: boolean;
  requireContact: boolean;
  minScoreToContact: number;
  maxLeadsPerRun: number;
  isActive: boolean;
  intervalMinutes: number;
  lastRunAt?: string;
  lastResult?: CampaignResult;
  nextRunAt?: string;
  isDue?: boolean;
  leadCount?: number;
}

export interface SystemSettings {
  autoPilotEnabled: boolean;
  minScoreThreshold: number;
  maxEmailsPerDay: number;
  dripIntervalMinutes: number;
  outreachChannel: OutreachChannel;
  senderName: string;
  senderEmail: string;
  senderTitle: string;
  portfolioLink?: string;
  servicesOffered: string[];
  llmProvider: 'gemini' | 'openai';
  llmModel?: string;
  llmApiKey?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpSecure?: boolean;
}

export interface PublicSettings extends Omit<SystemSettings, 'smtpPass' | 'llmApiKey'> {
  smtpPass?: '';
  llmApiKey?: '';
  hasSmtpPass: boolean;
  hasLlmApiKey: boolean;
  smtpConfigured: boolean;
}

export type ActivityAgent = 'DISCOVERY' | 'WEBSITE' | 'RESEARCH' | 'SCORING' | 'PITCH' | 'OUTREACH' | 'SYSTEM';
export type ActivityLevel = 'INFO' | 'SUCCESS' | 'WARN' | 'ERROR';

export interface ActivityLog {
  id: string;
  timestamp: string;
  agent: ActivityAgent;
  level: ActivityLevel;
  message: string;
}

export interface DashboardStats {
  totalDiscovered: number;
  auditedCount: number;
  highScoreCount: number;
  pitchesReady: number;
  contactedCount: number;
  sentTodayCount: number;
  averageScore: number;
  isAutoPilotActive: boolean;
  withPhone: number;
  withEmail: number;
  optedOut: number;
  sentTotal: number;
  lastDiscoveryAt?: string;
}

export interface SystemInfo {
  version: string;
  uptimeSeconds: number;
  node: string;
  startedAt: string;
  autoPilotEnabled: boolean;
  smtpConfigured: boolean;
  llmConfigured: boolean;
  llmProvider: string;
  llmModel: string;
  runtime: { date: string; sentToday: number; lastSentAt?: string; lastSweepAt?: string };
  lastSweepAt?: string;
  pipeline: {
    running: boolean;
    nextRuns: Array<{ campaignId: string; name: string; nextRunAt: string; isActive: boolean }>;
  };
  counts: { leads: number; campaigns: number; suppressed: number };
  dataSource: string;
  dataLicense: string;
}

export interface MetaInfo {
  cities: string[];
  categories: Array<{ label: string; tags: string[] }>;
  channels: string[];
  appUrl: string;
}

export type WhatsAppLink = {
  canSend: boolean;
  phone?: string;
  message?: string;
  webUrl?: string;
  appUrl?: string;
  reason?: string;
} & { lead: Lead };
