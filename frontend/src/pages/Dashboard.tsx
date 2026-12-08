import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Compass,
  Mail,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import type { ActivityLog, Campaign, DashboardStats, Lead, PublicSettings, SystemInfo } from '../types';
import type { Route } from '../App';
import { Badge, Button, EmptyState, LevelDot, ScoreRing, Skeleton, Toggle } from '../components/ui';
import { useToast } from '../components/Toast';
import { inFuture, minutesLabel, timeAgo } from '../lib/format';

interface DashboardProps {
  stats: DashboardStats | null;
  system: SystemInfo | null;
  settings: PublicSettings | null;
  onOpenLead: (id: string) => void;
  onNavigate: (route: Route) => void;
  onChanged: () => void;
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Working late';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function Dashboard({ stats, system, settings, onOpenLead, onNavigate, onChanged }: DashboardProps) {
  const toast = useToast();
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [logs, setLogs] = useState<ActivityLog[] | null>(null);
  const [topLeads, setTopLeads] = useState<Lead[] | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadSideData = useCallback(async () => {
    try {
      const [nextCampaigns, nextLogs, nextLeads] = await Promise.all([
        api.campaigns(),
        api.logs({ limit: 8 }),
        api.leads({ sort: 'score', pageSize: 6 }),
      ]);
      setCampaigns(nextCampaigns);
      setLogs(nextLogs);
      setTopLeads(nextLeads.data);
    } catch {
      setCampaigns((current) => current ?? []);
      setLogs((current) => current ?? []);
      setTopLeads((current) => current ?? []);
    }
  }, []);

  useEffect(() => {
    loadSideData();
  }, [loadSideData, stats?.totalDiscovered, stats?.contactedCount]);

  useEffect(() => {
    const timer = window.setInterval(loadSideData, 20_000);
    return () => window.clearInterval(timer);
  }, [loadSideData]);

  const runAll = async () => {
    setRunningAll(true);
    try {
      const result = await api.runAll();
      if (result.count > 0) {
        toast.success('Sweep complete', 'Found ' + result.count + ' new business' + (result.count === 1 ? '' : 'es') + ' across your active campaigns.');
      } else {
        toast.info('No new businesses', 'Every contactable business in these areas is already in your database. Try a wider radius or a new category.');
      }
      await loadSideData();
      onChanged();
    } catch (error) {
      toast.error('Sweep failed', error instanceof Error ? error.message : 'Unexpected error');
    } finally {
      setRunningAll(false);
    }
  };

  const runCampaign = async (campaign: Campaign) => {
    setRunningId(campaign.id);
    try {
      const result = await api.runCampaign(campaign.id);
      if (result.count > 0) {
        toast.success(campaign.name, 'Added ' + result.count + ' new lead' + (result.count === 1 ? '' : 's') + '.');
      } else {
        toast.info(campaign.name, result.note || 'No new businesses this round — the area is already covered.');
      }
      await loadSideData();
      onChanged();
    } catch (error) {
      toast.error('Campaign failed', error instanceof Error ? error.message : 'Unexpected error');
    } finally {
      setRunningId(null);
    }
  };

  const toggleCampaign = async (campaign: Campaign, next: boolean) => {
    setTogglingId(campaign.id);
    try {
      const updated = await api.updateCampaign(campaign.id, { isActive: next });
      setCampaigns((current) => (current ? current.map((item) => (item.id === updated.id ? updated : item)) : current));
      toast.info(next ? 'Campaign resumed' : 'Campaign paused', campaign.name);
    } catch (error) {
      toast.error('Could not update campaign', error instanceof Error ? error.message : 'Unexpected error');
    } finally {
      setTogglingId(null);
    }
  };

  const firstName = (settings?.senderName || 'there').trim().split(/\s+/)[0];
  const nextRun = useMemo(() => system?.pipeline.nextRuns?.[0], [system]);
  const emailProgress = settings ? Math.min(100, (stats?.sentTodayCount ?? 0) / Math.max(1, settings.maxEmailsPerDay) * 100) : 0;
  const isEmpty = stats !== null && stats.totalDiscovered === 0;

  return (
    <div className="animate-fade-in">
      {/* ------------------------------------------------------------- hero */}
      <section className="flex flex-col gap-5 pb-7 pt-8 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="label">Command centre</span>
            <span className="h-1 w-1 rounded-full bg-[#3a424f]" />
            <span className="text-[10.5px] text-[#6c7482]">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          </div>
          <h1 className="mt-2.5 text-[26px] font-bold leading-tight text-white sm:text-[32px]">
            {greeting()}, {firstName}.
          </h1>
          <p className="mt-1.5 max-w-xl text-[13.5px] leading-relaxed text-fog">
            {isEmpty
              ? 'Your autonomous lead engine is ready. Point it at a city and it will find, audit and pitch local businesses — entirely on free open data.'
              : 'Your engine is finding local businesses, auditing their web presence and writing a pitch for every real opportunity.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" icon={<RefreshCw size={14} />} onClick={() => { loadSideData(); onChanged(); }}>
            Refresh
          </Button>
          <Button
            variant="primary"
            icon={<Play size={14} fill="currentColor" />}
            loading={runningAll}
            onClick={runAll}
          >
            {runningAll ? 'Sweeping…' : 'Run all campaigns'}
          </Button>
        </div>
      </section>

      {/* -------------------------------------------------------------- kpis */}
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard
          icon={<Users size={15} />}
          label="In the pipeline"
          value={stats ? stats.totalDiscovered : null}
          caption={stats ? stats.highScoreCount + ' above your contact threshold' : ''}
          accent={false}
        />
        <KpiCard
          icon={<Target size={15} />}
          label="Ready to pitch"
          value={stats ? stats.pitchesReady : null}
          caption={stats ? stats.withPhone + ' with phone · ' + stats.withEmail + ' verified email' : ''}
          accent
        />
        <KpiCard
          icon={<MessageCircle size={15} />}
          label="Contacted"
          value={stats ? stats.contactedCount : null}
          caption={settings ? stats?.sentTodayCount + ' today of ' + settings.maxEmailsPerDay + ' daily cap' : ''}
        />
        <div className="card relative overflow-hidden p-4">
          <div className="flex items-start justify-between">
            <span className="label">Avg. opportunity</span>
            <span className="text-[#5f6775]"><TrendingUp size={15} /></span>
          </div>
          <div className="mt-3 flex items-end justify-between">
            <span className="mono text-[30px] font-semibold leading-none text-white">
              {stats ? stats.averageScore : <Skeleton className="h-8 w-12" />}
            </span>
            <span className="text-[11px] text-[#6c7482]">/ 100</span>
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[#1a1f28]">
            <div
              className="h-full rounded-full bg-accent transition-all duration-700"
              style={{ width: (stats?.averageScore ?? 0) + '%' }}
            />
          </div>
          <p className="mt-2.5 text-[11px] text-[#6c7482]">
            Threshold {settings?.minScoreThreshold ?? 55} · {stats?.auditedCount ?? 0} audited
          </p>
        </div>
      </section>

      {/* --------------------------------------------------------- onboarding */}
      {isEmpty && (
        <section className="mt-6 overflow-hidden rounded-2xl border border-[#2c3a1c] bg-gradient-to-br from-[#12180c] via-[#0d100c] to-[#0b0d10]">
          <div className="grid gap-6 p-6 lg:grid-cols-[1.3fr_1fr] lg:p-7">
            <div>
              <Badge tone="accent" dot>First run</Badge>
              <h2 className="mt-3 text-[19px] font-semibold text-white">Three steps to your first paying client.</h2>
              <p className="mt-1.5 max-w-lg text-[13px] leading-relaxed text-[#9aa2b0]">
                No API keys, no subscriptions. The engine reads OpenStreetMap, audits each website live, scores the gap and writes a
                personalised pitch in your voice.
              </p>
              <div className="mt-5 space-y-3">
                {[
                  { step: '01', title: 'Confirm your outreach identity', body: 'Name, portfolio and Gmail app password in Settings.', done: Boolean(settings?.smtpConfigured) },
                  { step: '02', title: 'Run a campaign', body: 'Pick a city and category — the engine scans a 12 km radius.', done: (stats?.totalDiscovered ?? 0) > 0 },
                  { step: '03', title: 'Review and send', body: 'Open a lead, check the pitch, send via WhatsApp or email.', done: (stats?.contactedCount ?? 0) > 0 },
                ].map((item) => (
                  <button
                    key={item.step}
                    onClick={() => (item.step === '01' ? onNavigate('campaigns') : onNavigate('leads'))}
                    className="flex w-full items-start gap-3 rounded-xl border border-[#222a1a] bg-[#0d100c]/70 p-3 text-left transition-colors hover:border-[#3a4a24]"
                  >
                    <span className={'mono mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] ' + (item.done ? 'bg-accent/15 text-accent' : 'bg-[#1a2013] text-[#7f8a6c]')}>
                      {item.done ? <CheckCircle2 size={13} /> : item.step}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[12.5px] font-semibold text-[#e6e9ef]">{item.title}</span>
                      <span className="mt-0.5 block text-[11.5px] leading-relaxed text-[#7c8494]">{item.body}</span>
                    </span>
                    <ArrowUpRight size={14} className="ml-auto mt-1 shrink-0 text-[#5f6775]" />
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col justify-center rounded-xl border border-[#222a1a] bg-[#0a0d09]/60 p-5">
              <div className="flex items-center gap-2 text-accent">
                <Sparkles size={15} />
                <span className="text-[11px] font-bold uppercase tracking-[0.16em]">What runs automatically</span>
              </div>
              <ul className="mt-4 space-y-3 text-[12.5px] leading-relaxed text-[#9aa2b0]">
                <li className="flex gap-2.5"><Compass size={14} className="mt-0.5 shrink-0 text-[#7f8a6c]" />Discovers real businesses from OpenStreetMap — no fabricated listings.</li>
                <li className="flex gap-2.5"><Zap size={14} className="mt-0.5 shrink-0 text-[#7f8a6c]" />Audits websites live for mobile, speed and booking gaps.</li>
                <li className="flex gap-2.5"><Target size={14} className="mt-0.5 shrink-0 text-[#7f8a6c]" />Scores each lead out of 100 and only pitches the strong ones.</li>
                <li className="flex gap-2.5"><Mail size={14} className="mt-0.5 shrink-0 text-[#7f8a6c]" />Writes a tailored WhatsApp and email pitch, ready to send.</li>
              </ul>
              <div className="mt-5 flex items-center gap-2 border-t border-[#222a1a] pt-4 text-[11px] text-[#6c7482]">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                {nextRun ? 'Next sweep ' + inFuture(nextRun.nextRunAt) : 'Autopilot on standby'}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ---------------------------------------------------------- campaigns */}
      <section className="mt-8">
        <div className="mb-3 flex items-end justify-between">
          <div>
            <h2 className="text-[16px] font-semibold text-white">Campaigns</h2>
            <p className="mt-0.5 text-[12px] text-fog">Each campaign scans its own city, category and schedule.</p>
          </div>
          <button
            onClick={() => onNavigate('campaigns')}
            className="flex items-center gap-1 text-[12px] font-medium text-[#9aa2b0] transition-colors hover:text-accent"
          >
            Manage <ArrowRight size={13} />
          </button>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {campaigns === null
            ? Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="h-[148px] rounded-2xl" />)
            : campaigns.slice(0, 3).map((campaign) => (
                <div key={campaign.id} className="card card-hover flex flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={
                            'h-1.5 w-1.5 shrink-0 rounded-full ' +
                            (campaign.isActive ? 'bg-[#6fe3a1] shadow-[0_0_8px_rgba(111,227,161,0.7)]' : 'bg-[#4a5261]')
                          }
                        />
                        <h3 className="truncate text-[13.5px] font-semibold text-[#eef0f4]">{campaign.name}</h3>
                      </div>
                      <p className="mt-1 truncate text-[11.5px] text-fog">
                        {campaign.city} · {campaign.category}
                      </p>
                    </div>
                    <Toggle
                      size="sm"
                      checked={campaign.isActive}
                      disabled={togglingId === campaign.id}
                      onChange={(next) => toggleCampaign(campaign, next)}
                      label={'Toggle ' + campaign.name}
                    />
                  </div>
                  <div className="mt-3 flex items-center gap-3 text-[10.5px] text-[#7c8494]">
                    <span className="mono">{campaign.leadCount ?? 0} leads</span>
                    <span className="h-1 w-1 rounded-full bg-[#3a424f]" />
                    <span className="flex items-center gap-1"><Clock3 size={10} /> every {minutesLabel(campaign.intervalMinutes)}</span>
                  </div>
                  <div className="mt-auto flex items-center justify-between border-t border-line pt-3">
                    <span className="text-[10.5px] text-[#6c7482]">
                      {campaign.lastRunAt ? 'Ran ' + timeAgo(campaign.lastRunAt) : 'Not run yet'}
                      {campaign.lastResult ? ' · +' + campaign.lastResult.discovered : ''}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Play size={11} fill="currentColor" />}
                      loading={runningId === campaign.id}
                      onClick={() => runCampaign(campaign)}
                    >
                      Run
                    </Button>
                  </div>
                </div>
              ))}
          <button
            onClick={() => onNavigate('campaigns')}
            className="group flex min-h-[148px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#2a313d] text-[#6c7482] transition-colors hover:border-accent/40 hover:text-accent"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#2a313d] transition-colors group-hover:border-accent/40">
              <Plus size={15} />
            </span>
            <span className="text-[12px] font-medium">New campaign</span>
          </button>
        </div>
      </section>

      {/* --------------------------------------------------- opportunities + log */}
      <section className="mt-8 grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <h2 className="text-[14px] font-semibold text-white">Top opportunities</h2>
              <p className="mt-0.5 text-[11.5px] text-fog">Highest scoring businesses you can help today.</p>
            </div>
            <button
              onClick={() => onNavigate('leads')}
              className="flex items-center gap-1 text-[11.5px] font-medium text-[#9aa2b0] hover:text-accent"
            >
              All leads <ArrowRight size={12} />
            </button>
          </div>
          {topLeads === null ? (
            <div className="space-y-1 p-3">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-12 rounded-lg" />
              ))}
            </div>
          ) : topLeads.length === 0 ? (
            <EmptyState
              compact
              icon={<Target size={18} />}
              title="No opportunities yet"
              description="Run a campaign and the highest scoring businesses will surface here."
              action={<Button size="sm" variant="primary" onClick={runAll} loading={runningAll}>Run a sweep</Button>}
            />
          ) : (
            <div className="divide-y divide-line">
              {topLeads.map((lead) => (
                <button
                  key={lead.id}
                  onClick={() => onOpenLead(lead.id)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[#10131a]"
                >
                  <ScoreRing score={lead.score} size={38} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-[#e9ecf1]">{lead.name}</p>
                    <p className="mt-0.5 truncate text-[11px] text-[#7c8494]">
                      {lead.category} · {lead.city}
                    </p>
                  </div>
                  <div className="hidden items-center gap-1.5 sm:flex">
                    {lead.phoneE164 ? (
                      <span className="rounded-md border border-[#22331f] bg-[#101a12] p-1 text-[#7be8ab]" title="Phone available">
                        <MessageCircle size={12} />
                      </span>
                    ) : null}
                    {lead.email && lead.emailVerified ? (
                      <span className="rounded-md border border-[#1d2c3f] bg-[#0e1622] p-1 text-info" title="Verified email">
                        <Mail size={12} />
                      </span>
                    ) : null}
                    <span className="ml-1 text-[10.5px] text-[#5f6775]">{lead.detectedGaps.length} gap{lead.detectedGaps.length === 1 ? '' : 's'}</span>
                  </div>
                  <ArrowUpRight size={14} className="text-[#4d5563]" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="card flex flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <h2 className="text-[14px] font-semibold text-white">Live activity</h2>
              <p className="mt-0.5 text-[11.5px] text-fog">Discovery, audits, pitches and sends.</p>
            </div>
            <button onClick={() => onNavigate('activity')} className="text-[11.5px] font-medium text-[#9aa2b0] hover:text-accent">
              View all
            </button>
          </div>
          <div className="flex-1 divide-y divide-line">
            {logs === null
              ? Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className="px-4 py-3">
                    <Skeleton className="h-3 w-4/5" />
                  </div>
                ))
              : logs.length === 0
                ? <EmptyState compact icon={<Sparkles size={18} />} title="Quiet in here" description="Engine events will appear as soon as a campaign runs." />
                : logs.slice(0, 7).map((log) => (
                    <div key={log.id} className="px-4 py-2.5">
                      <div className="flex items-start gap-2">
                        <span className="mt-1.5"><LevelDot level={log.level} /></span>
                        <p className="line-clamp-2 flex-1 text-[11.5px] leading-relaxed text-[#a7aebc]">{log.message}</p>
                      </div>
                      <p className="mono mt-1 pl-3.5 text-[9.5px] uppercase tracking-wider text-[#4f5765]">
                        {log.agent} · {timeAgo(log.timestamp)}
                      </p>
                    </div>
                  ))}
          </div>
          {settings && (
            <div className="border-t border-line px-4 py-3">
              <div className="flex items-center justify-between text-[10.5px] text-[#7c8494]">
                <span>Daily email quota</span>
                <span className="mono">{stats?.sentTodayCount ?? 0} / {settings.maxEmailsPerDay}</span>
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-[#1a1f28]">
                <div className="h-full rounded-full bg-accent transition-all duration-500" style={{ width: emailProgress + '%' }} />
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
  caption,
  accent = false,
}: {
  icon: ReactNode;
  label: string;
  value: number | null;
  caption: string;
  accent?: boolean;
}) {
  return (
    <div className="card relative overflow-hidden p-4">
      {accent && <span className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/50 to-transparent" />}
      <div className="flex items-start justify-between">
        <span className="label">{label}</span>
        <span className={accent ? 'text-accent' : 'text-[#5f6775]'}>{icon}</span>
      </div>
      <div className="mt-3">
        {value === null ? (
          <Skeleton className="h-8 w-14" />
        ) : (
          <span className="mono text-[30px] font-semibold leading-none text-white">{value}</span>
        )}
      </div>
      <p className="mt-2.5 min-h-4 text-[11px] leading-relaxed text-[#6c7482]">{caption}</p>
    </div>
  );
}
