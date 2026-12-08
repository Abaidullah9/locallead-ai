import { Lead, ScoreBreakdown } from '../types/index.js';
import { storage } from '../db/storage.js';

export interface ScoringResult {
  score: number;
  breakdown: ScoreBreakdown;
  isEligibleForOutreach: boolean;
}

export class ScoringAgent {
  /**
   * Transparent 0-100 opportunity score built only from verified facts.
   * Max: 30 + 15 + 15 + 15 + 10 + 10 + 5 = 100
   */
  scoreLead(lead: Lead): ScoringResult {
    const breakdown: ScoreBreakdown = {
      noWebsite: 0,
      outdatedOrBroken: 0,
      missingBooking: 0,
      reachablePhone: 0,
      verifiedEmail: 0,
      socialPresence: 0,
      profileComplete: 0,
    };

    if (!lead.websiteUrl || lead.websiteStatus === 'NO_WEBSITE') {
      breakdown.noWebsite = 30;
    } else if (
      lead.websiteStatus === 'POTENTIALLY_BROKEN' ||
      lead.websiteStatus === 'OUTDATED' ||
      lead.websiteStatus === 'POOR_MOBILE'
    ) {
      breakdown.outdatedOrBroken = 15;
    }

    if (!lead.hasOnlineOrdering && !lead.hasOnlineBooking) breakdown.missingBooking = 15;
    if (lead.phoneE164) breakdown.reachablePhone = 15;
    if (lead.emailVerified) breakdown.verifiedEmail = 10;
    if (lead.socialLinks && lead.socialLinks.length > 0) breakdown.socialPresence = 10;
    if (lead.openingHours || lead.description) breakdown.profileComplete = 5;

    const total = Math.min(
      100,
      Object.values(breakdown).reduce((sum, value) => sum + value, 0)
    );

    const settings = storage.getSettings();
    const threshold = settings.minScoreThreshold || 55;
    const reachable = Boolean(lead.phoneE164 || (lead.email && lead.emailVerified));
    const isEligible = total >= threshold && reachable;

    storage.addLog(
      'SCORING',
      isEligible ? 'SUCCESS' : 'INFO',
      '"' + lead.name + '" scored ' + total + '/100' +
        (isEligible ? ' — ready for a pitch' : reachable ? ' — below threshold' : ' — no verified contact channel yet')
    );

    return { score: total, breakdown, isEligibleForOutreach: isEligible };
  }
}

export const scoringAgent = new ScoringAgent();
