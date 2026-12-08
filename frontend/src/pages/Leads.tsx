import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  Mail,
  MessageCircle,
  Play,
  Search,
  ShieldOff,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Campaign, Lead, MetaInfo } from '../types';
import { Badge, Button, EmptyState, LeadStatusBadge, Modal, ScoreRing, TableSkeleton, WebsiteBadge, selectClass } from '../components/ui';
import { useToast } from '../components/Toast';
import { csvEscape, formatPhone, timeAgo } from '../lib/format';

interface LeadsProps {
  onOpenLead: (id: string) => void;
  onChanged: () => void;
  onGoCampaigns: () => void;
}

interface Filters {
  q: string;
  city: string;
  category: string;
  status: string;
  channel: string;
  has: string;
  minScore: number;
  sort: string;
  page: number;
  pageSize: number;
}

const defaults: Filters = {
  q: '',
  city: 'ALL',
  category: 'ALL',
  status: 'ALL',
  channel: 'ALL',
  has: 'ALL',
  minScore: 0,
  sort: 'newest',
  page: 1,
  pageSize: 25,
};

export function Leads({ onOpenLead, onChanged, onGoCampaigns }: LeadsProps) {
  const toast = useToast();
  const [filters, setFilters] = useState<Filters>(defaults);
  const [search, setSearch] = useState('');
  const [meta, setMeta] = useState<MetaInfo | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<null | 'delete' | 'optout'>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const requestId = useRef(0);

  useEffect(() => {
    Promise.all([api.meta(), api.campaigns()])
      .then(([metaData, campaignData]) => {
        setMeta(metaData);
        setCampaigns(campaignData);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((current) => (current.q === search ? current : { ...current, q: search, page: 1 }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const response = await api.leads(filters);
      if (id !== requestId.current) return;
      setLeads(response.data);
      setTotal(response.total);
      setTotalPages(response.totalPages);
      setSelected(new Set());
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err instanceof Error ? err.message : 'Could not load leads');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [filters, reloadToken]);

  useEffect(() => {
    load();
  }, [load]);

  const update = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, ...patch, page: patch.page ?? 1 }));
  const clearFilters = () => {
    setFilters(defaults);
    setSearch('');
  };

  const activeFilters = useMemo(
    () =>
      filters.q ||
      filters.city !== 'ALL' ||
      filters.category !== 'ALL' ||
      filters.status !== 'ALL' ||
      filters.channel !== 'ALL' ||
      filters.has !== 'ALL' ||
      filters.minScore > 0,
    [filters]
  );

  const pageIds = leads.map((lead) => lead.id);
  const allSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));

  const toggleAll = () => {
    setSelected((current) => {
      const next = new Set(current);
      if (allSelected) pageIds.forEach((id) => next.delete(id));
      else pageIds.forEach((id) => next.add(id));
      return next;
    });
  };

  const toggleOne = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runBulk = async () => {
    if (!bulk) return;
    setBulkBusy(true);
    try {
      const result = await api.bulk(Array.from(selected), bulk);
      toast.success(bulk === 'delete' ? 'Leads deleted' : 'Leads opted out', result.affected + ' record' + (result.affected === 1 ? '' : 's') + ' updated.');
      setBulk(null);
      setSelected(new Set());
      setReloadToken((value) => value + 1);
      onChanged();
    } catch (err) {
      toast.error('Bulk action failed', err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBulkBusy(false);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const all: Lead[] = [];
      let page = 1;
      let pages = 1;
      do {
        const response = await api.leads({ ...filters, page, pageSize: 100 });
        all.push(...response.data);
        pages = response.totalPages;
        page += 1;
      } while (page <= pages && page <= 20);

      const header = ['Name', 'Category', 'City', 'Address', 'Phone', 'Email', 'Email verified', 'Website', 'Website status', 'Score', 'Status', 'Outreach', 'Created', 'Source', 'Notes'];
      const rows = all.map((lead) => [
        lead.name,
        lead.category,
        lead.city,
        lead.address,
        lead.phoneE164 || lead.phone || '',
        lead.email || '',
        lead.emailVerified ? 'yes' : 'no',
        lead.websiteUrl || '',
        lead.websiteStatus,
        lead.score,
        lead.status,
        lead.outreach.status,
        lead.createdAt,
        lead.sourceUrl || '',
        lead.notes || '',
      ]);
      const csv = '\ufeff' + [header, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'locallead-export-' + new Date().toISOString().slice(0, 10) + '.csv';
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success('Exported ' + all.length + ' leads', 'CSV downloaded with every filtered column.');
    } catch (err) {
      toast.error('Export failed', err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="animate-fade-in">
      <section className="flex flex-col gap-4 pb-5 pt-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="label">Pipeline</span>
            {activeFilters && <Badge tone="info">Filtered</Badge>}
          </div>
          <h1 className="mt-2 text-[26px] font-bold text-white">Leads</h1>
          <p className="mt-1 max-w-xl text-[13px] text-fog">
            {total > 0 ? total + ' real businesses found on OpenStreetMap — audited, scored and ranked by opportunity.' : 'Every business here comes from open map data, never a made-up listing.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" icon={<Download size={14} />} loading={exporting} onClick={exportCsv} disabled={total === 0}>
            Export CSV
          </Button>
          <Button variant="primary" icon={<Play size={13} fill="currentColor" />} onClick={onGoCampaigns}>
            Run campaigns
          </Button>
        </div>
      </section>

      {/* filter bar */}
      <div className="card mb-3 p-3">
        <div className="space-y-2">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#5f6775]" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, phone or city…"
              className="h-[38px] w-full rounded-[10px] border border-line bg-[#0a0c11] pl-9 pr-8 text-[13px] text-[#e9ecf1] placeholder-[#5d6472] focus:border-[#47513f] focus:outline-none focus:ring-2 focus:ring-accent/20"
              aria-label="Search leads"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#5f6775] hover:text-white" aria-label="Clear search">
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select value={filters.city} onChange={(event) => update({ city: event.target.value })} className={selectClass} aria-label="Filter by city">
              <option value="ALL">All cities</option>
              {(meta?.cities || []).map((city) => <option key={city} value={city}>{city}</option>)}
            </select>
            <select value={filters.category} onChange={(event) => update({ category: event.target.value })} className={selectClass} aria-label="Filter by category">
              <option value="ALL">All categories</option>
              {(meta?.categories || []).map((category) => <option key={category.label} value={category.label}>{category.label}</option>)}
            </select>
            <select value={filters.status} onChange={(event) => update({ status: event.target.value })} className={selectClass} aria-label="Filter by status">
              <option value="ALL">Any status</option>
              <option value="PITCH_READY">Pitch ready</option>
              <option value="CONTACTED">Contacted</option>
              <option value="SCORED">Scored</option>
              <option value="DISCOVERED">Discovered</option>
              <option value="OPTED_OUT">Opted out</option>
            </select>
            <select value={filters.channel} onChange={(event) => update({ channel: event.target.value })} className={selectClass} aria-label="Filter by channel">
              <option value="ALL">Any channel</option>
              <option value="WHATSAPP">Has phone</option>
              <option value="EMAIL">Has email</option>
            </select>
            <select value={filters.has} onChange={(event) => update({ has: event.target.value })} className={selectClass} aria-label="Filter by contact">
              <option value="ALL">All contacts</option>
              <option value="verifiedEmail">Verified email</option>
              <option value="phone">Phone</option>
              <option value="email">Email</option>
            </select>
            <select value={filters.minScore} onChange={(event) => update({ minScore: Number(event.target.value) })} className={selectClass} aria-label="Minimum score">
              <option value={0}>Any score</option>
              <option value={40}>40+</option>
              <option value={55}>55+</option>
              <option value={70}>70+</option>
              <option value={85}>85+</option>
            </select>
            <div className="flex items-center gap-1.5">
              <ArrowUpDown size={13} className="text-[#5f6775]" />
              <select value={filters.sort} onChange={(event) => update({ sort: event.target.value })} className={selectClass} aria-label="Sort leads">
                <option value="newest">Newest</option>
                <option value="score">Best score</option>
                <option value="name">Name A–Z</option>
                <option value="oldest">Oldest</option>
              </select>
            </div>
            {activeFilters && (
              <button onClick={clearFilters} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] text-[#9aa2b0] hover:text-white">
                <Filter size={12} /> Clear
              </button>
            )}
          </div>
        </div>

        {campaigns.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#5f6775]">Quick</span>
            {campaigns.slice(0, 4).map((campaign) => (
              <button
                key={campaign.id}
                onClick={() => update({ city: campaign.city, category: campaign.category })}
                className="rounded-full border border-line bg-[#0f1218] px-2.5 py-1 text-[10.5px] text-[#9aa2b0] transition-colors hover:border-accent/30 hover:text-accent"
              >
                {campaign.city} · {campaign.category}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* bulk bar */}
      {selected.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#33451a] bg-[#141a11] px-3 py-2 animate-fade-up">
          <span className="text-[12px] font-semibold text-accent">{selected.size} selected</span>
          <span className="h-3 w-px bg-[#33451a]" />
          <Button size="sm" variant="ghost" icon={<MessageCircle size={12} />} onClick={() => setBulk('optout')}>Opt out</Button>
          <Button size="sm" variant="ghost" icon={<Trash2 size={12} />} onClick={() => setBulk('delete')}>Delete</Button>
          <button onClick={() => setSelected(new Set())} className="ml-auto text-[11px] text-[#7c8494] hover:text-white">Clear selection</button>
        </div>
      )}

      {/* table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line bg-[#0a0c11] text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#6c7482]">
                <th className="w-10 px-3 py-2.5">
                  <button onClick={toggleAll} aria-label="Select all leads on page" className="text-[#7c8494] hover:text-white">
                    {allSelected ? <CheckSquare size={14} className="text-accent" /> : <Square size={14} />}
                  </button>
                </th>
                <th className="px-2 py-2.5">Business</th>
                <th className="px-2 py-2.5">Contact</th>
                <th className="px-2 py-2.5">Website</th>
                <th className="px-2 py-2.5 text-center">Score</th>
                <th className="px-2 py-2.5">Status</th>
                <th className="px-2 py-2.5">Updated</th>
                <th className="w-8 px-2 py-2.5" />
              </tr>
            </thead>
            {loading ? (
              <tbody><tr><td colSpan={8}><TableSkeleton rows={7} /></td></tr></tbody>
            ) : leads.length === 0 ? (
              <tbody>
                <tr>
                  <td colSpan={8}>
                    {error ? (
                      <EmptyState
                        icon={<AlertTriangle size={19} />}
                        title="Could not load leads"
                        description={error}
                        action={<Button size="sm" onClick={() => setReloadToken((value) => value + 1)}>Try again</Button>}
                      />
                    ) : (
                      <EmptyState
                        icon={<Users size={19} />}
                        title={activeFilters ? 'No leads match those filters' : 'Your pipeline is empty'}
                        description={
                          activeFilters
                            ? 'Try a wider score range, another city, or clear the filters.'
                            : 'Run a campaign and the engine will fill this table with contactable local businesses.'
                        }
                        action={
                          activeFilters ? (
                            <Button size="sm" variant="secondary" onClick={clearFilters}>Clear filters</Button>
                          ) : (
                            <Button size="sm" variant="primary" icon={<Play size={12} fill="currentColor" />} onClick={onGoCampaigns}>Set up a campaign</Button>
                          )
                        }
                      />
                    )}
                  </td>
                </tr>
              </tbody>
            ) : (
              <tbody className="divide-y divide-line">
                {leads.map((lead) => (
                  <tr
                    key={lead.id}
                    onClick={() => onOpenLead(lead.id)}
                    className="group cursor-pointer transition-colors hover:bg-[#10131a]"
                  >
                    <td className="px-3 py-3" onClick={(event) => event.stopPropagation()}>
                      <button onClick={() => toggleOne(lead.id)} aria-label={'Select ' + lead.name} className="text-[#7c8494] hover:text-white">
                        {selected.has(lead.id) ? <CheckSquare size={14} className="text-accent" /> : <Square size={14} />}
                      </button>
                    </td>
                    <td className="px-2 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#2a313d] bg-gradient-to-br from-[#1b2029] to-[#11141b] text-[10px] font-bold text-[#a7aebc]">
                          {lead.name.slice(0, 2).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="max-w-[240px] truncate text-[12.5px] font-semibold text-[#e9ecf1] group-hover:text-white">{lead.name}</p>
                          <p className="mt-0.5 max-w-[240px] truncate text-[10.5px] text-[#6c7482]">{lead.category} · {lead.city}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-3">
                      <div className="space-y-0.5">
                        {lead.phoneE164 ? (
                          <p className="mono flex items-center gap-1 text-[10.5px] text-[#a7aebc]"><MessageCircle size={10} className="text-[#6fe3a1]" />{formatPhone(lead.phoneE164)}</p>
                        ) : null}
                        {lead.email ? (
                          <p className="flex items-center gap-1 text-[10.5px] text-[#a7aebc]">
                            <Mail size={10} className={lead.emailVerified ? 'text-info' : 'text-[#5f6775]'} />
                            <span className="max-w-[160px] truncate">{lead.email}</span>
                            {lead.emailVerified && <span className="text-[9px] text-[#6fe3a1]">✓</span>}
                          </p>
                        ) : null}
                        {!lead.phoneE164 && !lead.email && <span className="text-[10.5px] text-[#5f6775]">No contact yet</span>}
                      </div>
                    </td>
                    <td className="px-2 py-3">
                      <div className="space-y-1">
                        <WebsiteBadge status={lead.websiteStatus} />
                        {lead.websiteUrl && (
                          <p className="max-w-[130px] truncate text-[9.5px] text-[#5f6775]">{lead.websiteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}</p>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-3 text-center"><ScoreRing score={lead.score} size={34} /></td>
                    <td className="px-2 py-3"><LeadStatusBadge status={lead.status} /></td>
                    <td className="whitespace-nowrap px-2 py-3 text-[10.5px] text-[#7c8494]">{timeAgo(lead.updatedAt)}</td>
                    <td className="px-2 py-3 text-[#4d5563]"><ChevronRight size={14} className="transition-transform group-hover:translate-x-0.5 group-hover:text-accent" /></td>
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </div>

        {total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
            <p className="text-[11px] text-[#6c7482]">
              Showing <span className="mono text-[#a7aebc]">{(filters.page - 1) * filters.pageSize + 1}–{Math.min(filters.page * filters.pageSize, total)}</span> of <span className="mono text-[#a7aebc]">{total}</span>
            </p>
            <div className="flex items-center gap-2">
              <select
                value={filters.pageSize}
                onChange={(event) => update({ pageSize: Number(event.target.value), page: 1 })}
                className={selectClass + ' h-7 text-[11px]'}
                aria-label="Rows per page"
              >
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
              </select>
              <Button size="sm" variant="secondary" disabled={filters.page <= 1} onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))} icon={<ChevronLeft size={13} />}>
                Prev
              </Button>
              <span className="mono px-1 text-[11px] text-[#7c8494]">{filters.page} / {totalPages}</span>
              <Button size="sm" variant="secondary" disabled={filters.page >= totalPages} onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}>
                Next <ChevronRight size={13} />
              </Button>
            </div>
          </div>
        )}
      </div>

      <Modal
        open={bulk !== null}
        onClose={() => setBulk(null)}
        title={bulk === 'delete' ? 'Delete ' + selected.size + ' leads?' : 'Opt out ' + selected.size + ' leads?'}
        subtitle={bulk === 'delete' ? 'This cannot be undone.' : 'They will be permanently suppressed from all outreach.'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setBulk(null)}>Cancel</Button>
            <Button variant={bulk === 'delete' ? 'danger' : 'primary'} loading={bulkBusy} onClick={runBulk} icon={bulk === 'delete' ? <Trash2 size={13} /> : <ShieldOff size={13} />}>
              {bulk === 'delete' ? 'Delete permanently' : 'Opt out'}
            </Button>
          </>
        }
      >
        <p className="text-[12.5px] leading-relaxed text-[#a7aebc]">
          {bulk === 'delete'
            ? 'The selected records, audits and pitches will be removed. Future campaigns may discover them again.'
            : 'Their emails and phone numbers are added to the suppression list. No campaign will ever contact them again.'}
        </p>
      </Modal>
    </div>
  );
}
