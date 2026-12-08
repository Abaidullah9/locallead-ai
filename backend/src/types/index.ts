/**
 * LocalLead AI — shared domain types
 * Every lead is sourced from a real, keyless data provider (OpenStreetMap).
 * No fabricated businesses, ratings, emails or phone numbers are ever stored.
 */

export type WebsiteStatus =
  | 'NO_WEBSITE'
  | 'HAS_WEBSITE'
  | 'POTENTIALLY_BROKEN'
  | 'OUTDATED'
  | 'POOR_MOBILE'
  | 'UNKNOWN';

export type LeadStatus =
  | 'DISCOVERED'
  | 'AUDITED'
  | 'SCORED'
  | 'PITCH_READY'
  | 'CONTACTED'
  | 'OPTED_OUT'
  | 'ARCHIVED';

export type OutreachChannel = 'EMAIL' | 'WHATSAPP' | 'BOTH' | 'NONE';

export type OutreachState =
  | 'PENDING'
  | 'OPENED'
  | 'SENT'
  | 'FAILED'
  | 'SKIPPED'
  | 'OPTED_OUT'
  | 'NO_CREDENTIALS';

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
  /** Stable provider key, e.g. osm:node/123456 */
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
  /** Last time live provider data was re-fetched for this lead */
  lastSyncedAt?: string;
}

export interface CampaignResult {
  ranAt: string;
  discovered: number;
  enriched: number;
  pitched: number;
  error?: string;
}

export interface CampaignConfig {
  id: string;
  name: string;
  city: string;
  category: string;
  radiusKm: number;
  serviceToPitch: string;
  autoOutreach: boolean;
  /** Skip businesses with no phone, email or website — keeps the list actionable. */
  requireContact: boolean;
  minScoreToContact: number;
  maxLeadsPerRun: number;
  isActive: boolean;
  intervalMinutes: number;
  lastRunAt?: string;
  lastResult?: CampaignResult;
}

export type LlmProvider = 'gemini' | 'openai';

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

  llmProvider: LlmProvider;
  llmModel?: string;
  llmApiKey?: string;

  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpSecure?: boolean;
}

/** Settings as returned to the browser — secrets are replaced by flags. */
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
  details?: Record<string, unknown>;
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

export interface RuntimeState {
  date: string;
  sentToday: number;
  lastSentAt?: string;
  lastSweepAt?: string;
}

export interface SuppressionEntry {
  email?: string;
  phone?: string;
  reason: string;
  addedAt: string;
}
