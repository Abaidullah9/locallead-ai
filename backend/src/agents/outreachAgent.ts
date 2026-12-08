import nodemailer from 'nodemailer';
import { Lead, SystemSettings } from '../types/index.js';
import { storage } from '../db/storage.js';
import { normalizePhone } from '../lib/phone.js';
import { emailVerifier } from './emailVerifier.js';
import { pitchAgent } from './pitchAgent.js';

export interface SendResult {
  ok: boolean;
  state: 'SENT' | 'FAILED' | 'NO_CREDENTIALS' | 'SKIPPED' | 'OPTED_OUT';
  message: string;
}

export interface WhatsAppLink {
  canSend: boolean;
  phone?: string;
  message?: string;
  webUrl?: string;
  appUrl?: string;
  reason?: string;
}

export class OutreachAgent {
  // ------------------------------------------------------------- email
  canEmail(lead: Lead, settings: SystemSettings): { ok: boolean; reason?: string } {
    if (!settings.smtpUser || !settings.smtpPass) {
      return { ok: false, reason: 'Gmail/SMTP is not configured. Add your Gmail address and App Password in Settings.' };
    }
    if (storage.isSuppressed(lead.email, lead.phone)) {
      return { ok: false, reason: 'This contact is on the suppression list.' };
    }
    if (lead.status === 'OPTED_OUT' || lead.outreach.status === 'OPTED_OUT') {
      return { ok: false, reason: 'This business opted out of contact.' };
    }
    if (!lead.email) return { ok: false, reason: 'No email address found for this lead.' };
    if (!lead.emailVerified) {
      return {
        ok: false,
        reason: 'Email is not verified. Run "Refresh details" or add a verified address before sending.',
      };
    }
    if (lead.outreach.status === 'SENT' && lead.outreach.channel !== 'WHATSAPP') {
      return { ok: false, reason: 'An email has already been sent to this lead.' };
    }
    return { ok: true };
  }

  async sendEmail(lead: Lead, force = false): Promise<SendResult> {
    const settings = storage.getSettings();
    const guard = this.canEmail(lead, settings);
    if (!guard.ok) {
      const state = settings.smtpUser && settings.smtpPass ? 'SKIPPED' : 'NO_CREDENTIALS';
      lead.outreach.status = lead.outreach.status === 'SENT' ? 'SENT' : state;
      lead.outreach.errorMessage = guard.reason;
      storage.saveLead(lead);
      storage.addLog('OUTREACH', 'WARN', 'Email not sent to "' + lead.name + '": ' + guard.reason);
      return { ok: false, state: state as SendResult['state'], message: guard.reason || 'Blocked' };
    }

    const runtime = storage.getRuntime();
    if (!force) {
      if (runtime.sentToday >= settings.maxEmailsPerDay) {
        const message = 'Daily cap reached (' + runtime.sentToday + '/' + settings.maxEmailsPerDay + '). Sending resumes tomorrow.';
        storage.addLog('OUTREACH', 'WARN', message);
        return { ok: false, state: 'SKIPPED', message };
      }
      const minGap = Math.max(1, settings.dripIntervalMinutes) * 60_000;
      const since = runtime.lastSentAt ? Date.now() - new Date(runtime.lastSentAt).getTime() : Infinity;
      if (since < minGap) {
        const wait = Math.ceil((minGap - since) / 60_000);
        const message = 'Drip pacing active — next send allowed in about ' + wait + ' min.';
        storage.addLog('OUTREACH', 'INFO', message);
        return { ok: false, state: 'SKIPPED', message };
      }
    }

    // Re-check deliverability right before the real send.
    const verification = await emailVerifier.verify(lead.email!);
    if (!verification.isValid) {
      lead.outreach.status = 'FAILED';
      lead.outreach.errorMessage = 'Email is undeliverable: ' + verification.reason;
      lead.emailVerified = false;
      storage.saveLead(lead);
      storage.addLog('OUTREACH', 'WARN', 'Blocked bounce risk for ' + lead.email + ': ' + verification.reason);
      return { ok: false, state: 'FAILED', message: lead.outreach.errorMessage };
    }

    const pitches = lead.pitches.email ? lead.pitches : await pitchAgent.generatePitch(lead);
    if (!pitches.email) {
      const message = 'No email pitch could be generated.';
      storage.addLog('OUTREACH', 'ERROR', message);
      return { ok: false, state: 'FAILED', message };
    }
    lead.pitches = pitches;

    try {
      const transporter = nodemailer.createTransport({
        host: settings.smtpHost || 'smtp.gmail.com',
        port: settings.smtpPort || 587,
        secure: Boolean(settings.smtpSecure),
        auth: { user: settings.smtpUser, pass: settings.smtpPass },
        connectionTimeout: 15_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
      });

      const info = await transporter.sendMail({
        from: '"' + settings.senderName + '" <' + settings.smtpUser + '>',
        replyTo: settings.senderEmail || settings.smtpUser,
        to: lead.email,
        subject: pitches.email.subject,
        text: pitches.email.body,
      });

      lead.outreach = {
        ...lead.outreach,
        channel: lead.outreach.channel === 'WHATSAPP' ? 'BOTH' : 'EMAIL',
        status: 'SENT',
        sentAt: new Date().toISOString(),
        recipientEmail: lead.email,
        messageId: info.messageId,
        errorMessage: undefined,
        attempts: (lead.outreach.attempts || 0) + 1,
        lastAttemptAt: new Date().toISOString(),
      };
      lead.status = 'CONTACTED';
      storage.saveLead(lead);
      const runtimeAfter = storage.recordSend();

      storage.addLog(
        'OUTREACH',
        'SUCCESS',
        'Email delivered to ' + lead.email + ' ("' + lead.name + '") · ' + runtimeAfter.sentToday + '/' + settings.maxEmailsPerDay + ' today'
      );
      return { ok: true, state: 'SENT', message: 'Email delivered to ' + lead.email };
    } catch (err: any) {
      lead.outreach.status = 'FAILED';
      lead.outreach.errorMessage = err.message;
      lead.outreach.attempts = (lead.outreach.attempts || 0) + 1;
      lead.outreach.lastAttemptAt = new Date().toISOString();
      storage.saveLead(lead);
      storage.addLog('OUTREACH', 'ERROR', 'SMTP send failed for ' + lead.email + ': ' + err.message);
      return { ok: false, state: 'FAILED', message: err.message };
    }
  }

  // ---------------------------------------------------------- whatsapp
  /** Returns deep links that open the WhatsApp chat with the pitch already typed. */
  async whatsappLink(lead: Lead): Promise<WhatsAppLink> {
    if (lead.status === 'OPTED_OUT' || lead.outreach.status === 'OPTED_OUT') {
      return { canSend: false, reason: 'This business opted out of contact.' };
    }
    if (storage.isSuppressed(lead.email, lead.phone)) {
      return { canSend: false, reason: 'This contact is on the suppression list.' };
    }

    const e164 = lead.phoneE164 || normalizePhone(lead.phone);
    if (!e164) {
      return { canSend: false, reason: 'No usable phone number. Add one in the lead details.' };
    }

    let pitches = lead.pitches;
    if (!pitches.whatsapp) {
      pitches = await pitchAgent.generatePitch(lead);
      lead.pitches = pitches;
      storage.saveLead(lead);
    }
    if (!pitches.whatsapp) return { canSend: false, reason: 'Pitch could not be generated.' };

    const digits = e164.replace(/\D/g, '');
    const text = encodeURIComponent(pitches.whatsapp);
    return {
      canSend: true,
      phone: e164,
      message: pitches.whatsapp,
      webUrl: 'https://wa.me/' + digits + '?text=' + text,
      appUrl: 'whatsapp://send?phone=' + digits + '&text=' + text,
    };
  }

  /** The user clicked WhatsApp — chat opened, message still needs their Enter key. */
  markWhatsAppOpened(lead: Lead): Lead {
    lead.outreach.status = 'OPENED';
    lead.outreach.channel = lead.outreach.channel === 'EMAIL' ? 'BOTH' : 'WHATSAPP';
    lead.outreach.openedAt = new Date().toISOString();
    lead.outreach.recipientPhone = lead.phoneE164 || normalizePhone(lead.phone);
    lead.outreach.errorMessage = undefined;
    lead.outreach.attempts = (lead.outreach.attempts || 0) + 1;
    lead.outreach.lastAttemptAt = new Date().toISOString();
    storage.saveLead(lead);
    storage.addLog('OUTREACH', 'INFO', 'WhatsApp chat opened for "' + lead.name + '" — message pre-filled, waiting for manual send.');
    return lead;
  }

  /** Confirmed by the user after pressing send inside WhatsApp. */
  markWhatsAppSent(lead: Lead): Lead {
    lead.outreach.status = 'SENT';
    lead.outreach.channel = lead.outreach.channel === 'EMAIL' ? 'BOTH' : 'WHATSAPP';
    lead.outreach.sentAt = lead.outreach.sentAt || new Date().toISOString();
    lead.outreach.recipientPhone = lead.phoneE164 || normalizePhone(lead.phone);
    lead.outreach.errorMessage = undefined;
    lead.status = 'CONTACTED';
    if (lead.outreach.channel === 'WHATSAPP') storage.recordSend();
    storage.saveLead(lead);
    storage.addLog('OUTREACH', 'SUCCESS', 'WhatsApp message confirmed as sent to "' + lead.name + '" (' + (lead.phoneE164 || lead.phone) + ')');
    return lead;
  }

  optOut(lead: Lead, reason = 'Manual opt-out'): Lead {
    lead.status = 'OPTED_OUT';
    lead.outreach.status = 'OPTED_OUT';
    lead.outreach.errorMessage = undefined;
    lead.notes = (lead.notes ? lead.notes + '\n' : '') + reason + ' (' + new Date().toISOString() + ')';
    if (lead.email) storage.addSuppression({ email: lead.email, reason, addedAt: new Date().toISOString() });
    if (lead.phone) storage.addSuppression({ phone: lead.phone, reason, addedAt: new Date().toISOString() });
    storage.saveLead(lead);
    storage.addLog('OUTREACH', 'WARN', '"' + lead.name + '" opted out. They will never be contacted again.');
    return lead;
  }

  async verifySmtp(): Promise<{ ok: boolean; message: string }> {
    const settings = storage.getSettings();
    if (!settings.smtpUser || !settings.smtpPass) {
      return { ok: false, message: 'Add your Gmail address and App Password first.' };
    }
    try {
      const transporter = nodemailer.createTransport({
        host: settings.smtpHost || 'smtp.gmail.com',
        port: settings.smtpPort || 587,
        secure: Boolean(settings.smtpSecure),
        auth: { user: settings.smtpUser, pass: settings.smtpPass },
        connectionTimeout: 12_000,
      });
      await transporter.verify();
      return { ok: true, message: 'Connected to ' + (settings.smtpHost || 'smtp.gmail.com') + ' as ' + settings.smtpUser };
    } catch (err: any) {
      return { ok: false, message: err.message };
    }
  }
}

export const outreachAgent = new OutreachAgent();
