export function timeAgo(iso?: string): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';
  const seconds = Math.round((Date.now() - then) / 1000);
  if (seconds < 45) return 'just now';
  if (seconds < 3600) return Math.round(seconds / 60) + 'm ago';
  if (seconds < 86400) return Math.round(seconds / 3600) + 'h ago';
  if (seconds < 604800) return Math.round(seconds / 86400) + 'd ago';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function inFuture(iso?: string): string {
  if (!iso) return '—';
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return 'due now';
  const minutes = Math.round(diff / 60000);
  if (minutes < 60) return 'in ' + minutes + 'm';
  const hours = Math.floor(minutes / 60);
  return 'in ' + hours + 'h ' + (minutes % 60) + 'm';
}

export function fullDate(iso?: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function initials(name: string): string {
  return name
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function minutesLabel(minutes: number): string {
  if (minutes < 60) return minutes + ' min';
  const hours = Math.round((minutes / 60) * 10) / 10;
  return hours + ' hr';
}

export function scoreTone(score: number): 'high' | 'mid' | 'low' {
  if (score >= 70) return 'high';
  if (score >= 50) return 'mid';
  return 'low';
}

export function formatPhone(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+92') && digits.length === 13) {
    return '+92 ' + digits.slice(3, 6) + ' ' + digits.slice(6);
  }
  return phone;
}

export function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return '"' + text.replace(/"/g, '""') + '"';
}
