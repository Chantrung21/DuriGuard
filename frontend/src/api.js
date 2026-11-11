// The ONLY place that talks to the backend. One function per endpoint.
// With VITE_USE_MOCK=true every call is answered by src/mock/engine.js instead of the network.
//
// ADAPTER: the real FastAPI backend uses slightly different names from the mock (district names
// instead of keys, rainfall_mm instead of rain, current_days instead of current, ...). The to*/from*
// helpers below translate in both directions, so the pages receive the same shape as with the mock.
import axios from 'axios';
import { API_BASE, API_TIMEOUT_MS, USE_MOCK, PARAMS, DISTRICTS } from './constants';
import { mock } from './mock/engine';
import { downloadBlob, historyToCsv } from './utils';

const http = axios.create({ baseURL: API_BASE, timeout: API_TIMEOUT_MS, headers: { Accept: 'application/json' } });

/* ---------- district key <-> backend name ('raub-lipis' <-> 'Raub & Lipis') ---------- */
const nameOf = (key) => DISTRICTS.find((d) => d.key === key)?.name ?? key;
const keyOf = (name) => DISTRICTS.find((d) => d.name === name)?.key ?? name;
const round = (v, d = 0) => Math.round(v * 10 ** d) / 10 ** d;

/**
 * Turn any failure into { message, status, network, aborted }.
 * Backend errors share one shape: { "detail": "plain message" } (422, 400, 404, 503).
 */
export function normalizeError(err) {
  if (axios.isCancel(err) || err?.name === 'CanceledError' || err?.name === 'AbortError') {
    return { message: 'Request cancelled.', status: 0, network: false, aborted: true };
  }
  if (err?.mock) {
    return err.network
      ? { message: 'Cannot reach the server. Check your connection and try again.', status: 0, network: true, aborted: false }
      : { message: err.detail, status: err.status, network: false, aborted: false };
  }
  if (err?.response) {
    const { status, data } = err.response;
    let detail = data?.detail;
    if (Array.isArray(detail)) detail = detail.map((d) => d.msg || d).join('; '); // FastAPI default 422 shape
    const fallback = {
      404: 'No data was found for that request.',
      503: 'The weather data service is unavailable right now. Try a date inside the dataset range or use Advanced mode.',
    }[status] || 'Something went wrong on the server. Please try again.';
    return { message: typeof detail === 'string' && detail ? detail : fallback, status, network: false, aborted: false };
  }
  if (err?.code === 'ECONNABORTED') {
    return { message: 'The server took too long to respond. Try again.', status: 0, network: true, aborted: false };
  }
  return { message: 'Cannot reach the server. Check your connection and try again.', status: 0, network: true, aborted: false };
}

/* real: () => axios promise; adapt: converts the backend JSON to the mock shape; fake: mock call */
async function call(real, fake, adapt = (x) => x) {
  try {
    return USE_MOCK ? await fake() : adapt((await real()).data);
  } catch (err) {
    throw normalizeError(err);
  }
}

/* ---------- adapters (backend JSON -> shape the pages use) ---------- */
function fromMeta(raw) {
  // Backend: parameters = { key: { label, unit, step, hard:[min,max], seen:[min,max], typical } }
  const server = raw.parameters || {};
  const params = PARAMS.map((local) => {
    const s = server[local.key];
    if (!s) return local;
    return {
      ...local, label: s.label, unit: s.unit, step: s.step,
      min: s.hard[0], max: s.hard[1], soft_min: s.seen[0], soft_max: s.seen[1], typical: round(s.typical, 1),
    };
  });
  const districts = (raw.districts || DISTRICTS).map((d) => ({ ...d, key: d.key ?? keyOf(d.name) }));
  return { ...raw, districts, params };
}

/* Meta: snake_case soft_min/soft_max merged with local UI hints (info text, slider range). */
function normalizeMeta(raw) {
  const params = (raw.params?.length ? raw.params : PARAMS).map((p) => {
    const local = PARAMS.find((x) => x.key === p.key) || {};
    return {
      ...local, ...p,
      softMin: p.soft_min ?? p.softMin ?? local.softMin,
      softMax: p.soft_max ?? p.softMax ?? local.softMax,
      sliderMax: local.sliderMax ?? Math.min(p.max, p.soft_max ?? p.max),
      integer: local.integer ?? p.step >= 1,
    };
  });
  return { ...raw, params };
}

const fromFeatures = (r) => ({ ...r, district: keyOf(r.district) });

function fromPredict(r) {
  return {
    ...r,
    district: r.district ? keyOf(r.district) : null,
    factors: r.factors.map((f) => ({
      ...f, label: { rain_7day_sum: '7-day rain', humidity_7day_avg: '7-day humidity', wind_speed_ms: 'Wind speed' }[f.key] ?? f.label,
      pct_of_p75: round((f.value / f.p75) * 100), over: f.value >= f.p75,
    })),
    dry: { ...r.dry, current: r.dry.current_days, if_no_rain: r.dry.if_no_rain_days, estimate: r.dry.model_estimate_day7 },
  };
}

const fromHistoryItem = (h) => ({
  ...h, timestamp: h.time, district: h.district ? keyOf(h.district) : null,
  district_name: h.district ?? null, dry_days: h.dry_estimate,
});

const fromWeather = (r) => ({
  ...r, district: keyOf(r.district),
  start: r.points[0]?.date, end: r.points[r.points.length - 1]?.date,   // Trends uses these for labels and the CSV name
  points: r.points.map((p) => ({ ...p, rain: p.rainfall_mm, humidity: p.humidity_pct, temp: p.temp_avg_c })),
});

const fromCalendar = (r) => ({ ...r, district: keyOf(r.district) });

const fromOverview = (r) => ({
  ...r, fallback: (r.warnings || []).length > 0,
  districts: r.districts.map((d) => ({
    ...d, key: keyOf(d.name), cumulative_mm: d.rain_14d_total,
    rain14: d.recent_rain.map((x) => ({ date: x.date, mm: x.rainfall_mm ?? 0 })),
  })),
});

/* ---------- endpoints ---------- */

/* GET /meta */
export const getMeta = async (opts = {}) =>
  normalizeMeta(await call(() => http.get('/meta', opts), () => mock.getMeta(), fromMeta));

/* GET /features?district=&date= */
export const getFeatures = (district, date, opts = {}) =>
  call(() => http.get('/features', { params: { district: nameOf(district), date }, ...opts }),
    () => mock.getFeatures({ district, date }), fromFeatures);

/* POST /predict  body: { mode, district?, date?, features?, save } */
export const predict = (body, opts = {}) =>
  call(() => http.post('/predict', { ...body, ...(body.district ? { district: nameOf(body.district) } : {}) }, opts),
    () => mock.predict(body), fromPredict);

/* History */
export const getPredictions = (opts = {}) =>
  call(() => http.get('/predictions', opts), () => mock.getPredictions(), (list) => list.map(fromHistoryItem));
export const deletePrediction = (id) => call(() => http.delete(`/predictions/${id}`), () => mock.deletePrediction(id));
/* The CSV is built in the browser from the saved history (no export endpoint needed). */
export async function exportPredictions() {
  const list = await getPredictions();
  downloadBlob(new Blob([historyToCsv(list)], { type: 'text/csv;charset=utf-8' }), 'duriguard-predictions.csv');
}

/* Trends */
export const getWeather = (district, start, end, resolution, opts = {}) =>
  call(() => http.get('/weather', { params: { district: nameOf(district), start, end, ...(resolution ? { resolution } : {}) }, ...opts }),
    () => mock.getWeather({ district, start, end, resolution }), fromWeather);
export const getRiskCalendar = (district, year, opts = {}) =>
  call(() => http.get('/risk-calendar', { params: { district: nameOf(district), year }, ...opts }),
    () => mock.getRiskCalendar({ district, year }), fromCalendar);

/* Home / About */
export const getOverview = (date, opts = {}) =>
  call(() => http.get('/overview', { params: date ? { date } : {}, ...opts }), () => mock.getOverview({ date }), fromOverview);
/* Model info: negative importance values (shuffling did not hurt) are shown as 0. */
const fromModelInfo = (r) => {
  const clean = (list) => list.map((f) => ({ ...f, value: Math.max(0, f.value) }));
  return {
    ...r, test_period: '2024–2025',
    model1: { ...r.model1, importance: clean(r.model1.importance) },
    model2: { ...r.model2, importance: clean(r.model2.importance) },
  };
};
export const getModelInfo = (opts = {}) => call(() => http.get('/model-info', opts), () => mock.getModelInfo(), fromModelInfo);

/* Extra endpoints (not in the mock): typical next 7 days, and the Advanced scenario map */
export const getClimatology = (district, date, opts = {}) =>
  call(() => http.get('/climatology', { params: { district: nameOf(district), date }, ...opts }),
    () => Promise.reject(Object.assign(new Error('mock'), { mock: true, status: 501, detail: 'Not available in mock mode.' })));
export const getScenarioGrid = (rainfall_mm, wind_speed_ms, opts = {}) =>
  call(() => http.post('/scenario-grid', { rainfall_mm, wind_speed_ms }, opts),
    () => Promise.reject(Object.assign(new Error('mock'), { mock: true, status: 501, detail: 'Not available in mock mode.' })));