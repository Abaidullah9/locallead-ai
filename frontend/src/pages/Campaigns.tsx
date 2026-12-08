import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  CalendarClock,
  Edit3,
  MapPin,
  Pause,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Timer,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Campaign, MetaInfo } from '../types';
import { Badge, Button, EmptyState, Modal, Skeleton, Toggle } from '../components/ui';
import { CampaignModal } from '../components/CampaignModal';
import { useToast } from '../components/Toast';
import { inFuture, minutesLabel, timeAgo } from '../lib/format';

interface CampaignsProps {
  onChanged: () => void;
}

export function Campaigns({ onChanged }: CampaignsProps) {
  const toast = useToast();
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [meta, setMeta] = useState<MetaInfo | null>(null);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Campaign | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [nextCampaigns, nextMeta] = await Promise.all([api.campaigns(), api.meta()]);
      setCampaigns(nextCampaigns);
      setMeta(nextMeta);
    } catch (error) {
      setCampaigns((current) => current ?? []);
      toast.error('Could not load campaigns', error instanceof Error ? error.message : 'Unknown error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (campaign: Campaign) => {
    setEditing(campaign);
    setModalOpen(true);
  };

  const run = async (campaign: Campaign) => {
    setRunningId(campaign.id);
    try {
      const result = await api.runCampaign(campaign.id);
      if (result.count > 0) {
        toast.success(campaign.name, 'Added ' + result.count + ' new lead' + (result.count === 1 ? '' : 's') + '. Open Leads to review them.');
      } else {
        toast.info(campaign.name, result.note || 'No new contactable businesses — this area is already covered.');
      }
      await load();
      onChanged();
    } catch (error) {
      toast.error('Sweep failed', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setRunningId(null);
    }
  };

  const toggle = async (campaign: Campaign, next: boolean) => {
    setTogglingId(campaign.id);
    try {
      const updated = await api.updateCampaign(campaign.id, { isActive: next });
      setCampaigns((current) => (current ? current.map((item) => (item.id === updated.id ? updated : item)) : current));
      toast.info(next ? 'Campaign resumed' : 'Campaign paused', campaign.name);
    } catch (error) {
      toast.error('Could not update', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setTogglingId(null);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteCampaign(deleteTarget.id);
      setCampaigns((current) => (current ? current.filter((item) => item.id !== deleteTarget.id) : current));
      toast.success('Campaign deleted', deleteTarget.name + ' will no longer sweep.');
      setDeleteTarget(null);
      onChanged();
    } catch (error) {
      toast.error('Could not delete', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setDeleting(false);
    }
  };

  const stats = useMemo(() => {
    const list = campaigns || [];
    return {
      active: list.filter((campaign) => campaign.isActive).length,
      leads: list.reduce((sum, campaign) => sum + (campaign.leadCount || 0), 0),
      next: list.filter((campaign) => campaign.isActive && campaign.nextRunAt).sort((a, b) => new Date(a.nextRunAt!).getTime() - new Date(b.nextRunAt!).getTime())[0],
    };
  }, [campaigns]);

  return (
    <div className="animate-fade-in">
      <section className="flex flex-col gap-4 pb-5 pt-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="label">Engine</span>
          <h1 className="mt-2 text-[26px] font-bold text-white">Campaigns</h1>
          <p className="mt-1 max-w-xl text-[13px] text-fog">
            Point the engine at a city and a category. Each campaign discovers, audits and scores on your schedule.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" icon={<RefreshCw size={14} />} onClick={load}>Refresh</Button>
          <Button variant="primary" icon={<Plus size={14} />} onClick={openNew}>New campaign</Button>
        </div>
      </section>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={<Radar size={14} />} label="Campaigns" value={campaigns ? String(campaigns.length) : '—'} />
        <Stat icon={<Play size={14} />} label="Active" value={campaigns ? String(stats.active) : '—'} />
        <Stat icon={<Users size={14} />} label="Leads collected" value={campaigns ? String(stats.leads) : '—'} />
        <Stat icon={<CalendarClock size={14} />} label="Next sweep" value={stats.next?.nextRunAt ? inFuture(stats.next.nextRunAt) : '—'} />
      </div>

      {campaigns === null ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="h-[240px] rounded-2xl" />)}
        </div>
      ) : campaigns.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Radar size={20} />}
            title="No campaigns yet"
            description="A campaign is a saved search — city, category and schedule. Create one and the engine starts working immediately."
            action={<Button variant="primary" icon={<Plus size={13} />} onClick={openNew}>Create your first campaign</Button>}
          />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {campaigns.map((campaign) => (
            <article key={campaign.id} className="card card-hover flex flex-col p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={'h-2 w-2 shrink-0 rounded-full ' + (campaign.isActive ? 'bg-[#6fe3a1] shadow-[0_0_10px_rgba(111,227,161,0.7)]' : 'bg-[#4a5261]')} />
                    <h2 className="truncate text-[14px] font-semibold text-white">{campaign.name}</h2>
                  </div>
                  <p className="mt-1 flex items-center gap-1 text-[11.5px] text-fog">
                    <MapPin size={10} /> {campaign.city} · {campaign.category}
                  </p>
                </div>
                <Toggle
                  checked={campaign.isActive}
                  disabled={togglingId === campaign.id}
                  onChange={(next) => toggle(campaign, next)}
                  label={'Toggle ' + campaign.name}
                />
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge tone={campaign.autoOutreach ? 'accent' : 'neutral'}>{campaign.autoOutreach ? 'Auto-send on' : 'Manual send'}</Badge>
                <Badge tone="neutral">{campaign.requireContact !== false ? 'Contact required' : 'All businesses'}</Badge>
                <Badge tone="info">Score ≥ {campaign.minScoreToContact}</Badge>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                <span className="flex items-center gap-1.5 text-[#8b93a4]"><Timer size={11} /> every {minutesLabel(campaign.intervalMinutes)}</span>
                <span className="flex items-center gap-1.5 text-[#8b93a4]"><Radar size={11} /> {campaign.radiusKm} km radius</span>
                <span className="flex items-center gap-1.5 text-[#8b93a4]"><Users size={11} /> {campaign.leadCount || 0} leads</span>
                <span className="flex items-center gap-1.5 text-[#8b93a4]"><Zap size={11} /> max {campaign.maxLeadsPerRun}/run</span>
              </div>

              <div className="mt-3 rounded-lg border border-line bg-[#0a0c11] px-3 py-2">
                <div className="flex items-center justify-between text-[10.5px] text-[#6c7482]">
                  <span>Last sweep</span>
                  <span className="mono text-[#a7aebc]">{campaign.lastRunAt ? timeAgo(campaign.lastRunAt) : 'never'}</span>
                </div>
                {campaign.lastResult ? (
                  <p className="mt-1 text-[10.5px] text-[#7c8494]">
                    +{campaign.lastResult.discovered} discovered · {campaign.lastResult.pitched} pitched
                  </p>
                ) : (
                  <p className="mt-1 text-[10.5px] text-[#5f6775]">No sweep recorded yet.</p>
                )}
                {campaign.isActive && campaign.nextRunAt && (
                  <p className="mono mt-1 text-[9.5px] uppercase tracking-wider text-[#4f5765]">Next {inFuture(campaign.nextRunAt)}</p>
                )}
              </div>

              <div className="mt-3 flex items-center gap-1.5 border-t border-line pt-3">
                <Button
                  size="sm"
                  variant="primary"
                  icon={<Play size={11} fill="currentColor" />}
                  loading={runningId === campaign.id}
                  onClick={() => run(campaign)}
                >
                  {runningId === campaign.id ? 'Sweeping…' : 'Run now'}
                </Button>
                <Button size="sm" variant="ghost" icon={<Edit3 size={12} />} onClick={() => openEdit(campaign)}>Edit</Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={campaign.isActive ? <Pause size={12} /> : <Play size={12} />}
                  onClick={() => toggle(campaign, !campaign.isActive)}
                  loading={togglingId === campaign.id}
                >
                  {campaign.isActive ? 'Pause' : 'Resume'}
                </Button>
                <button
                  onClick={() => setDeleteTarget(campaign)}
                  className="ml-auto rounded-lg p-1.5 text-[#5f6775] transition-colors hover:bg-[#2a1517] hover:text-danger"
                  aria-label={'Delete ' + campaign.name}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </article>
          ))}
          <button
            onClick={openNew}
            className="group flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#2a313d] p-6 text-[#6c7482] transition-colors hover:border-accent/40 hover:text-accent"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#2a313d] transition-colors group-hover:border-accent/40">
              <Plus size={16} />
            </span>
            <span className="text-[12.5px] font-medium">Add another campaign</span>
            <span className="max-w-[180px] text-center text-[10.5px] leading-relaxed text-[#5f6775]">A new city, a new niche, a new stream of leads.</span>
          </button>
        </div>
      )}

      <CampaignModal
        open={modalOpen}
        campaign={editing}
        meta={meta}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          load();
          onChanged();
        }}
      />

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete this campaign?"
        subtitle={deleteTarget?.name}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="danger" icon={<Trash2 size={13} />} loading={deleting} onClick={remove}>Delete campaign</Button>
          </>
        }
      >
        <p className="text-[12.5px] leading-relaxed text-[#a7aebc]">
          The campaign stops sweeping immediately. Leads it already collected stay in your pipeline — nothing is lost.
        </p>
      </Modal>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="card flex items-center gap-3 px-3.5 py-3">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-raised text-[#8b93a4]">{icon}</span>
      <div className="min-w-0">
        <p className="label">{label}</p>
        <p className="mono mt-0.5 truncate text-[15px] font-semibold text-white">{value}</p>
      </div>
    </div>
  );
}
