import { useEffect, useState } from 'react';
import { CalendarClock, Info, MapPin, Target } from 'lucide-react';
import { api } from '../lib/api';
import type { Campaign, MetaInfo } from '../types';
import { Button, Field, Modal, Toggle, inputClass, selectClass } from './ui';
import { useToast } from './Toast';

interface CampaignModalProps {
  open: boolean;
  campaign: Campaign | null;
  meta: MetaInfo | null;
  onClose: () => void;
  onSaved: (campaign: Campaign) => void;
}

const intervalOptions = [30, 60, 120, 180, 240, 360, 480, 720, 1440];

export function CampaignModal({ open, campaign, meta, onClose, onSaved }: CampaignModalProps) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    city: 'Lahore',
    category: 'Restaurants & Cafes',
    radiusKm: 12,
    serviceToPitch: 'Direct online ordering & digital menu',
    maxLeadsPerRun: 20,
    minScoreToContact: 55,
    intervalMinutes: 180,
    isActive: true,
    autoOutreach: false,
    requireContact: true,
  });

  useEffect(() => {
    if (!open) return;
    if (campaign) {
      setForm({
        name: campaign.name,
        city: campaign.city,
        category: campaign.category,
        radiusKm: campaign.radiusKm,
        serviceToPitch: campaign.serviceToPitch,
        maxLeadsPerRun: campaign.maxLeadsPerRun,
        minScoreToContact: campaign.minScoreToContact,
        intervalMinutes: campaign.intervalMinutes,
        isActive: campaign.isActive,
        autoOutreach: campaign.autoOutreach,
        requireContact: campaign.requireContact !== false,
      });
    } else {
      setForm({
        name: '',
        city: 'Lahore',
        category: 'Restaurants & Cafes',
        radiusKm: 12,
        serviceToPitch: 'Direct online ordering & digital menu',
        maxLeadsPerRun: 20,
        minScoreToContact: 55,
        intervalMinutes: 180,
        isActive: true,
        autoOutreach: false,
        requireContact: true,
      });
    }
  }, [open, campaign]);

  const patch = (value: Partial<typeof form>) => setForm((current) => ({ ...current, ...value }));

  const save = async () => {
    if (!form.name.trim()) {
      toast.error('Name is required', 'Give the campaign a clear name, e.g. "Lahore coffee shops".');
      return;
    }
    setSaving(true);
    try {
      const saved = await api.saveCampaign({ ...form, id: campaign?.id });
      onSaved(saved);
      toast.success(campaign ? 'Campaign updated' : 'Campaign created', saved.name);
      onClose();
    } catch (error) {
      toast.error('Could not save campaign', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={campaign ? 'Edit campaign' : 'New campaign'}
      subtitle={campaign ? 'Changes apply to the next scheduled sweep.' : 'Choose who to find and how often to look.'}
      width="max-w-2xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={saving} onClick={save}>{campaign ? 'Save changes' : 'Create campaign'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Campaign name">
          <input value={form.name} onChange={(event) => patch({ name: event.target.value })} placeholder="Lahore coffee shops" className={inputClass} />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="City">
            <div className="relative">
              <MapPin size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#5f6775]" />
              <select value={form.city} onChange={(event) => patch({ city: event.target.value })} className={selectClass + ' w-full pl-8'}>
                {(meta?.cities || ['Lahore', 'Karachi', 'Islamabad']).map((city) => <option key={city} value={city}>{city}</option>)}
              </select>
            </div>
          </Field>
          <Field label="Category">
            <select value={form.category} onChange={(event) => patch({ category: event.target.value })} className={selectClass + ' w-full'}>
              {(meta?.categories || [{ label: 'Restaurants & Cafes' }]).map((category) => (
                <option key={category.label} value={category.label}>{category.label}</option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Search radius" hint={form.radiusKm + ' km around the city centre. Larger radius = more results, slower sweep.'}>
            <input
              type="range"
              min={1}
              max={40}
              step={1}
              value={form.radiusKm}
              onChange={(event) => patch({ radiusKm: Number(event.target.value) })}
              className="mt-2 w-full accent-[#c9f45a]"
            />
          </Field>
          <Field label="Leads per sweep" hint="Maximum new businesses added each run.">
            <input
              type="number"
              min={1}
              max={100}
              value={form.maxLeadsPerRun}
              onChange={(event) => patch({ maxLeadsPerRun: Number(event.target.value) })}
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="What you are selling" hint="Used by the pitch writer, e.g. “Direct online ordering & digital menu”.">
          <input value={form.serviceToPitch} onChange={(event) => patch({ serviceToPitch: event.target.value })} className={inputClass} />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Minimum score to pitch" hint="Lower = more leads, higher = hotter leads.">
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={form.minScoreToContact}
                onChange={(event) => patch({ minScoreToContact: Number(event.target.value) })}
                className="w-full accent-[#c9f45a]"
              />
              <span className="mono w-8 text-right text-[12px] text-[#dfe3ea]">{form.minScoreToContact}</span>
            </div>
          </Field>
          <Field label="Sweep interval">
            <div className="relative">
              <CalendarClock size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#5f6775]" />
              <select value={form.intervalMinutes} onChange={(event) => patch({ intervalMinutes: Number(event.target.value) })} className={selectClass + ' w-full pl-8'}>
                {intervalOptions.map((minutes) => (
                  <option key={minutes} value={minutes}>{minutes < 60 ? minutes + ' minutes' : minutes / 60 + ' hour' + (minutes > 60 ? 's' : '')}</option>
                ))}
              </select>
            </div>
          </Field>
        </div>

        <div className="space-y-3 rounded-xl border border-line bg-[#0a0c11] p-3.5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[12.5px] font-medium text-[#e9ecf1]">Only import contactable businesses</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#6c7482]">Skip listings with no phone, email or website. Keeps every lead actionable.</p>
            </div>
            <Toggle checked={form.requireContact} onChange={(next) => patch({ requireContact: next })} label="Require contact info" />
          </div>
          <div className="h-px bg-line" />
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[12.5px] font-medium text-[#e9ecf1]">Auto-send outreach</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#6c7482]">Email leads at or above the score, respecting your daily cap. Off means you approve every send.</p>
            </div>
            <Toggle checked={form.autoOutreach} onChange={(next) => patch({ autoOutreach: next })} label="Auto outreach" />
          </div>
          <div className="h-px bg-line" />
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[12.5px] font-medium text-[#e9ecf1]">Campaign active</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#6c7482]">Paused campaigns never run on the schedule.</p>
            </div>
            <Toggle checked={form.isActive} onChange={(next) => patch({ isActive: next })} label="Campaign active" />
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-[#22303f] bg-[#0d1520] p-3 text-[11.5px] leading-relaxed text-[#8fb3d9]">
          <Info size={14} className="mt-0.5 shrink-0" />
          <p>
            Every sweep reads live OpenStreetMap data, then audits each website with a real HTTP request. No API keys or paid credits are used.
            {campaign ? ' Lead scores update on the next sweep.' : ''}
          </p>
        </div>
      </div>
    </Modal>
  );
}
