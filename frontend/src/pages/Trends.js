import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getRiskCalendar, getWeather } from '../api';
import { useApp } from '../context';
import { METRICS } from '../constants';
import { addDays, addMonths, downloadBlob, fmt, formatDate, parseIso, toCsv, validateRange } from '../utils';
import LineChart from '../charts/LineChart';
import Heatmap from '../charts/Heatmap';
import { riskFill } from '../charts/chartUtils';
import { RISK_COLORS } from '../constants';
import Icon from '../components/Icon';
import { ErrorBanner, Skeleton } from '../components/Layout';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1));
const QUICK = [
  { key: '1m', label: '1 month', months: 1 },
  { key: '6m', label: '6 months', months: 6 },
  { key: '1y', label: '1 year', months: 12 },
  { key: 'all', label: 'All' },
];
const calendarColor = (c) => riskFill(c.risk) || '#e4effd';
const METRIC_MAP = {
  rain: 'rainfall_mm',
  humidity: 'humidity_pct',
  temp: 'temp_avg_c'
};

export default function Trends() {
  const { meta, refreshKey } = useApp();
  const navigate = useNavigate();
  const maxYear = Number(meta.date_max.slice(0, 4));
  const minYear = Number(meta.date_min.slice(0, 4));

  const [district, setDistrict] = useState(() => (meta.districts.find((d) => d.key === 'segamat') || meta.districts[0]).key);
  const [end, setEnd] = useState(meta.date_max);
  const [start, setStart] = useState(() => addDays(addMonths(meta.date_max, -6), 1));
  const [quick, setQuick] = useState('6m');
  const [metricKey, setMetricKey] = useState('rain');
  const [year, setYear] = useState(maxYear);
  const metric = METRICS.find((m) => m.key === metricKey);

  const [weather, setWeather] = useState(null);
  const [wLoading, setWLoading] = useState(true);
  const [wError, setWError] = useState(null);
  const [cal, setCal] = useState(null);
  const [cLoading, setCLoading] = useState(true);
  const [cError, setCError] = useState(null);
  const [tick, setTick] = useState(0);

  const rangeError = validateRange(start, end, meta.date_min, meta.date_max);

  useEffect(() => {
    if (rangeError) return undefined;
    let alive = true;
    setWLoading(true); setWError(null);
    getWeather(district, start, end)
      .then((r) => alive && setWeather(r))
      .catch((e) => alive && (setWError(e), setWeather(null)))
      .finally(() => alive && setWLoading(false));
    return () => { alive = false; };
  }, [district, start, end, rangeError, refreshKey, tick]);

  useEffect(() => {
    let alive = true;
    setCLoading(true); setCError(null);
    getRiskCalendar(district, year)
      .then((r) => alive && setCal(r))
      .catch((e) => alive && (setCError(e), setCal(null)))
      .finally(() => alive && setCLoading(false));
    return () => { alive = false; };
  }, [district, year, refreshKey, tick]);

  const applyQuick = (q) => {
    setQuick(q.key);
    setEnd(meta.date_max);
    setStart(q.months ? addDays(addMonths(meta.date_max, -q.months), 1) : meta.date_min);
  };

  /* Metric switch only changes which field is plotted: no refetch. */
  const chartData = useMemo(
    () => (weather ? weather.points.map((p) => ({
      date: parseIso(p.date),
      value: p[METRIC_MAP[metricKey]] ?? 0,
      risk: p.risk
    })) : []),
    [weather, metricKey]
  );
  const stats = useMemo(() => {
    if (!chartData.length) return null;
    const v = chartData.map((d) => d.value);
    const sum = v.reduce((a, b) => a + b, 0);
    return { sum, max: Math.max(...v), min: Math.min(...v), mean: sum / v.length };
  }, [chartData]);

  /* Calendar cells: 12 months x 31 days. Missing days (e.g. 30 Feb) and days with no data are disabled. */
  const cells = useMemo(() => {
    if (!cal) return [];
    const byDate = new Map(cal.days.map((d) => [d.date, d.risk]));
    const out = [];
    for (let m = 0; m < 12; m += 1) {
      const dim = new Date(cal.year, m + 1, 0).getDate();
      for (let d = 1; d <= 31; d += 1) {
        const iso = `${cal.year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const risk = d <= dim ? byDate.get(iso) ?? null : null;
        out.push({
          row: m, col: d - 1, date: iso, risk, disabled: !risk,
          tip: !risk ? (d <= dim ? 'No data for this day' : '') : `<div class="tt-title">${formatDate(iso)}</div><span class="tt-dot" style="background:${RISK_COLORS[risk]}"></span><b>${risk} risk</b><br/>Click to open in Risk Check`,
        });
      }
    }
    return out;
  }, [cal]);
  const openDay = useCallback((c) => navigate(`/risk-check?district=${district}&date=${c.date}`), [navigate, district]);

  const exportSeries = () => {
    if (!weather) return;
    const csv = toCsv(weather.points, [
      { header: 'date', value: (p) => p.date },
      { header: 'rain_mm', value: (p) => p.rainfall_mm },
      { header: 'humidity_pct', value: (p) => p.humidity_pct },
      { header: 'temp_c', value: (p) => p.temp_avg_c },
      { header: 'risk', value: (p) => p.risk },
    ]);
    downloadBlob(csv, `duriguard-${district}-${weather.start}_${weather.end}.csv`);
  };

  const districtName = meta.districts.find((d) => d.key === district)?.name;
  const weekly = weather?.resolution === 'weekly';
  const years = Array.from({ length: maxYear - minYear + 1 }, (_, i) => maxYear - i);

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-headline-xl">Trends &amp; history</h1>
          <p className="text-body-md text-on-surface-variant mt-1">Long-run weather patterns and the model’s daily risk level across the durian districts.</p>
          <p className="text-body-sm text-outline">Historical data from {formatDate(meta.date_min)} to {formatDate(meta.date_max)}. For recent days, use Risk Check (live NASA POWER data).</p>
        </div>
        <button type="button" className="btn-outline self-start md:self-auto" onClick={exportSeries} disabled={!weather}>
          <Icon name="download" size={18} className="text-primary" />Export time series (CSV)
        </button>
      </div>

      {/* ---------------- filters ---------------- */}
      <section className="card p-4 flex flex-wrap items-end gap-x-5 gap-y-4" aria-label="Filters">
        <div className="flex flex-col gap-1">
          <label htmlFor="t-district" className="text-label-md text-on-surface-variant">District</label>
          <select id="t-district" className="field" value={district} onChange={(e) => setDistrict(e.target.value)}>
            {meta.districts.map((d) => <option key={d.key} value={d.key}>{d.name} ({d.state})</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-label-md text-on-surface-variant" id="range-l">Date range</span>
          <div className="flex items-center gap-2" role="group" aria-labelledby="range-l">
            <input type="date" aria-label="Start date" className={`field ${rangeError ? '!border-error' : ''}`} value={start} min={meta.date_min} max={meta.date_max} onChange={(e) => { setStart(e.target.value); setQuick(null); }} />
            <span className="text-outline">to</span>
            <input type="date" aria-label="End date" className={`field ${rangeError ? '!border-error' : ''}`} value={end} min={meta.date_min} max={meta.date_max} onChange={(e) => { setEnd(e.target.value); setQuick(null); }} />
          </div>
        </div>
        <div className="seg" role="group" aria-label="Quick range">
          {QUICK.map((q) => <button key={q.key} type="button" className="seg-btn" aria-pressed={quick === q.key} onClick={() => applyQuick(q)}>{q.label}</button>)}
        </div>
        <div className="seg" role="group" aria-label="Metric">
          {METRICS.map((m) => (
            <button key={m.key} type="button" className="seg-btn flex items-center gap-1" aria-pressed={metricKey === m.key} onClick={() => setMetricKey(m.key)}>
              <Icon name={m.icon} size={14} />{m.label}
            </button>
          ))}
        </div>
        {weather && !wLoading && <span className="pill bg-secondary-container/40 text-secondary border-secondary-fixed-dim">{weather.points.length} {weekly ? 'weekly' : 'daily'} readings loaded</span>}
        {rangeError && <p role="alert" className="w-full text-body-sm text-error flex items-center gap-1"><Icon name="error" size={16} />{rangeError}</p>}
      </section>

      {/* ---------------- line chart (CH7) ---------------- */}
      <section className="card p-space-lg" aria-label="Time series">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-3 pr-28">
          <h2 className="text-headline-sm">{weekly ? 'Weekly average' : 'Daily'} {metric.title} ({metric.unit}), {districtName}</h2>
          {stats && (
            <span className="pill bg-secondary-container/40 text-secondary border-secondary-fixed-dim normal-case">
              {metricKey === 'rain' && !weekly ? `Total ${fmt(stats.sum)} mm · Max daily ${fmt(stats.max)} mm` : `Mean ${fmt(stats.mean)} ${metric.unit} · Min ${fmt(stats.min)} · Max ${fmt(stats.max)}`}
            </span>
          )}
        </div>
        {wError && <ErrorBanner message={wError.message} onRetry={() => setTick((t) => t + 1)} retrying={wLoading} title={wError.network ? 'Connection alert' : 'Could not load the time series'} />}
        {!wError && (wLoading && !weather ? (
          <Skeleton className="h-[380px]" />
        ) : weather && (
          <div className={`transition-opacity ${wLoading ? 'opacity-50' : ''}`} aria-busy={wLoading}>
            <LineChart key={`${weather.district}|${weather.start}|${weather.end}`} data={chartData} color={metric.color} unit={metric.unit} metricLabel={metric.label}
              ariaLabel={`${metric.label} for ${districtName} from ${formatDate(weather.start)} to ${formatDate(weather.end)}`} />
            <p className="flex items-center gap-3 text-label-sm text-outline mt-2 pl-[46px]">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: RISK_COLORS.Medium }} />Medium-risk day</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: RISK_COLORS.High }} />High-risk day</span>
              {weekly && <span>Long ranges are shown as weekly averages.</span>}
            </p>
          </div>
        ))}
      </section>

      {/* ---------------- risk calendar (CH8) ---------------- */}
      <section className="card p-space-lg" aria-label="Risk calendar">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="flex items-center gap-2 text-headline-sm"><Icon name="calendar_month" size={22} className="text-primary" />Risk calendar</h2>
            <p className="text-body-sm text-outline">Each square is one day, coloured by the model’s risk level for {districtName}. Click a day to open it in Risk Check.</p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="t-year" className="text-label-md text-on-surface-variant">Year</label>
            <select id="t-year" className="field" value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
          </div>
        </div>
        {cError && <ErrorBanner message={cError.message} onRetry={() => setTick((t) => t + 1)} retrying={cLoading} title={cError.network ? 'Connection alert' : 'Could not load the calendar'} />}
        {!cError && (cLoading && !cal ? <Skeleton className="h-[340px]" /> : (
          <div className={`transition-opacity ${cLoading ? 'opacity-50' : ''}`}>
            <Heatmap rows={MONTHS} cols={DAYS} cells={cells} colorFor={calendarColor} onCellClick={openDay} cellHeight={26} minCellWidth={24} labelWidth={40} colLabelHeight={22} labelSize={10}
              ariaLabel={`Daily risk level in ${year} for ${districtName}`} />
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-4 pt-4 border-t border-outline-variant text-label-md text-on-surface-variant">
          <span className="uppercase tracking-wider text-outline text-label-sm">Risk level</span>
          {['Low', 'Medium', 'High'].map((l) => <span key={l} className="flex items-center gap-1.5"><span className="w-4 h-4 rounded" style={{ background: riskFill(l) }} />{l}</span>)}
          <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded border border-dashed border-outline-variant" />No data</span>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter" aria-label="How to read this page">
        {[
          ['draw', 'Zoom in', 'Drag across the small strip under the line chart to zoom. Press Reset zoom to go back.'],
          ['ads_click', 'Open any day', 'Click a square in the calendar to run Risk Check for that district and date.'],
          ['info', 'What the colours mean', 'Colours show the model’s risk level for that day. They are not confirmed disease reports.'],
        ].map(([icon, t, body]) => (
          <div key={t} className="card p-4 flex items-start gap-3">
            <span className="w-10 h-10 rounded-lg bg-surface-container text-primary flex items-center justify-center shrink-0"><Icon name={icon} size={20} /></span>
            <div><h3 className="text-label-lg font-semibold">{t}</h3><p className="text-body-sm text-on-surface-variant">{body}</p></div>
          </div>
        ))}
      </section>
    </>
  );
}
