/**
 * Mock backend used when VITE_USE_MOCK=true. It mimics the FastAPI contract (same JSON shapes,
 * same status codes and the same { detail } error body) with the project's real weather data (src/mock/dataset.json, built from durian_weather_final.csv),
 * so every page, chart and error state can be built and demoed without the real server.
 * It is NOT the saved scikit-learn models: the disease label comes from the project's labelling rule and
 * the dry-spell estimate from a Ridge refit on the CSV (see 'models' below).
 */
import meta from './meta.json';
import seedPredictions from './predictions.json';
import modelInfo from './model-info.json';
import { parseIso, toIso, historyToCsv } from '../utils';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (status, detail) => Object.assign(new Error(detail), { mock: true, status, detail });
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* ---------- offline switch (to demo the error banner): window.__duriguardOffline(true) ---------- */
let offline = false;
try { offline = localStorage.getItem('duriguard.offline') === '1'; } catch { /* ignore */ }
if (typeof window !== 'undefined') {
  window.__duriguardOffline = (on = true) => {
    offline = !!on;
    try { localStorage.setItem('duriguard.offline', on ? '1' : '0'); } catch { /* ignore */ }
    return `Mock server is now ${on ? 'OFFLINE' : 'online'}`;
  };
}
async function gate(ms = 280) {
  await Promise.all([sleep(ms + Math.random() * 220), load()]);
  if (offline) throw Object.assign(new Error('Network Error'), { mock: true, network: true });
}

/* ---------- real data (durian_weather_final.csv, 2015-01-01 to 2025-12-25) ---------- */
// Loaded on first use so it stays out of the main bundle.
let dataset = null;
let ridge = null;
async function load() {
  if (!dataset) {
    const [d, r] = await Promise.all([import('./dataset.json'), import('./ridge.json')]);
    dataset = d.default || d;
    ridge = r.default || r;
  }
}
const LABELS = ['Low', 'Medium', 'High'];

const seriesCache = new Map();
function series(key) {
  if (seriesCache.has(key)) return seriesCache.get(key);
  const c = dataset.districts[key];
  const days = dataset.dates.map((date, i) => ({
    date, rain: c.rain[i], humidity: c.hum[i], temp: c.temp[i], risk: LABELS[c.risk[i]],
    features: {
      rainfall_mm: c.rain[i], rain_7day_sum: c.rain7[i], humidity_7day_avg: c.hum7[i],
      wind_speed_ms: c.wind[i], temp_7day_avg: c.temp7[i], consecutive_dry_days: c.dry[i],
    },
  }));
  const out = { days, idx: new Map(days.map((r, i) => [r.date, i])) };
  seriesCache.set(key, out);
  return out;
}

/* ---------- "models" ----------
 * Disease risk: the project's own labelling rule (p25/p75 from the real data) decides the label,
 * which is what the trained classifiers reproduce almost perfectly (see the report, Table 3).
 * Probabilities are a smooth stand-in around that label. Dry spell: Ridge refitted on the CSV. */
const T = meta.thresholds;
const FACTORS = [
  { key: 'rain_7day_sum', label: '7-day rain', unit: 'mm' },
  { key: 'humidity_7day_avg', label: '7-day humidity', unit: '%' },
  { key: 'wind_speed_ms', label: 'Wind speed', unit: 'm/s' },
];

function buildFactors(f) {
  return FACTORS.map((x) => {
    const { p25, p75 } = T[x.key];
    const value = f[x.key];
    const pctOfP75 = round((value / p75) * 100, 0);
    return { ...x, value, p25, p75, pct_of_p75: pctOfP75, over: value >= p75 };
  });
}

function ruleLabel(f) {
  if (f.rainfall_mm === 0) return 'Low';
  const met = Number(f.rain_7day_sum >= T.rain_7day_sum.p75) + Number(f.humidity_7day_avg >= T.humidity_7day_avg.p75) + Number(f.wind_speed_ms >= T.wind_speed_ms.p75);
  if (met >= 2) return 'High';
  if (f.rain_7day_sum >= T.rain_7day_sum.p25 && f.humidity_7day_avg >= T.humidity_7day_avg.p25) return f.wind_speed_ms > T.wind_speed_ms.p75 ? 'High' : 'Medium';
  return 'Low';
}

function classify(f) {
  const label = ruleLabel(f);
  const avg = buildFactors(f).reduce((s, x) => s + x.pct_of_p75 / 100, 0) / 3;
  const g = (c, w) => Math.exp(-((avg - c) ** 2) / w);
  const raw = { low: g(0.45, 0.1), medium: g(0.85, 0.06), high: g(1.2, 0.1) };
  raw[label.toLowerCase()] += 1.6; // the rule label always wins
  const sum = raw.low + raw.medium + raw.high;
  const probabilities = { low: round(raw.low / sum, 3), medium: round(raw.medium / sum, 3), high: round(raw.high / sum, 3) };
  return { label, probabilities };
}

const ADVICE = {
  Low: ['Keep up weekly tree inspections.', 'Keep drains clear before the next wet spell.'],
  Medium: ['Check drainage in low-lying plots.', 'Inspect trees weekly during wet weather.'],
  High: [
    'Inspect root flares and trunk collars for gummy ooze.',
    'Clear standing water and remove fallen infected fruit from tree bases.',
    'Ask your agricultural extension officer about preventive treatment.',
  ],
};

function predictAll(features, extraWarnings = []) {
  const { label, probabilities } = classify(features);
  const factors = buildFactors(features);
  const over = factors.filter((x) => x.over).length;
  const explanation = {
    Low: 'Rain and humidity are low, so conditions are not favourable for root rot and disease spread right now.',
    Medium: 'Rain and humidity over the past week are in the middle range, so conditions are moderately favourable for root rot and sporulation activity.',
    High: `${over} of 3 key factors are at or above their high-risk level, so conditions strongly favour Phytophthora spread.`,
  }[label];
  const cur = features.consecutive_dry_days;
  const raw = ridge.intercept + ridge.features.reduce((s, k, i) => s + ridge.coef[i] * features[k], 0);
  const estimate = Math.max(0, Math.round(raw));
  const warnings = [...extraWarnings];
  for (const p of meta.params) {
    const v = features[p.key];
    if ((p.soft_min !== undefined && v < p.soft_min) || (p.soft_max !== undefined && v > p.soft_max)) {
      warnings.push(`${p.label} is outside the range the models were trained on. Results may be less reliable.`);
    }
  }
  return {
    risk: { label, probabilities, explanation, advice: ADVICE[label] },
    factors,
    dry: { current: cur, if_no_rain: cur + 7, estimate, reliability: 'low' },
    features,
    warnings,
  };
}

const districtOf = (key) => meta.districts.find((d) => d.key === key);

function featuresFor(district, date) {
  if (!districtOf(district)) throw fail(422, 'Unknown district.');
  if (!parseIso(date)) throw fail(422, 'Date must be in yyyy-mm-dd format.');
  if (date < meta.date_min || date > meta.date_max) {
    throw fail(404, `No weather data for ${date}. Pick a date between ${meta.date_min} and ${meta.date_max}, or use Advanced mode.`);
  }
  const { days, idx } = series(district);
  return { features: days[idx.get(date)].features, source: 'csv', warnings: [] };
}

/* ---------- history (kept in localStorage so it survives reloads) ---------- */
const HKEY = 'duriguard.mock.history.v2';
let history = null;
let nextId = 1;
function loadHistory() {
  if (history) return history;
  try { const raw = JSON.parse(localStorage.getItem(HKEY)); if (Array.isArray(raw)) { history = raw; nextId = Math.max(0, ...raw.map((r) => r.id)) + 1; return history; } } catch { /* ignore */ }
  history = seedPredictions.map((s) => {
    const base = s.mode === 'basic' ? featuresFor(s.district, s.date) : { features: s.features };
    return makeEntry({ mode: s.mode, district: s.district, date: s.date, ...base, result: predictAll(base.features), at: new Date(Date.now() - s.ago_min * 60000) });
  });
  persist();
  return history;
}
function persist() { try { localStorage.setItem(HKEY, JSON.stringify(history)); } catch { /* ignore */ } }
function makeEntry({ mode, district, date, features, result, at = new Date() }) {
  return {
    id: nextId++, timestamp: at.toISOString(), mode,
    district: mode === 'basic' ? district : null,
    district_name: mode === 'basic' ? districtOf(district)?.name : null,
    date: mode === 'basic' ? date : null,
    risk: result.risk.label, dry_days: result.dry.estimate, features,
  };
}

/* ---------- endpoints ---------- */
export const mock = {
  async getMeta() { await gate(); return structuredClone(meta); },

  async getFeatures({ district, date }) { await gate(); return featuresFor(district, date); },

  async predict(body) {
    await gate(380);
    let features; let source = 'manual'; let extra = [];
    if (body.mode === 'basic') {
      ({ features, source, warnings: extra } = featuresFor(body.district, body.date));
    } else if (body.mode === 'advanced') {
      features = body.features;
      if (!features) throw fail(422, 'Advanced mode needs the 6 weather values.');
      for (const p of meta.params) {
        const v = features[p.key];
        if (typeof v !== 'number' || Number.isNaN(v) || v < p.min || v > p.max) throw fail(422, `${p.label} must be between ${p.min} and ${p.max}.`);
      }
      if (features.rain_7day_sum < features.rainfall_mm) throw fail(400, 'Rain over 7 days cannot be smaller than today’s rain.');
      if (features.rainfall_mm >= 1 && features.consecutive_dry_days !== 0) throw fail(400, 'Dry days in a row must be 0 when today’s rain is 1 mm or more.');
      if (features.consecutive_dry_days > 0 && features.rainfall_mm >= 1) throw fail(400, 'Today’s rain must be under 1 mm when dry days are above 0.');
    } else throw fail(422, 'Mode must be "basic" or "advanced".');

    const result = predictAll(features, extra);
    let id = null;
    if (body.save) {
      const list = loadHistory();
      const entry = makeEntry({ mode: body.mode, district: body.district, date: body.date, features, result });
      list.unshift(entry); id = entry.id; persist();
    }
    return { id, mode: body.mode, district: body.mode === 'basic' ? body.district : null, date: body.mode === 'basic' ? body.date : null, source, ...result };
  },

  async getPredictions() { await gate(); return structuredClone(loadHistory()); },

  async deletePrediction(id) {
    await gate(200);
    const list = loadHistory();
    const i = list.findIndex((r) => r.id === Number(id));
    if (i < 0) throw fail(404, 'That prediction no longer exists.');
    list.splice(i, 1); persist();
    return { deleted: Number(id) };
  },

  async exportPredictions() { await gate(200); return new Blob([historyToCsv(loadHistory())], { type: 'text/csv;charset=utf-8' }); },

  async getWeather({ district, start, end, resolution }) {
    await gate(350);
    if (!districtOf(district)) throw fail(422, 'Unknown district.');
    if (!parseIso(start) || !parseIso(end)) throw fail(422, 'Dates must be in yyyy-mm-dd format.');
    if (start > end) throw fail(400, 'Start date must be on or before the end date.');
    if (end < meta.date_min || start > meta.date_max) throw fail(404, 'No weather data in that date range.');
    const { days, idx } = series(district);
    const a = idx.get(start < meta.date_min ? meta.date_min : start);
    const b = idx.get(end > meta.date_max ? meta.date_max : end);
    const slice = days.slice(a, b + 1);
    const weekly = (resolution || (slice.length > 400 ? 'weekly' : 'daily')) === 'weekly';
    let points;
    if (!weekly) {
      points = slice.map((r) => ({ date: r.date, rain: r.rain, humidity: r.humidity, temp: r.temp, risk: r.risk }));
    } else {
      points = [];
      for (let i = 0; i < slice.length; i += 7) {
        const w = slice.slice(i, i + 7);
        const avg = (f) => round(w.reduce((s, x) => s + x[f], 0) / w.length);
        const counts = { Low: 0, Medium: 0, High: 0 };
        w.forEach((x) => { counts[x.risk] += 1; });
        const risk = counts.High >= 2 ? 'High' : counts.High + counts.Medium >= 3 ? 'Medium' : 'Low';
        points.push({ date: w[0].date, rain: avg('rain'), humidity: avg('humidity'), temp: avg('temp'), risk });
      }
    }
    return { district, start: slice[0].date, end: slice[slice.length - 1].date, resolution: weekly ? 'weekly' : 'daily', points };
  },

  async getRiskCalendar({ district, year }) {
    await gate(300);
    if (!districtOf(district)) throw fail(422, 'Unknown district.');
    const y = Number(year);
    if (!Number.isInteger(y) || y < 2015 || y > Number(meta.date_max.slice(0, 4))) throw fail(404, `No data for ${year}.`);
    const { days, idx } = series(district);
    const out = [];
    for (let d = new Date(y, 0, 1, 12); d.getFullYear() === y; d.setDate(d.getDate() + 1)) {
      const iso = toIso(d);
      const i = idx.get(iso);
      out.push({ date: iso, risk: i === undefined ? null : days[i].risk });
    }
    return { district, year: y, days: out };
  },

  async getOverview({ date }) {
    await gate(420);
    const d = date || meta.date_max;
    if (d < meta.date_min || d > meta.date_max) throw fail(404, `No weather data for ${d}.`);
    const districts = meta.districts.map((x) => {
      const { days, idx } = series(x.key);
      const i = idx.get(d);
      const rain14 = days.slice(Math.max(0, i - 13), i + 1).map((r) => ({ date: r.date, mm: r.rain }));
      const f = days[i].features;
      return { key: x.key, name: x.name, state: x.state, risk: days[i].risk, dry_days: f.consecutive_dry_days, rain14, cumulative_mm: round(rain14.reduce((s, r) => s + r.mm, 0)) };
    });
    return { date: d, fallback: false, source: 'csv', districts };
  },

  async getModelInfo() { await gate(300); return structuredClone(modelInfo); },
};
