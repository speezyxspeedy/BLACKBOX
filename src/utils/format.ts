import { SeverityLevel } from '../types/blackbox';

export function formatTimestamp(iso: string, timezone: 'UTC' | 'local' = 'UTC', includeDate = false): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso || '—';
  const d = new Date(ms);

  if (timezone === 'UTC') {
    const pad = (n: number, len = 2) => String(n).padStart(len, '0');
    const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.${pad(d.getUTCMilliseconds(), 3)}`;
    if (!includeDate) return `${time}Z`;
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${time}Z`;
  }

  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  if (!includeDate) return time;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${time}`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.round(ms)}ms`;
}

export function severityTextClass(level: SeverityLevel): string {
  switch (level) {
    case 'CRITICAL':
      return 'text-rose-400 font-semibold';
    case 'ERROR':
      return 'text-rose-400';
    case 'WARN':
      return 'text-amber-400';
    case 'INFO':
      return 'text-sky-400';
    case 'DEBUG':
      return 'text-slate-400';
  }
}

export function severityDotColor(level: SeverityLevel): string {
  switch (level) {
    case 'CRITICAL':
      return '#F43F5E';
    case 'ERROR':
      return '#FB7185';
    case 'WARN':
      return '#F59E0B';
    case 'INFO':
      return '#38BDF8';
    case 'DEBUG':
      return '#64748B';
  }
}

export function anomalySeverityClass(sev: 'low' | 'medium' | 'high' | 'critical'): string {
  switch (sev) {
    case 'critical':
      return 'text-rose-400 font-semibold';
    case 'high':
      return 'text-rose-300';
    case 'medium':
      return 'text-amber-400';
    case 'low':
      return 'text-sky-400';
  }
}

export function statusTextClass(status: 'Open' | 'Investigating' | 'Identified' | 'Resolved'): string {
  switch (status) {
    case 'Open':
      return 'text-rose-400';
    case 'Investigating':
      return 'text-amber-400';
    case 'Identified':
      return 'text-sky-400';
    case 'Resolved':
      return 'text-emerald-400';
  }
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 500);
}
