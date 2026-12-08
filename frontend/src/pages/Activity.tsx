import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity as ActivityIcon, AlertTriangle, Pause, Play, RefreshCw, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import type { ActivityLog } from '../types';
import { Badge, Button, EmptyState, LevelDot, Skeleton, selectClass } from '../components/ui';
import { useToast } from '../components/Toast';
import { timeAgo } from '../lib/format';

const agents = ['ALL', 'DISCOVERY', 'WEBSITE', 'RESEARCH', 'SCORING', 'PITCH', 'OUTREACH', 'SYSTEM'];
const levels = ['ALL', 'SUCCESS', 'INFO', 'WARN', 'ERROR'];

export function Activity() {
  const toast = useToast();
  const [logs, setLogs] = useState<ActivityLog[] | null>(null);
  const [level, setLevel] = useState('ALL');
  const [agent, setAgent] = useState('ALL');
  const [auto, setAuto] = useState(true);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const next = await api.logs({ limit: 200, level, agent });
      setLogs(next);
    } catch (error) {
      if (!quiet) toast.error('Could not load activity', error instanceof Error ? error.message : 'Unknown error');
      setLogs((current) => current ?? []);
    } finally {
      setLoading(false);
    }
  }, [level, agent, toast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!auto) return;
    const timer = window.setInterval(() => load(true), 8000);
    return () => window.clearInterval(timer);
  }, [auto, load]);

  const counts = useMemo(() => {
    const list = logs || [];
    return {
      errors: list.filter((log) => log.level === 'ERROR').length,
      warnings: list.filter((log) => log.level === 'WARN').length,
      success: list.filter((log) => log.level === 'SUCCESS').length,
    };
  }, [logs]);

  return (
    <div className="animate-fade-in">
      <section className="flex flex-col gap-4 pb-5 pt-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="label">Telemetry</span>
          <h1 className="mt-2 text-[26px] font-bold text-white">Activity</h1>
          <p className="mt-1 max-w-xl text-[13px] text-fog">
            A live trace of every discovery, audit, score, pitch and send. The newest event is at the top.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            icon={auto ? <Pause size={13} /> : <Play size={13} />}
            onClick={() => setAuto((value) => !value)}
          >
            {auto ? 'Pause live' : 'Go live'}
          </Button>
          <Button variant="primary" icon={<RefreshCw size={13} />} loading={loading} onClick={() => load()}>Refresh</Button>
        </div>
      </section>

      <div className="mb-3 grid grid-cols-3 gap-3">
        <Mini label="Events" value={logs?.length ?? 0} />
        <Mini label="Warnings" value={counts.warnings} tone="warn" />
        <Mini label="Errors" value={counts.errors} tone="danger" />
      </div>

      <div className="card mb-3 flex flex-wrap items-center gap-2 p-3">
        <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#5f6775]">
          <ActivityIcon size={12} /> Filter
        </span>
        <select value={level} onChange={(event) => setLevel(event.target.value)} className={selectClass} aria-label="Filter by level">
          {levels.map((item) => <option key={item} value={item}>{item === 'ALL' ? 'All levels' : item}</option>)}
        </select>
        <select value={agent} onChange={(event) => setAgent(event.target.value)} className={selectClass} aria-label="Filter by agent">
          {agents.map((item) => <option key={item} value={item}>{item === 'ALL' ? 'All agents' : item}</option>)}
        </select>
        <span className="ml-auto flex items-center gap-1.5 text-[10.5px] text-[#6c7482]">
          <span className={'h-1.5 w-1.5 rounded-full ' + (auto ? 'bg-[#6fe3a1] animate-pulse-soft' : 'bg-[#4a5261]')} />
          {auto ? 'Live · refreshes every 8s' : 'Paused'}
        </span>
      </div>

      <div className="card overflow-hidden">
        {logs === null ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 8 }).map((_, index) => <Skeleton key={index} className="h-9" />)}
          </div>
        ) : logs.length === 0 ? (
          <EmptyState
            icon={<Sparkles size={19} />}
            title="No events yet"
            description="Run a campaign or change a setting — the engine logs everything it does here."
          />
        ) : (
          <ul className="divide-y divide-line">
            {logs.map((log) => (
              <li key={log.id} className="group flex items-start gap-3 px-4 py-2.5 transition-colors hover:bg-[#10131a]">
                <span className="mt-1.5"><LevelDot level={log.level} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] leading-relaxed text-[#c7ccd6]">{log.message}</p>
                  <div className="mt-0.5 flex items-center gap-2 text-[9.5px] uppercase tracking-wider text-[#4f5765]">
                    <span className="font-semibold text-[#6c7482]">{log.agent}</span>
                    <span>·</span>
                    <span>{log.level}</span>
                    <span>·</span>
                    <span className="mono">{new Date(log.timestamp).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                  </div>
                </div>
                <span className="mono shrink-0 text-[10px] text-[#4f5765]">{timeAgo(log.timestamp)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {logs && logs.length >= 200 && (
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-[#5f6775]">
          <AlertTriangle size={12} /> Showing the latest 200 events. The full log is stored in backend/data/logs.json.
        </p>
      )}
    </div>
  );
}

function Mini({ label, value, tone = 'neutral' }: { label: string; value: number; tone?: 'neutral' | 'warn' | 'danger' }) {
  const color = tone === 'warn' ? 'text-warn' : tone === 'danger' ? 'text-danger' : 'text-white';
  return (
    <div className="card flex items-center justify-between px-4 py-3">
      <span className="label">{label}</span>
      <span className={'mono text-[18px] font-semibold ' + color}>{value}</span>
    </div>
  );
}
