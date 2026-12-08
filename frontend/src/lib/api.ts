import type {
  ActivityLog,
  Campaign,
  DashboardStats,
  Lead,
  MetaInfo,
  PublicSettings,
  SystemInfo,
  SystemSettings,
  WhatsAppLink,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch('/api' + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.success === false) {
    throw new ApiError(payload?.error || 'Request failed (' + response.status + ')', response.status);
  }
  return payload as T;
}

export interface LeadListResponse {
  data: Lead[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface LeadQuery {
  q?: string;
  city?: string;
  category?: string;
  status?: string;
  channel?: string;
  has?: string;
  minScore?: number;
  sort?: string;
  page?: number;
  pageSize?: number;
}

export const api = {
  stats: () => request<{ data: DashboardStats }>('/stats').then((r) => r.data),
  system: () => request<{ data: SystemInfo }>('/system').then((r) => r.data),
  meta: () => request<{ data: MetaInfo }>('/meta').then((r) => r.data),

  leads: (query: LeadQuery = {}) => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== '' && value !== 'ALL' && value !== 0) params.set(key, String(value));
    });
    return request<LeadListResponse>('/leads?' + params.toString());
  },
  lead: (id: string) => request<{ data: Lead }>('/leads/' + id).then((r) => r.data),
  patchLead: (id: string, patch: Partial<Lead> & { phone?: string; email?: string }) =>
    request<{ data: Lead }>('/leads/' + id, { method: 'PATCH', body: JSON.stringify(patch) }).then((r) => r.data),
  deleteLead: (id: string) => request<{ data: unknown }>('/leads/' + id, { method: 'DELETE' }),
  refreshLead: (id: string) =>
    request<{ data: Lead }>('/leads/' + id + '/refresh', { method: 'POST' }).then((r) => r.data),
  regeneratePitch: (id: string) =>
    request<{ data: Lead }>('/leads/' + id + '/pitch', { method: 'POST' }).then((r) => r.data),
  sendEmail: (id: string) =>
    request<{ data: Lead }>('/leads/' + id + '/email', { method: 'POST' }).then((r) => r.data),
  whatsappLink: (id: string) =>
    request<{ data: WhatsAppLink }>('/leads/' + id + '/whatsapp', { method: 'POST' }).then((r) => r.data),
  whatsappSent: (id: string) =>
    request<{ data: Lead }>('/leads/' + id + '/whatsapp/sent', { method: 'POST' }).then((r) => r.data),
  optOut: (id: string, reason?: string) =>
    request<{ data: Lead }>('/leads/' + id + '/opt-out', {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }).then((r) => r.data),
  bulk: (ids: string[], action: 'delete' | 'optout' | 'reset') =>
    request<{ data: { affected: number } }>('/leads/bulk', {
      method: 'POST',
      body: JSON.stringify({ ids, action }),
    }).then((r) => r.data),

  campaigns: () => request<{ data: Campaign[] }>('/campaigns').then((r) => r.data),
  saveCampaign: (payload: Partial<Campaign>) =>
    request<{ data: Campaign }>('/campaigns', { method: 'POST', body: JSON.stringify(payload) }).then((r) => r.data),
  updateCampaign: (id: string, patch: Partial<Campaign>) =>
    request<{ data: Campaign }>('/campaigns/' + id, { method: 'PATCH', body: JSON.stringify(patch) }).then((r) => r.data),
  deleteCampaign: (id: string) => request<{ data: unknown }>('/campaigns/' + id, { method: 'DELETE' }),
  runCampaign: (id: string) =>
    request<{ data: Lead[]; count: number; note?: string }>('/campaigns/' + id + '/run', { method: 'POST' }),
  runAll: () => request<{ data: Lead[]; count: number }>('/campaigns/run-all', { method: 'POST' }),

  settings: () => request<{ data: PublicSettings }>('/settings').then((r) => r.data),
  saveSettings: (patch: Partial<SystemSettings> & { clearSmtpPass?: boolean; clearLlmApiKey?: boolean }) =>
    request<{ data: PublicSettings }>('/settings', { method: 'POST', body: JSON.stringify(patch) }).then((r) => r.data),
  testEmail: () => request<{ data: { ok: boolean; message: string } }>('/settings/test-email', { method: 'POST' }),
  testLlm: () => request<{ data: { engine: string; sample?: string } }>('/settings/test-llm', { method: 'POST' }),

  logs: (params: { limit?: number; level?: string; agent?: string } = {}) => {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value && value !== 'ALL') search.set(key, String(value));
    });
    return request<{ data: ActivityLog[] }>('/logs?' + search.toString()).then((r) => r.data);
  },
};
