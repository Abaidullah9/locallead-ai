import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Database,
  KeyRound,
  Loader2,
  Mail,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { PublicSettings, SystemInfo } from '../types';
import { Badge, Button, Field, Modal, Toggle, inputClass, selectClass } from './ui';
import { useToast } from './Toast';

interface SettingsModalProps {
  open: boolean;
  settings: PublicSettings | null;
  onClose: () => void;
  onSaved: (settings: PublicSettings) => void;
}

type Tab = 'outreach' | 'email' | 'ai' | 'data';

const tabs: Array<{ id: Tab; label: string; icon: ReactNode }> = [
  { id: 'outreach', label: 'Outreach', icon: <Send size={13} /> },
  { id: 'email', label: 'Email', icon: <Mail size={13} /> },
  { id: 'ai', label: 'AI writer', icon: <Bot size={13} /> },
  { id: 'data', label: 'Data', icon: <Database size={13} /> },
];

export function SettingsModal({ open, settings, onClose, onSaved }: SettingsModalProps) {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('outreach');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<null | 'email' | 'ai'>(null);
  const [system, setSystem] = useState<SystemInfo | null>(null);
  const [form, setForm] = useState({
    autoPilotEnabled: true,
    outreachChannel: 'EMAIL',
    minScoreThreshold: 55,
    maxEmailsPerDay: 40,
    dripIntervalMinutes: 5,
    senderName: '',
    senderEmail: '',
    senderTitle: '',
    portfolioLink: '',
    servicesText: '',
    llmProvider: 'gemini',
    llmModel: '',
    llmKey: '',
    smtpHost: 'smtp.gmail.com',
    smtpPort: 587,
    smtpUser: '',
    smtpPass: '',
    smtpSecure: false,
  });

  useEffect(() => {
    if (!open || !settings) return;
    setForm({
      autoPilotEnabled: settings.autoPilotEnabled,
      outreachChannel: settings.outreachChannel,
      minScoreThreshold: settings.minScoreThreshold,
      maxEmailsPerDay: settings.maxEmailsPerDay,
      dripIntervalMinutes: settings.dripIntervalMinutes,
      senderName: settings.senderName || '',
      senderEmail: settings.senderEmail || '',
      senderTitle: settings.senderTitle || '',
      portfolioLink: settings.portfolioLink || '',
      servicesText: (settings.servicesOffered || []).join('\n'),
      llmProvider: settings.llmProvider || 'gemini',
      llmModel: settings.llmModel || '',
      llmKey: '',
      smtpHost: settings.smtpHost || 'smtp.gmail.com',
      smtpPort: settings.smtpPort || 587,
      smtpUser: settings.smtpUser || '',
      smtpPass: '',
      smtpSecure: Boolean(settings.smtpSecure),
    });
    api.system().then(setSystem).catch(() => undefined);
  }, [open, settings]);

  const patch = (value: Partial<typeof form>) => setForm((current) => ({ ...current, ...value }));

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        autoPilotEnabled: form.autoPilotEnabled,
        outreachChannel: form.outreachChannel as PublicSettings['outreachChannel'],
        minScoreThreshold: Number(form.minScoreThreshold),
        maxEmailsPerDay: Number(form.maxEmailsPerDay),
        dripIntervalMinutes: Number(form.dripIntervalMinutes),
        senderName: form.senderName,
        senderEmail: form.senderEmail,
        senderTitle: form.senderTitle,
        portfolioLink: form.portfolioLink,
        servicesOffered: form.servicesText.split('\n').map((line) => line.trim()).filter(Boolean),
        llmProvider: form.llmProvider as 'gemini' | 'openai',
        llmModel: form.llmModel,
        smtpHost: form.smtpHost,
        smtpPort: Number(form.smtpPort),
        smtpUser: form.smtpUser,
        smtpSecure: form.smtpSecure,
        ...(form.smtpPass.trim() ? { smtpPass: form.smtpPass.trim() } : {}),
        ...(form.llmKey.trim() ? { llmApiKey: form.llmKey.trim() } : {}),
      };
      const updated = await api.saveSettings(payload);
      onSaved(updated);
      toast.success('Settings saved', 'Changes are live immediately.');
      onClose();
    } catch (error) {
      toast.error('Could not save settings', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setSaving(false);
    }
  };

  const testEmail = async () => {
    setTesting('email');
    try {
      const response = await api.testEmail();
      toast.success('SMTP connected', response.data.message);
    } catch (error) {
      toast.error('SMTP test failed', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setTesting(null);
    }
  };

  const testAi = async () => {
    setTesting('ai');
    try {
      const response = await api.testLlm();
      toast.success('AI writer is working', response.data.sample || 'Your key generated a live pitch.');
    } catch (error) {
      toast.error('AI test failed', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setTesting(null);
    }
  };

  const clearSecret = async (key: 'smtp' | 'llm') => {
    try {
      const updated = await api.saveSettings(key === 'smtp' ? { clearSmtpPass: true } : { clearLlmApiKey: true });
      onSaved(updated);
      toast.info(key === 'smtp' ? 'Gmail password removed' : 'AI key removed', 'The free built-in copywriter stays available.');
    } catch (error) {
      toast.error('Could not remove secret', error instanceof Error ? error.message : 'Unknown error');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Settings"
      subtitle="Identity, delivery and the free data engine."
      width="max-w-2xl"
      footer={
        tab === 'data' ? (
          <Button variant="secondary" onClick={onClose}>Close</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button variant="primary" loading={saving} onClick={save} icon={<CheckCircle2 size={13} />}>Save settings</Button>
          </>
        )
      }
    >
      {!settings ? (
        <div className="flex h-40 items-center justify-center text-fog"><Loader2 size={16} className="animate-spin" /></div>
      ) : (
        <div className="space-y-4">
          <div className="flex gap-1 rounded-xl border border-line bg-[#0a0c11] p-1">
            {tabs.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                aria-label={item.label}
                className={
                  'flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-2 text-[10px] font-medium transition-colors sm:flex-row sm:gap-1.5 sm:px-2 sm:py-1.5 sm:text-[11.5px] ' +
                  (tab === item.id ? 'bg-[#1a2013] text-accent' : 'text-[#7c8494] hover:text-white')
                }
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          {tab === 'outreach' && (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4 rounded-xl border border-line bg-[#0a0c11] p-3.5">
                <div>
                  <p className="text-[12.5px] font-medium text-[#e9ecf1]">Autopilot</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[#6c7482]">Run campaigns on their saved schedule, around the clock.</p>
                </div>
                <Toggle checked={form.autoPilotEnabled} onChange={(next) => patch({ autoPilotEnabled: next })} label="Autopilot" />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Preferred channel" hint="WhatsApp opens with a prefilled message; you press send inside WhatsApp.">
                  <select value={form.outreachChannel} onChange={(event) => patch({ outreachChannel: event.target.value })} className={selectClass + ' w-full'}>
                    <option value="EMAIL">Email only</option>
                    <option value="WHATSAPP">WhatsApp only</option>
                    <option value="BOTH">Email + WhatsApp</option>
                    <option value="NONE">Do not contact automatically</option>
                  </select>
                </Field>
                <Field label="Minimum score to contact" hint="Applies to every campaign unless overridden.">
                  <input type="number" min={0} max={100} value={form.minScoreThreshold} onChange={(event) => patch({ minScoreThreshold: Number(event.target.value) })} className={inputClass} />
                </Field>
                <Field label="Daily email cap" hint="Hard stop so a free Gmail account never gets flagged.">
                  <input type="number" min={1} max={500} value={form.maxEmailsPerDay} onChange={(event) => patch({ maxEmailsPerDay: Number(event.target.value) })} className={inputClass} />
                </Field>
                <Field label="Drip interval (minutes)" hint="Minimum gap between two automated emails.">
                  <input type="number" min={1} max={240} value={form.dripIntervalMinutes} onChange={(event) => patch({ dripIntervalMinutes: Number(event.target.value) })} className={inputClass} />
                </Field>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Your name">
                  <input value={form.senderName} onChange={(event) => patch({ senderName: event.target.value })} className={inputClass} />
                </Field>
                <Field label="Reply-to email">
                  <input value={form.senderEmail} onChange={(event) => patch({ senderEmail: event.target.value })} placeholder="you@gmail.com" className={inputClass} />
                </Field>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Title / signature">
                  <input value={form.senderTitle} onChange={(event) => patch({ senderTitle: event.target.value })} className={inputClass} />
                </Field>
                <Field label="Portfolio link" hint="Optional. Added to the WhatsApp pitch when present.">
                  <input value={form.portfolioLink} onChange={(event) => patch({ portfolioLink: event.target.value })} placeholder="https://…" className={inputClass} />
                </Field>
              </div>

              <Field label="Services you offer" hint="One per line. The pitch writer picks the most relevant one.">
                <textarea
                  value={form.servicesText}
                  onChange={(event) => patch({ servicesText: event.target.value })}
                  rows={5}
                  className={inputClass + ' h-auto resize-y py-2 leading-relaxed'}
                />
              </Field>
            </div>
          )}

          {tab === 'email' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#22303f] bg-[#0d1520] p-3.5 text-[11.5px] leading-relaxed text-[#8fb3d9]">
                <p className="flex items-center gap-1.5 font-semibold text-[#b8d3ef]"><ShieldCheck size={13} /> Gmail app password</p>
                <p className="mt-1.5">
                  Turn on 2-step verification, then create an app password at{' '}
                  <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" className="underline">myaccount.google.com/apppasswords</a>.
                  Paste the 16-character password below — never your normal Gmail password.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Gmail address">
                  <input value={form.smtpUser} onChange={(event) => patch({ smtpUser: event.target.value })} placeholder="you@gmail.com" className={inputClass} />
                </Field>
                <Field label="App password">
                  <input
                    type="password"
                    value={form.smtpPass}
                    onChange={(event) => patch({ smtpPass: event.target.value })}
                    placeholder={settings.hasSmtpPass ? '•••••••• saved — leave blank to keep' : 'xxxx xxxx xxxx xxxx'}
                    className={inputClass}
                  />
                </Field>
                <Field label="SMTP host">
                  <input value={form.smtpHost} onChange={(event) => patch({ smtpHost: event.target.value })} className={inputClass} />
                </Field>
                <Field label="Port">
                  <input type="number" value={form.smtpPort} onChange={(event) => patch({ smtpPort: Number(event.target.value) })} className={inputClass} />
                </Field>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-line bg-[#0a0c11] p-3.5">
                <div>
                  <p className="text-[12.5px] font-medium text-[#e9ecf1]">Implicit TLS (port 465)</p>
                  <p className="mt-0.5 text-[11px] text-[#6c7482]">Leave off for Gmail on port 587.</p>
                </div>
                <Toggle checked={form.smtpSecure} onChange={(next) => patch({ smtpSecure: next })} label="Use implicit TLS" />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" icon={<Send size={13} />} loading={testing === 'email'} onClick={testEmail}>
                  Test connection
                </Button>
                {settings.hasSmtpPass && (
                  <Button variant="ghost" icon={<Trash2 size={12} />} onClick={() => clearSecret('smtp')}>Remove saved password</Button>
                )}
                <span className="ml-auto flex items-center gap-1.5 text-[10.5px] text-[#6c7482]">
                  {settings.smtpConfigured ? <Badge tone="success" dot>Ready</Badge> : <Badge tone="warn" dot>Not configured</Badge>}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-[#5f6775]">
                Automated sending also verifies the recipient's mail server (MX) right before every send, so you never burn your reputation on
                dead addresses.
              </p>
            </div>
          )}

          {tab === 'ai' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#2a2a1a] bg-[#15140c] p-3.5 text-[11.5px] leading-relaxed text-[#cfc48f]">
                <p className="flex items-center gap-1.5 font-semibold text-[#e6d9a0]"><Sparkles size={13} /> Optional — the free writer is always on</p>
                <p className="mt-1.5">
                  Without a key, pitches come from a deterministic copywriter built into the app: real gaps, real business name, zero cost.
                  Add a Gemini or OpenAI key only if you want more varied phrasing.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Provider">
                  <select value={form.llmProvider} onChange={(event) => patch({ llmProvider: event.target.value })} className={selectClass + ' w-full'}>
                    <option value="gemini">Google Gemini</option>
                    <option value="openai">OpenAI</option>
                  </select>
                </Field>
                <Field label="Model" hint={form.llmProvider === 'gemini' ? 'Default: gemini-2.5-flash' : 'Default: gpt-4.1-mini'}>
                  <input value={form.llmModel} onChange={(event) => patch({ llmModel: event.target.value })} placeholder={form.llmProvider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4.1-mini'} className={inputClass} />
                </Field>
              </div>

              <Field label="API key">
                <div className="relative">
                  <KeyRound size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#5f6775]" />
                  <input
                    type="password"
                    value={form.llmKey}
                    onChange={(event) => patch({ llmKey: event.target.value })}
                    placeholder={settings.hasLlmApiKey ? '•••••••• saved — leave blank to keep' : 'Paste your key'}
                    className={inputClass + ' pl-8'}
                  />
                </div>
              </Field>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" icon={<Bot size={13} />} loading={testing === 'ai'} onClick={testAi} disabled={!settings.hasLlmApiKey && !form.llmKey}>
                  Test a live pitch
                </Button>
                {settings.hasLlmApiKey && (
                  <Button variant="ghost" icon={<Trash2 size={12} />} onClick={() => clearSecret('llm')}>Remove key</Button>
                )}
                <span className="ml-auto flex items-center gap-1.5 text-[10.5px] text-[#6c7482]">
                  {settings.hasLlmApiKey ? <Badge tone="success" dot>Key saved</Badge> : <Badge tone="neutral">Free templates</Badge>}
                </span>
              </div>
            </div>
          )}

          {tab === 'data' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <DataStat label="Leads" value={system?.counts.leads ?? 0} />
                <DataStat label="Campaigns" value={system?.counts.campaigns ?? 0} />
                <DataStat label="Suppressed" value={system?.counts.suppressed ?? 0} />
                <DataStat label="Sent today" value={system?.runtime.sentToday ?? 0} />
              </div>

              <div className="rounded-xl border border-line bg-[#0a0c11] p-4">
                <p className="label">Where the data comes from</p>
                <p className="mt-2 text-[12px] leading-relaxed text-[#a7aebc]">
                  {system?.dataSource || 'OpenStreetMap'} — free, keyless and community-maintained. Business names, addresses, phones and
                  websites are read directly from the map. Website audits are live HTTP requests, never cached guesses.
                </p>
                <p className="mt-2 text-[10.5px] text-[#5f6775]">{system?.dataLicense || '© OpenStreetMap contributors, ODbL'}</p>
              </div>

              <div className="rounded-xl border border-line bg-[#0a0c11] p-4">
                <p className="label">Local-first storage</p>
                <p className="mt-2 text-[11.5px] leading-relaxed text-[#8b93a4]">
                  Every lead, log, campaign and setting lives in <span className="mono text-[#c7ccd6]">backend/data</span> as plain JSON. Nothing is sent
                  to a third-party CRM. Back up that folder to move your whole workspace.
                </p>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[#3a2a1a] bg-[#171008] p-3.5">
                <div>
                  <p className="text-[12px] font-medium text-[#e6d9a0]">Version {system?.version || '2.0.0'}</p>
                  <p className="mt-0.5 text-[10.5px] text-[#8f7a60]">Node {system?.node || ''} · uptime {Math.round((system?.uptimeSeconds || 0) / 60)}m</p>
                </div>
                <AlertTriangle size={16} className="text-[#8f7a60]" />
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function DataStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-line bg-[#0a0c11] px-3 py-2.5">
      <p className="label">{label}</p>
      <p className="mono mt-1 text-[18px] font-semibold text-white">{value}</p>
    </div>
  );
}
