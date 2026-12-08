import { Lead, Pitches, SystemSettings } from '../types/index.js';
import { storage } from '../db/storage.js';
import { get, postJson } from '../lib/http.js';

const APP_URL = process.env.APP_URL || 'http://localhost:5000';

export class PitchAgent {
  /**
   * Writes a pitch that is 100% grounded in the lead's real data.
   * Default engine is a free, offline copywriter; an optional free-tier LLM key
   * (Gemini / OpenAI) can be used for extra polish.
   */
  async generatePitch(lead: Lead, serviceToPitch?: string, campaignCategory?: string): Promise<Pitches> {
    const settings = storage.getSettings();
    const apiKey = settings.llmApiKey || process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY;

    if (apiKey && apiKey.trim().length > 15) {
      try {
        const generated = await this.generateWithLlm(lead, apiKey.trim(), settings, serviceToPitch, campaignCategory);
        if (generated?.email?.body && generated?.whatsapp) {
          const safe = this.sanitize(generated, lead, settings);
          storage.addLog('PITCH', 'SUCCESS', 'AI wrote a tailored pitch for "' + lead.name + '"');
          return safe;
        }
      } catch (err: any) {
        storage.addLog('PITCH', 'WARN', 'LLM pitch failed for "' + lead.name + '" (' + err.message + '). Using built-in copywriter.');
      }
    }

    const pitches = this.templatePitch(lead, settings, serviceToPitch, campaignCategory);
    storage.addLog('PITCH', 'SUCCESS', 'Tailored WhatsApp + email pitch ready for "' + lead.name + '"');
    return pitches;
  }

  private sanitize(pitches: Pitches, lead: Lead, settings: SystemSettings): Pitches {
    const email = pitches.email!;
    const unsubscribe = '\n\n---\nYou received this because your business is publicly listed. Reply "unsubscribe" or click ' +
      APP_URL + '/api/unsubscribe/' + lead.unsubscribeToken + ' to be removed permanently.';
    const body = /unsubscribe/i.test(email.body) ? email.body : email.body + unsubscribe;
    return {
      email: { subject: email.subject, body },
      whatsapp: pitches.whatsapp,
      generatedBy: 'llm',
      generatedAt: new Date().toISOString(),
    };
  }

  // ---------------------------------------------------------------- template
  private templatePitch(
    lead: Lead,
    settings: SystemSettings,
    serviceToPitch?: string,
    campaignCategory?: string
  ): Pitches {
    const sender = settings.senderName || 'Your Name';
    const title = settings.senderTitle || 'Web Developer';
    const portfolio = (settings.portfolioLink || '').trim();
    const firstGap = lead.detectedGaps[0] || 'the online customer journey';
    const opportunity = this.decapitalise(
      (lead.opportunity || 'a modern website').replace(/^(a|an|the)\s+/i, '')
    );
    const city = lead.city || 'your city';
    const hasSite = Boolean(lead.websiteUrl) && lead.websiteStatus !== 'NO_WEBSITE';
    const siteLine = hasSite ? 'I had a quick look at ' + this.prettyUrl(lead.websiteUrl!) + '.' : '';
    const proof = portfolio ? '\n\nSome of my live work: ' + portfolio : '';

    const observation = hasSite
      ? 'One thing stood out: ' + this.decapitalise(firstGap) + '.'
      : 'I could not find an official website for ' + lead.name + ', so customers searching for you online have nowhere to land.';

    const serviceLine = hasSite
      ? 'I can take care of the ' + opportunity + '.'
      : /^a\s+website\b/i.test(opportunity)
        ? 'I can build ' + opportunity + '.'
        : 'I can build a website with ' +
          (/^(patient|mobile-first|practice|admissions)\b/i.test(opportunity)
            ? this.withArticle(opportunity)
            : opportunity) +
          '.';
    const benefit = this.benefitLine(lead);
    // A campaign's offer only applies when the campaign category matches this lead.
    const serviceApplies = !campaignCategory || campaignCategory === lead.category;
    const service = serviceApplies
      ? this.decapitalise((serviceToPitch || '').trim().replace(/\.$/, ''))
      : '';
    const serviceNote =
      hasSite && service && !opportunity.includes(service)
        ? 'I help local businesses with ' + service + '.'
        : '';

    // WhatsApp — short, human, one clear ask.
    const whatsapp = [
      'Assalam-o-Alaikum!',
      '',
      ('I came across ' + lead.name + ' while looking at ' + this.categoryWord(lead.category) + ' in ' + city + '. ' + siteLine).trim(),
      '',
      observation,
      '',
      serviceLine,
      benefit.charAt(0).toUpperCase() + benefit.slice(1) + '.',
      proof.trim(),
      '',
      'Would you be open to a 2-minute chat this week to see if it is worth doing for ' + lead.name + '?',
      '',
      'Regards,',
      sender,
      title,
    ]
      .filter((line, index, arr) => !(line === '' && arr[index - 1] === ''))
      .join('\n');

    const subject = hasSite
      ? 'A quick fix for ' + lead.name + "'s website"
      : lead.name + ' — customers cannot find you online';

    const bullets = this.improvementBullets(lead);

    const emailBody = [
      'Hi ' + lead.name + ' team,',
      '',
      'I am ' + sender + ', a ' + title.toLowerCase() + ' based in Pakistan. I was researching ' +
        this.categoryWord(lead.category) + ' in ' + city + ' and ' + lead.name + ' came up.',
      ...(serviceNote ? [serviceNote] : []),
      '',
      siteLine,
      observation,
      '',
      'Here is what I can improve:',
      ...bullets.map((b) => '• ' + b),
      '',
      'If it is useful, I am happy to send a short walkthrough of what this would look like for ' +
        lead.name + ' — no cost and no obligation.' + (portfolio ? '\n\nPortfolio: ' + portfolio : ''),
      '',
      'Would a quick reply this week work for you?',
      '',
      'Best regards,',
      sender,
      title + (settings.senderEmail ? ' · ' + settings.senderEmail : ''),
      '',
      '---',
      'You received this because your business is publicly listed. Reply "unsubscribe" or click ' +
        APP_URL + '/api/unsubscribe/' + lead.unsubscribeToken + ' to be removed permanently.',
    ]
      .filter((line, index, arr) => !(line === '' && arr[index - 1] === ''))
      .join('\n');

    return {
      email: { subject, body: emailBody },
      whatsapp,
      generatedBy: 'template',
      generatedAt: new Date().toISOString(),
    };
  }

  private improvementBullets(lead: Lead): string[] {
    const out: string[] = [];
    if (!lead.websiteUrl) {
      out.push('A fast, mobile-first website that actually shows up on Google');
      out.push('Direct WhatsApp enquiries so no lead is lost');
    } else {
      if (lead.websiteStatus === 'POOR_MOBILE') out.push('Responsive redesign so it works properly on phones');
      if (lead.websiteStatus === 'POTENTIALLY_BROKEN') out.push('Rebuild on reliable hosting with a valid SSL certificate');
      if (lead.websiteStatus === 'OUTDATED') out.push('Modern layout and a much faster load time');
      if (!lead.hasOnlineOrdering && !lead.hasOnlineBooking) out.push('Online ordering or appointment booking built in');
      if (!lead.isMobileResponsive) out.push('Mobile speed and Core Web Vitals improvements');
      if (lead.detectedGaps.some((g) => /contact form/i.test(g))) out.push('A proper enquiry form connected to email/WhatsApp');
    }
    if (lead.socialLinks && lead.socialLinks.length > 0) {
      out.push('Your social pages connected so visitors can follow you in one tap');
    }
    return out.slice(0, 4);
  }

  private benefitLine(lead: Lead): string {
    if (!lead.websiteUrl) return 'so people who search for you find you first and can message you directly';
    if (lead.websiteStatus === 'POTENTIALLY_BROKEN') return 'so every visitor gets a working page';
    if (lead.websiteStatus === 'POOR_MOBILE') return 'so it finally feels right on a phone';
    return 'so more of your visitors turn into enquiries instead of leaving';
  }

  private withArticle(text: string): string {
    return (/^[aeiou]/i.test(text) ? 'an ' : 'a ') + text;
  }

  private prettyUrl(url: string): string {
    return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  }

  private categoryWord(category: string): string {
    const map: Record<string, string> = {
      'Restaurants & Cafes': 'restaurants',
      'Clinics & Hospitals': 'clinics',
      'Pharmacies & Medical Stores': 'pharmacies',
      'Clothing & Boutiques': 'boutiques',
      'Salons & Spas': 'salons',
      'Gyms & Fitness': 'gyms',
      'Hotels & Guest Houses': 'hotels',
      'Shops & Retail': 'shops',
      Automotive: 'car businesses',
      'Real Estate': 'property businesses',
      'Travel Agencies': 'travel agencies',
      'Law Firms': 'law firms',
      'Education & Academies': 'academies',
    };
    return map[category] || 'local businesses';
  }

  private decapitalise(text: string): string {
    const trimmed = text.trim();
    if (!trimmed) return trimmed;
    // Keep acronyms (SSL, SEO) and camel-case brands (WhatsApp) intact.
    return /^[A-Z]{2,}/.test(trimmed) || /^[A-Z][a-z]+[A-Z]/.test(trimmed)
      ? trimmed
      : trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
  }

  // ------------------------------------------------------------------- LLM
  private async generateWithLlm(
    lead: Lead,
    apiKey: string,
    settings: SystemSettings,
    serviceToPitch?: string,
    campaignCategory?: string
  ): Promise<Pitches | null> {
    const prompt = [
      'You write short, respectful cold outreach for a freelance web developer in Pakistan.',
      'Use ONLY the facts below. Never invent ratings, reviews, demos or claims about their business.',
      'Tone: warm, specific, zero hype, no emojis, no exclamation marks beyond the greeting.',
      '',
      'BUSINESS: ' + lead.name,
      'CATEGORY: ' + lead.category,
      'CITY: ' + lead.city,
      'WEBSITE: ' + (lead.websiteUrl || 'none'),
      'WEBSITE STATE: ' + lead.websiteStatus,
      'PROVEN GAPS: ' + (lead.detectedGaps.join('; ') || 'none'),
      'OPPORTUNITY: ' + lead.opportunity,
      'SERVICE OFFERED: ' +
        ((!campaignCategory || campaignCategory === lead.category ? serviceToPitch : '') || 'not specified'),
      'SENDER: ' + settings.senderName + ' — ' + settings.senderTitle,
      'PORTFOLIO: ' + (settings.portfolioLink || 'none'),
      '',
      'Return strict JSON:',
      '{"whatsapp":"<under 700 characters, starts with Assalam-o-Alaikum!, one clear question at the end>",',
      ' "email":{"subject":"<under 70 characters, no spam words>","body":"<plain text, max 180 words, includes a short polite opt-out line>"}}',
    ].join('\n');

    const provider = settings.llmProvider === 'openai' ? 'openai' : 'gemini';

    if (provider === 'openai') {
      const model = settings.llmModel || 'gpt-4.1-mini';
      const response = await postJson(
        'https://api.openai.com/v1/chat/completions',
        {
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.7,
          response_format: { type: 'json_object' },
        },
        { headers: { Authorization: 'Bearer ' + apiKey }, timeout: 20_000 }
      );
      const text = response.data?.choices?.[0]?.message?.content;
      return this.parseJson(text);
    }

    const models = settings.llmModel
      ? [settings.llmModel]
      : ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-flash-lite'];

    let lastError: Error | undefined;
    for (const model of models) {
      try {
        const response = await postJson(
          'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
          {
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.7, responseMimeType: 'application/json' },
          },
          { headers: { 'x-goog-api-key': apiKey }, timeout: 20_000 }
        );
        const text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
        const parsed = this.parseJson(text);
        if (parsed) return parsed;
      } catch (err: any) {
        lastError = err;
        if (err?.response?.status !== 404) throw err;
      }
    }
    if (lastError) throw lastError;
    return null;
  }

  private parseJson(text?: string): Pitches | null {
    if (!text) return null;
    const cleaned = text.replace(/^\`\`\`json/i, '').replace(/\`\`\`$/, '').trim();
    try {
      const parsed = JSON.parse(cleaned);
      if (!parsed?.whatsapp || !parsed?.email?.subject || !parsed?.email?.body) return null;
      return {
        whatsapp: String(parsed.whatsapp),
        email: { subject: String(parsed.email.subject), body: String(parsed.email.body) },
        generatedBy: 'llm',
        generatedAt: new Date().toISOString(),
      };
    } catch {
      return null;
    }
  }
}

export const pitchAgent = new PitchAgent();
