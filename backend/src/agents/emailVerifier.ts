import dns from 'dns';
import { storage } from '../db/storage.js';

// Public resolvers keep MX lookups reliable even when the ISP DNS is flaky.
try {
  dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']);
} catch {
  /* fall back to system resolvers */
}

const cache = new Map<string, { at: number; result: EmailVerificationResult }>();
const CACHE_TTL = 1000 * 60 * 60 * 6;

export interface EmailVerificationResult {
  isValid: boolean;
  email: string;
  domain: string;
  mxRecord?: string;
  reason?: string;
}

export class EmailVerifier {
  /** Free, native MX check: does this domain actually accept mail? */
  async verify(email: string): Promise<EmailVerificationResult> {
    const cleanEmail = (email || '').trim().toLowerCase();
    const base: EmailVerificationResult = { isValid: false, email: cleanEmail, domain: '' };

    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { ...base, reason: 'Malformed email address' };
    }

    const domain = cleanEmail.split('@')[1];
    base.domain = domain;

    const rfc = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
    if (!rfc.test(cleanEmail)) return { ...base, reason: 'Invalid email syntax' };

    const blocked = [
      'example.com',
      'example.org',
      'test.com',
      'dummy.com',
      'placeholder.com',
      'tempmail.com',
      'mailinator.com',
      'yourdomain.com',
      'email.com',
    ];
    if (blocked.includes(domain)) return { ...base, reason: 'Placeholder domain' };

    const cached = cache.get(domain);
    if (cached && Date.now() - cached.at < CACHE_TTL) {
      return { ...cached.result, email: cleanEmail };
    }

    let result: EmailVerificationResult;
    try {
      const records = await dns.promises.resolveMx(domain);
      if (!records || records.length === 0) {
        result = { ...base, reason: 'Domain "' + domain + '" has no MX mail server' };
      } else {
        records.sort((a, b) => a.priority - b.priority);
        result = { ...base, isValid: true, mxRecord: records[0].exchange };
      }
    } catch (err: any) {
      let reason = 'DNS lookup failed for "' + domain + '"';
      if (err.code === 'ENOTFOUND') reason = 'Domain "' + domain + '" does not exist';
      else if (err.code === 'ENODATA') reason = 'Domain "' + domain + '" has no MX records';
      else if (err.code === 'ETIMEOUT') reason = 'DNS lookup timed out';

      // RFC 5321 allows an implicit MX on the A record when no MX exists.
      if (err.code === 'ENODATA') {
        try {
          const addresses = await dns.promises.resolve4(domain);
          if (addresses.length > 0) {
            result = { ...base, isValid: true, mxRecord: addresses[0] + ' (implicit A record)' };
            cache.set(domain, { at: Date.now(), result });
            return { ...result, email: cleanEmail };
          }
        } catch {
          /* keep failure */
        }
      }
      result = { ...base, reason };
    }

    cache.set(domain, { at: Date.now(), result });

    if (!result.isValid) {
      storage.addLog('OUTREACH', 'INFO', 'Email check: ' + cleanEmail + ' unusable — ' + result.reason);
    }
    return { ...result, email: cleanEmail };
  }
}

export const emailVerifier = new EmailVerifier();
