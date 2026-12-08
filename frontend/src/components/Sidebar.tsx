import { clsx } from 'clsx';
import {
  Activity,
  ChevronRight,
  Database,
  LayoutDashboard,
  Radar,
  Settings,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { DashboardStats, SystemInfo } from '../types';
import type { Route } from '../App';
import { Toggle } from './ui';

interface SidebarProps {
  route: Route;
  onNavigate: (route: Route) => void;
  stats: DashboardStats | null;
  system: SystemInfo | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenSettings: () => void;
  autopilot: boolean;
  autopilotSaving: boolean;
  onToggleAutopilot: (next: boolean) => void;
}

const navItems = [
  { key: 'dashboard' as Route, label: 'Dashboard', icon: LayoutDashboard },
  { key: 'leads' as Route, label: 'Leads', icon: Users },
  { key: 'campaigns' as Route, label: 'Campaigns', icon: Radar },
  { key: 'activity' as Route, label: 'Activity', icon: Activity },
];

export function Sidebar({
  route,
  onNavigate,
  stats,
  system,
  mobileOpen,
  onCloseMobile,
  onOpenSettings,
  autopilot,
  autopilotSaving,
  onToggleAutopilot,
}: SidebarProps) {
  const counts: Partial<Record<Route, number>> = {
    leads: stats?.totalDiscovered,
    campaigns: system?.counts.campaigns,
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col border-r border-line bg-[#090b0f] transition-transform duration-300 lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex h-16 items-center justify-between px-5">
          <button
            onClick={() => {
              onNavigate('dashboard');
              onCloseMobile();
            }}
            className="flex items-center gap-2.5 text-left"
          >
            <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-ink shadow-[0_6px_20px_-8px_rgba(201,244,90,0.8)]">
              <Radar size={19} strokeWidth={2.4} />
              <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border-2 border-[#090b0f] bg-ink" />
            </span>
            <span className="leading-tight">
              <span className="block text-[14.5px] font-bold tracking-[-0.01em] text-white">LocalLead</span>
              <span className="block text-[9.5px] font-bold uppercase tracking-[0.26em] text-accent">Autopilot</span>
            </span>
          </button>
          <button
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-fog hover:bg-raised hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="mt-3 flex-1 space-y-0.5 px-3" aria-label="Main">
          <p className="label px-2.5 pb-2 pt-1">Workspace</p>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = route === item.key;
            const count = counts[item.key];
            return (
              <button
                key={item.key}
                onClick={() => {
                  onNavigate(item.key);
                  onCloseMobile();
                }}
                aria-current={active ? 'page' : undefined}
                className={clsx(
                  'group flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] transition-colors',
                  active
                    ? 'bg-[#141a11] font-semibold text-accent'
                    : 'text-[#9aa2b0] hover:bg-raised hover:text-[#e6e9ef]'
                )}
              >
                <Icon size={16} strokeWidth={active ? 2.3 : 1.9} className={active ? 'text-accent' : 'text-[#6f7787]'} />
                <span className="flex-1 text-left">{item.label}</span>
                {count !== undefined && count > 0 && (
                  <span
                    className={clsx(
                      'mono rounded-md px-1.5 py-0.5 text-[10px]',
                      active ? 'bg-accent/15 text-accent' : 'bg-[#171b23] text-[#7d8595]'
                    )}
                  >
                    {count}
                  </span>
                )}
                {active && <ChevronRight size={13} className="text-accent/70" />}
              </button>
            );
          })}

          <p className="label px-2.5 pb-2 pt-5">Engine</p>
          <button
            onClick={onOpenSettings}
            className="flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] text-[#9aa2b0] transition-colors hover:bg-raised hover:text-[#e6e9ef]"
          >
            <Settings size={16} strokeWidth={1.9} className="text-[#6f7787]" />
            <span className="flex-1 text-left">Settings</span>
          </button>
        </nav>

        <div className="mx-3 mb-3 rounded-xl border border-line bg-[#0c0f14] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#dfe3ea]">
              <Sparkles size={13} className="text-accent" />
              Autopilot
            </span>
            <Toggle
              size="sm"
              checked={autopilot}
              disabled={autopilotSaving}
              onChange={onToggleAutopilot}
              label="Toggle autopilot"
            />
          </div>
          <p className="mt-1.5 text-[10.5px] leading-relaxed text-[#6c7482]">
            {autopilot ? 'Sweeping on schedule, 24/7.' : 'Paused. Campaigns only run manually.'}
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-line px-4 py-3 text-[10px] text-[#5f6775]">
          <span className="flex items-center gap-1.5">
            <Database size={11} />
            OpenStreetMap
          </span>
          <span className="mono">{system ? 'v' + system.version : '—'}</span>
        </div>
      </aside>
    </>
  );
}
