import axios, { AxiosRequestConfig, AxiosResponse } from 'axios';

const USER_AGENT =
  'LocalLeadAI/2.0 (free open-data lead engine; +https://github.com/abaidullah/locallead-ai)';

/** Minimum delay between requests to the same host, in ms. Keeps free APIs happy. */
const HOST_DELAY_MS: Record<string, number> = {
  'nominatim.openstreetmap.org': 1100,
  'photon.komoot.io': 900,
  'overpass-api.de': 1200,
};

const lastCall: Record<string, number> = {};

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return 'unknown';
  }
}

async function politeDelay(url: string): Promise<void> {
  const host = hostOf(url);
  const delay = HOST_DELAY_MS[host] ?? 0;
  const since = Date.now() - (lastCall[host] || 0);
  if (delay > 0 && since < delay) {
    await new Promise((r) => setTimeout(r, delay - since));
  }
  lastCall[host] = Date.now();
}

export interface HttpOptions extends AxiosRequestConfig {
  /** Override the politeness delay for this call. */
  polite?: boolean;
}

export async function get(url: string, options: HttpOptions = {}): Promise<AxiosResponse> {
  if (options.polite !== false) await politeDelay(url);
  return axios.get(url, {
    timeout: 15_000,
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json, text/html;q=0.9, */*;q=0.8',
      ...(options.headers || {}),
    },
    maxRedirects: 5,
    validateStatus: (s) => s < 500,
    ...options,
  });
}

export async function postJson(url: string, body: unknown, options: HttpOptions = {}): Promise<AxiosResponse> {
  if (options.polite !== false) await politeDelay(url);
  return axios.post(url, body, {
    timeout: 20_000,
    headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
}

export const USER_AGENT_HEADER = USER_AGENT;
