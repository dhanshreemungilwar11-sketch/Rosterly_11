export const cx = (...a) => a.flat().filter(Boolean).join(' ');

export const pct = (v, digits = 0) => `${(v * 100).toFixed(digits)}%`;

export function initials(name = '') {
  return name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

export const TONES = {
  ok: { text: 'text-ok', bg: 'bg-ok-soft', dot: 'bg-ok', border: 'border-ok/30', hex: '#34d399' },
  warn: { text: 'text-warn', bg: 'bg-warn-soft', dot: 'bg-warn', border: 'border-warn/30', hex: '#f5b544' },
  bad: { text: 'text-bad', bg: 'bg-bad-soft', dot: 'bg-bad', border: 'border-bad/30', hex: '#f0616d' },
  holiday: { text: 'text-holiday', bg: 'bg-holiday-soft', dot: 'bg-holiday', border: 'border-holiday/30', hex: '#b07cf5' },
  pending: { text: 'text-pending', bg: 'bg-pending-soft', dot: 'bg-pending', border: 'border-pending/30', hex: '#5aa9f8' },
  off: { text: 'text-muted', bg: 'bg-off-soft', dot: 'bg-off', border: 'border-line-strong', hex: '#4b5466' },
  accent: { text: 'text-accent-strong', bg: 'bg-accent-soft', dot: 'bg-accent', border: 'border-accent/30', hex: '#6e7bff' },
  neutral: { text: 'text-ink-2', bg: 'bg-surface-3', dot: 'bg-muted', border: 'border-line-strong', hex: '#8590a4' },
};

export const SEVERITY = {
  critical: { label: 'Critical', tone: 'bad' },
  high: { label: 'High', tone: 'warn' },
  medium: { label: 'Medium', tone: 'pending' },
  low: { label: 'Low', tone: 'neutral' },
};

export function healthTone(rate) {
  if (rate >= 0.999) return 'ok';
  if (rate >= 0.95) return 'warn';
  return 'bad';
}

/** Download rows as CSV. rows: array of objects; columns: [{key, label}] or inferred. */
export function downloadCSV(filename, rows, columns) {
  const cols = columns || Object.keys(rows[0] || {}).map((k) => ({ key: k, label: k }));
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.map((c) => esc(c.label)).join(','), ...rows.map((r) => cols.map((c) => esc(typeof c.key === 'function' ? c.key(r) : r[c.key])).join(','))];
  const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function plural(n, word, pluralWord) {
  return `${n} ${n === 1 ? word : pluralWord || word + 's'}`;
}
