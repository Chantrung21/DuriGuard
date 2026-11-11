import { useEffect, useState } from 'react';
import { PARAMS } from './constants';

/* ---------------- dates ---------------- */
const pad = (n) => String(n).padStart(2, '0');

/** 'yyyy-mm-dd' -> Date at local noon (avoids time-zone day shifts). */
export function parseIso(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12);
  return Number.isNaN(dt.getTime()) ? null : dt;
}
export function toIso(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
/** 'yyyy-mm-dd' (or Date) -> 'dd/mm/yyyy' for display. */
export function formatDate(value) {
  const d = value instanceof Date ? value : parseIso(value);
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : '';
}
export function addDays(iso, n) {
  const d = parseIso(iso);
  d.setDate(d.getDate() + n);
  return toIso(d);
}
export function addMonths(iso, n) {
  const d = parseIso(iso);
  d.setMonth(d.getMonth() + n);
  return toIso(d);
}
/** Time column of the history table: time today, "Yesterday", or dd/mm/yyyy. */
export function formatWhen(timestamp, now = new Date()) {
  const t = new Date(timestamp);
  if (Number.isNaN(t.getTime())) return '';
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(t)) / 86400000);
  if (diff === 0) return t.toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase();
  if (diff === 1) return 'Yesterday';
  return formatDate(t);
}

/* ---------------- numbers ---------------- */
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export function fmt(v, digits = 1) {
  if (v === null || v === undefined || v === '' || Number.isNaN(Number(v))) return '–';
  return Number(v).toLocaleString('en-MY', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}
export const pct = (v, digits = 0) => `${fmt(v * 100, digits)}%`;
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* ---------------- validation (same rules as the backend) ---------------- */
/**
 * Validate the 6 model inputs.
 * @param values  object of strings/numbers keyed by parameter key
 * @param params  parameter definitions (defaults to constants; pass meta.params to use server limits)
 * @returns { errors: {key: msg}, warnings: {key: msg}, numbers: {key: Number}, valid: boolean }
 *   errors   -> block prediction (422/400 on the server)
 *   warnings -> outside the trained range, prediction still runs
 */
export function validateParams(values, params = PARAMS) {
  const errors = {};
  const warnings = {};
  const numbers = {};

  for (const p of params) {
    const raw = values[p.key];
    if (raw === '' || raw === null || raw === undefined) { errors[p.key] = 'Enter a value.'; continue; }
    const n = Number(raw);
    if (!Number.isFinite(n)) { errors[p.key] = 'Enter a number.'; continue; }
    if (p.integer && !Number.isInteger(n)) { errors[p.key] = 'Enter a whole number of days.'; continue; }
    if (n < p.min || n > p.max) { errors[p.key] = `Must be between ${p.min} and ${p.max}.`; continue; }
    numbers[p.key] = n;
    const below = p.softMin !== undefined && n < p.softMin;
    const above = p.softMax !== undefined && n > p.softMax;
    if (below || above) warnings[p.key] = 'Outside the range the model was trained on. Results may be less reliable.';
  }

  const today = numbers.rainfall_mm;
  const week = numbers.rain_7day_sum;
  const dry = numbers.consecutive_dry_days;
  if (today !== undefined && week !== undefined && week < today && !errors.rain_7day_sum) {
    errors.rain_7day_sum = `7-day rain cannot be smaller than today’s rain (${fmt(today)} mm).`;
  }
  if (today !== undefined && dry !== undefined && !errors.consecutive_dry_days) {
    if (today >= 1 && dry !== 0) errors.consecutive_dry_days = 'Must be 0 when today’s rain is 1 mm or more.';
    else if (dry > 0 && today >= 1) errors.rainfall_mm = 'Must be under 1 mm when dry days are above 0.';
    else if (today < 1 && dry === 0 && !warnings.consecutive_dry_days) warnings.consecutive_dry_days = 'Rain under 1 mm counts as a dry day, so this is usually at least 1.';
  }
  return { errors, warnings, numbers, valid: Object.keys(errors).length === 0 };
}

/** Validate the evaluation date against /meta limits. Returns an error string or ''. */
export function validateDate(iso, min, max) {
  if (!iso) return 'Choose a date.';
  const d = parseIso(iso);
  if (!d) return 'Enter a valid date.';
  if (min && iso < min) return `Pick a date on or after ${formatDate(min)}.`;
  if (max && iso > max) return `Pick a date on or before ${formatDate(max)}.`;
  return '';
}

/** Validate a start/end range. */
export function validateRange(start, end, min, max) {
  const a = validateDate(start, min, max);
  if (a) return `Start date: ${a}`;
  const b = validateDate(end, min, max);
  if (b) return `End date: ${b}`;
  if (start > end) return 'Start date must be on or before the end date.';
  return '';
}

/* ---------------- hooks ---------------- */
export function useDebounce(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

/* ---------------- CSV export ---------------- */
const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCsv(rows, columns) {
  const head = columns.map((c) => csvCell(c.header)).join(',');
  const body = rows.map((r) => columns.map((c) => csvCell(c.value(r))).join(','));
  return [head, ...body].join('\n');
}
export function historyToCsv(items) {
  return toCsv(items, [
    { header: 'timestamp', value: (r) => r.timestamp },
    { header: 'district', value: (r) => r.district_name || 'Custom (Manual)' },
    { header: 'date', value: (r) => r.date },
    { header: 'mode', value: (r) => r.mode },
    { header: 'risk', value: (r) => r.risk },
    { header: 'predicted_dry_days', value: (r) => r.dry_days },
    ...PARAMS.map((p) => ({ header: p.key, value: (r) => r.features?.[p.key] })),
  ]);
}
export function downloadBlob(content, filename, type = 'text/csv;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
