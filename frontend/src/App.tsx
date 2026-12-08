import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu, Settings } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { LeadDrawer } from './components/LeadDrawer';
import { SettingsModal } from './components/SettingsModal';
import { Dashboard } from './pages/Dashboard';
import { Leads } from './pages/Leads';
import { Campaigns } from './pages/Campaigns';
import { Activity as ActivityPage } from './pages/Activity';
import { api } from './lib/api';
import type { DashboardStats, PublicSettings, SystemInfo } from './types';
import { useToast } from './components/Toast';

export type Route = 'dashboard' | 'leads' | 'campaigns' | 'activity';

const routeLabels: Record<Route, string> = {
  dashboard: 'Dashboard',
  leads: 'Leads',
  campaigns: 'Campaigns',
  activity: 'Activity',
};

function readRoute(): Route {
  const hash = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  if (hash === 'leads' || hash === 'campaigns' || hash === 'activity') return hash;
  return 'dashboard';
}

export default function App() {
  const toast = useToast();
  const [route, setRoute] = useState<Route>(readRoute);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [system, setSystem] = useState<SystemInfo | null>(null);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [autopilotSaving, setAutopilotSaving] = useState(false);
  const [openLeadId, setOpenLeadId] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);

  const refreshOverview = useCallback(async () => {
    try {
      const [nextStats, nextSystem, nextSettings] = await Promise.all([api.stats(), api.system(), api.settings()]);
      setStats(nextStats);
      setSystem(nextSystem);
      setSettings(nextSettings);
    } catch (error) {
      // The shell keeps working; pages surface their own errors.
    }
  }, []);

  useEffect(() => {
    refreshOverview();
    const timer = window.setInterval(refreshOverview, 15_000);
    return () => window.clearInterval(timer);
  }, [refreshOverview]);

  useEffect(() => {
    const onHashChange = () => setRoute(readRoute());
    window.addEventListener('hashchange', onHashChange);
    if (!window.location.hash) window.location.hash = '/dashboard';
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    // Navigating away should never leave a drawer or dialog floating over the new page.
    setOpenLeadId(null);
    setSettingsOpen(false);
  }, [route]);

  const navigate = useCallback((next: Route) => {
    window.location.hash = '/' + next;
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleChanged = useCallback(() => {
    setDataVersion((value) => value + 1);
    refreshOverview();
  }, [refreshOverview]);

  const toggleAutopilot = useCallback(
    async (next: boolean) => {
      setAutopilotSaving(true);
      try {
        const updated = await api.saveSettings({ autoPilotEnabled: next });
        setSettings(updated);
        toast.success(next ? 'Autopilot resumed' : 'Autopilot paused', next ? 'Campaigns will run on their own schedule.' : 'Nothing runs until you start a sweep.');
        refreshOverview();
      } catch (error) {
        toast.error('Could not update autopilot', error instanceof Error ? error.message : 'Unknown error');
      } finally {
        setAutopilotSaving(false);
      }
    },
    [refreshOverview, toast]
  );

  const page = useMemo(() => {
    switch (route) {
      case 'leads':
        return (
          <Leads
            key={'leads-' + dataVersion}
            onOpenLead={setOpenLeadId}
            onChanged={handleChanged}
            onGoCampaigns={() => navigate('campaigns')}
          />
        );
      case 'campaigns':
        return <Campaigns onChanged={handleChanged} />;
      case 'activity':
        return <ActivityPage />;
      default:
        return (
          <Dashboard
            stats={stats}
            system={system}
            settings={settings}
            onOpenLead={setOpenLeadId}
            onNavigate={navigate}
            onChanged={handleChanged}
          />
        );
    }
  }, [route, dataVersion, stats, system, settings, handleChanged, navigate]);

  return (
    <div className="min-h-screen">
      <Sidebar
        route={route}
        onNavigate={navigate}
        stats={stats}
        system={system}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onOpenSettings={() => setSettingsOpen(true)}
        autopilot={settings?.autoPilotEnabled ?? false}
        autopilotSaving={autopilotSaving}
        onToggleAutopilot={toggleAutopilot}
      />

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-ink/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-line p-1.5 text-fog hover:text-white lg:hidden"
              aria-label="Open navigation"
            >
              <Menu size={17} />
            </button>
            <span className="hidden text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#5f6775] sm:block">
              Workspace
            </span>
            <span className="hidden text-[#333b47] sm:block">/</span>
            <span className="text-[12.5px] font-medium text-[#c7ccd6]">{routeLabels[route]}</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-line bg-[#0c0f14] px-2.5 py-1 text-[10.5px] text-fog sm:inline-flex">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#6fe3a1] opacity-60" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#6fe3a1]" />
              </span>
              Engine live
            </span>
            <button
              onClick={() => setSettingsOpen(true)}
              className="rounded-lg border border-line bg-[#0c0f14] p-1.5 text-fog transition-colors hover:border-[#333c4b] hover:text-white"
              aria-label="Open settings"
            >
              <Settings size={15} />
            </button>
            <span className="ml-0.5 flex h-7 w-7 items-center justify-center rounded-full border border-[#2c3441] bg-[#171c25] text-[10px] font-bold text-[#cdd2db]">
              {(settings?.senderName || 'A').slice(0, 1).toUpperCase()}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1480px] px-4 pb-20 pt-2 sm:px-6 lg:px-8">{page}</main>
      </div>

      <LeadDrawer
        leadId={openLeadId}
        onClose={() => setOpenLeadId(null)}
        onChanged={handleChanged}
      />
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSaved={(next) => {
          setSettings(next);
          refreshOverview();
        }}
      />
    </div>
  );
}
