import { Lead, WebsiteStatus } from '../types/index.js';
import { storage } from '../db/storage.js';
import { get } from '../lib/http.js';
import { normalizePhone } from '../lib/phone.js';

export interface WebsiteAuditResult {
  status: WebsiteStatus;
  finalUrl?: string;
  httpStatus?: number;
  htmlContent?: string;
  isMobileResponsive: boolean;
  loadTimeMs: number;
  detectedGaps: string[];
  emails: string[];
  phones: string[];
  socialLinks: string[];
  techStack: string[];
  hasContactForm: boolean;
  hasOnlineOrdering: boolean;
  hasOnlineBooking: boolean;
  tlsIssue: boolean;
}

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

const TECH_SIGNATURES: Array<{ name: string; test: RegExp }> = [
  { name: 'WordPress', test: /wp-content|wp-includes|wp-json/i },
  { name: 'Shopify', test: /cdn\.shopify|shopify\.theme|myshopify/i },
  { name: 'Wix', test: /wix\.com|wixstatic|_wixcss/i },
  { name: 'Squarespace', test: /squarespace\.com|static\.squarespace/i },
  { name: 'Webflow', test: /webflow\.io|assets\.website-files\.com/i },
  { name: 'Next.js', test: /__NEXT_DATA__|\/_next\//i },
  { name: 'React', test: /data-reactroot|react-dom|__REACT_DEVTOOLS/i },
  { name: 'Vue', test: /data-v-[a-f0-9]{6,}|vue\.runtime/i },
  { name: 'Bootstrap', test: /bootstrap(\.min)?\.css|bootstrap\.bundle/i },
  { name: 'jQuery', test: /jquery(\.min)?\.js/i },
  { name: 'Joomla', test: /\/media\/system\/js\/|joomla/i },
  { name: 'Drupal', test: /sites\/default\/files|drupal\.js|drupalSettings/i },
  { name: 'Blogger', test: /blogger\.com|blogspot\.com/i },
  { name: 'WooCommerce', test: /woocommerce|wc-ajax/i },
  { name: 'Elementor', test: /elementor/i },
];

const ORDERING_KEYWORDS = [
  'order online',
  'add to cart',
  'checkout',
  'foodpanda',
  'swiggy',
  'place order',
  'order now',
  'delivery menu',
  'menu & order',
  'buy now',
];

const BOOKING_KEYWORDS = [
  'book appointment',
  'book now',
  'reserve table',
  'make a reservation',
  'schedule visit',
  'book a table',
  'calendly.com',
  'book online',
  'appointment',
];

export class WebsiteAgent {
  /** Live HTTP audit. Never guesses — a failure is reported as a failure. */
  async auditWebsite(lead: Lead): Promise<WebsiteAuditResult> {
    const base: WebsiteAuditResult = {
      status: 'NO_WEBSITE',
      isMobileResponsive: false,
      loadTimeMs: 0,
      detectedGaps: [],
      emails: [],
      phones: [],
      socialLinks: [],
      techStack: [],
      hasContactForm: false,
      hasOnlineOrdering: false,
      hasOnlineBooking: false,
      tlsIssue: false,
    };

    if (!lead.websiteUrl) {
      storage.addLog('WEBSITE', 'INFO', lead.name + ' has no website listed — prime redesign lead.');
      return { ...base, detectedGaps: ['No website is listed anywhere online'] };
    }

    const normalized = this.normalizeUrl(lead.websiteUrl);
    storage.addLog('WEBSITE', 'INFO', 'Auditing ' + normalized + ' for "' + lead.name + '"');

    let response;
    const started = Date.now();
    try {
      response = await get(normalized, {
        timeout: 12_000,
        polite: false,
        responseType: 'text',
        headers: {
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        validateStatus: () => true,
      });
    } catch (err: any) {
      // One retry over plain HTTP — many Pakistani SME sites have broken/absent TLS.
      if (normalized.startsWith('https://')) {
        try {
          response = await get(normalized.replace('https://', 'http://'), {
            timeout: 10_000,
            polite: false,
            responseType: 'text',
            validateStatus: () => true,
          });
          base.tlsIssue = true;
        } catch {
          const elapsed = Date.now() - started;
          storage.addLog('WEBSITE', 'WARN', lead.name + ': website unreachable (' + err.message + ')');
          return {
            ...base,
            status: 'POTENTIALLY_BROKEN',
            loadTimeMs: elapsed,
            detectedGaps: ['Website did not respond during a live check (timeout, DNS or TLS problem)'],
          };
        }
      } else {
        const elapsed = Date.now() - started;
        return {
          ...base,
          status: 'POTENTIALLY_BROKEN',
          loadTimeMs: elapsed,
          detectedGaps: ['Website does not load (' + err.message + ')'],
        };
      }
    }

    const loadTimeMs = Date.now() - started;
    const contentType = String(response.headers?.['content-type'] || '');
    const html = typeof response.data === 'string' ? response.data : '';
    const status = response.status || 0;
    const finalUrl = response.request?.res?.responseUrl || normalized;

    if (status >= 400) {
      // 403/429/503 are usually bot protection, not a broken site for customers.
      const blocked = [401, 403, 405, 429, 503].includes(status);
      storage.addLog('WEBSITE', 'WARN', lead.name + ': HTTP ' + status + (blocked ? ' (bot protection)' : ''));
      return {
        ...base,
        status: blocked ? 'UNKNOWN' : 'POTENTIALLY_BROKEN',
        httpStatus: status,
        finalUrl,
        loadTimeMs,
        detectedGaps: blocked
          ? ['Website blocks automated checks, so it could not be audited']
          : ['Website returns HTTP ' + status + ' to visitors'],
      };
    }

    if (!contentType.includes('html') || html.length < 120) {
      return {
        ...base,
        status: 'POTENTIALLY_BROKEN',
        httpStatus: status,
        finalUrl,
        loadTimeMs,
        detectedGaps: ['Website does not return a usable HTML page'],
      };
    }

    const lower = html.toLowerCase();
    const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(html);
    const outdated =
      /<font[\s>]/i.test(html) ||
      /<table[^>]*cellpadding/i.test(html) ||
      /<marquee/i.test(html) ||
      /flash_player/i.test(html) ||
      loadTimeMs > 4000;

    const techStack = TECH_SIGNATURES.filter((sig) => sig.test.test(html)).map((sig) => sig.name);

    const emails = this.extractEmails(html);
    const phones = this.extractPhones(html);
    const socialLinks = this.extractSocials(html);
    const hasContactForm = /<form[\s>]/i.test(html) && /(email|phone|message|contact)/i.test(html);

    const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').toLowerCase();
    const hasOnlineOrdering = ORDERING_KEYWORDS.some((kw) => text.includes(kw));
    const hasOnlineBooking = BOOKING_KEYWORDS.some((kw) => text.includes(kw));

    const gaps: string[] = [];
    let finalStatus: WebsiteStatus = 'HAS_WEBSITE';

    if (!hasViewport) {
      finalStatus = 'POOR_MOBILE';
      gaps.push('Website is not mobile responsive (no viewport meta tag)');
    } else if (outdated) {
      finalStatus = 'OUTDATED';
      gaps.push('Website uses an outdated layout / slow first response');
    }

    if (loadTimeMs > 3500) gaps.push('Slow page load (' + (loadTimeMs / 1000).toFixed(1) + 's)');
    if (base.tlsIssue) gaps.push('Website only loads over insecure HTTP (no valid SSL)');

    storage.addLog(
      'WEBSITE',
      'SUCCESS',
      lead.name + ': ' + finalStatus.replace(/_/g, ' ').toLowerCase() + ' · ' + loadTimeMs + 'ms · ' + emails.length + ' email(s) found'
    );

    return {
      status: finalStatus,
      httpStatus: status,
      finalUrl,
      htmlContent: html,
      isMobileResponsive: hasViewport,
      loadTimeMs,
      detectedGaps: gaps,
      emails,
      phones,
      socialLinks,
      techStack,
      hasContactForm,
      hasOnlineOrdering,
      hasOnlineBooking,
      tlsIssue: base.tlsIssue,
    };
  }

  private normalizeUrl(raw: string): string {
    let url = raw.trim();
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    try {
      const parsed = new URL(url);
      if (!parsed.hostname.includes('.')) throw new Error('bad host');
      return parsed.toString();
    } catch {
      return url;
    }
  }

  private extractEmails(html: string): string[] {
    const found = new Set<string>();
    const mailtoRe = /href=["']mailto:([^"'?]+)/gi;
    let match: RegExpExecArray | null;
    while ((match = mailtoRe.exec(html))) {
      const email = decodeURIComponent(match[1]).trim().toLowerCase();
      if (this.isDeliverableEmail(email)) found.add(email);
    }
    const generic = html.match(EMAIL_RE) || [];
    for (const raw of generic) {
      const email = raw.trim().toLowerCase().replace(/[.,;:]$/, '');
      if (this.isDeliverableEmail(email)) found.add(email);
    }
    return Array.from(found).slice(0, 8);
  }

  private isDeliverableEmail(email: string): boolean {
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) return false;
    if (/\.(png|jpe?g|gif|svg|webp|css|js|woff2?|ttf|ico)$/i.test(email)) return false;
    const domain = email.split('@')[1];
    if (/^(sentry|wixpress|example|domain|email|yourdomain|sentry-next)\./i.test(domain)) return false;
    if (domain.endsWith('wixpress.com') || domain.endsWith('sentry.io')) return false;
    return true;
  }

  private extractPhones(html: string): string[] {
    const found = new Set<string>();
    const telRe = /href=["']tel:([^"']+)/gi;
    let match: RegExpExecArray | null;
    while ((match = telRe.exec(html))) {
      const phone = normalizePhone(decodeURIComponent(match[1]));
      if (phone) found.add(phone);
    }
    const textPhones = html.match(/(?:\+92|0092|0)3\d{2}[\s-]?\d{7}/g) || [];
    for (const raw of textPhones) {
      const phone = normalizePhone(raw);
      if (phone) found.add(phone);
    }
    return Array.from(found).slice(0, 5);
  }

  private extractSocials(html: string): string[] {
    const links = new Set<string>();
    const re = /href=["'](https?:\/\/[^"']*(?:facebook|instagram|linkedin|twitter|x\.com|tiktok|youtube)\.com[^"']*)["']/gi;
    let match: RegExpExecArray | null;
    while ((match = re.exec(html))) {
      links.add(match[1]);
      if (links.size >= 6) break;
    }
    return Array.from(links);
  }
}

export const websiteAgent = new WebsiteAgent();
