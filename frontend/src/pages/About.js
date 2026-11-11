import { useCallback, useEffect, useMemo, useState } from 'react';
import { interpolateRgb } from 'd3';
import { getModelInfo } from '../api';
import { useApp } from '../context';
import BarChart from '../charts/BarChart';
import Heatmap from '../charts/Heatmap';
import Icon from '../components/Icon';
import { ErrorBanner, Skeleton } from '../components/Layout';
import { pct } from '../utils';

const blue = interpolateRgb('#eef3fc', '#1d4ed8');
const confColor = (c) => blue(Math.pow(c.pct, 0.75));
const confText = (c) => (c.pct > 0.5 ? '#ffffff' : '#121d26');

const LIMITS = [
  ['rule', 'Rule-based disease labels', 'Labels come from a weather-threshold rule built from the literature, because no field outbreak records were available. High scores show the model learned the rule, not that outbreaks are predicted.'],
  ['trending_flat', 'Dry-spell model is weak', 'Its error is almost the same as simply guessing the average, and its estimates never come near the 15-day flowering threshold. Use it as a reference only.'],
  ['notification_important', 'High-risk days can be missed ahead of time', 'In seven-day-ahead tests only about 29–37% of High-risk days were caught, so a quiet forecast is not a guarantee.'],
  ['grid_on', 'Coarse weather grid', 'NASA POWER cells are about 55 km × 70 km (0.5° × 0.625°). Raub and Lipis share one cell, and so do Kluang and Batu Pahat, and local hillside rain can be missed.'],
  ['agriculture', 'Not yet tested in real orchards', 'The models were tested on historical weather data only, not on live commercial orchards in Pahang or Johor.'],
];

function Section({ title, sub, children }) {
  return (
    <section className="flex flex-col gap-3">
      <div><h2 className="text-headline-md">{title}</h2>{sub && <p className="text-body-sm text-outline">{sub}</p>}</div>
      {children}
    </section>
  );
}

export default function About() {
  const { refreshKey } = useApp();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [which, setWhich] = useState('model1');

  useEffect(() => {
    let alive = true;
    setLoading(true); setError(null);
    getModelInfo().then((r) => alive && setInfo(r)).catch((e) => alive && setError(e)).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [refreshKey, tick]);
  const retry = useCallback(() => setTick((t) => t + 1), []);

  const model1 = info?.model1;
  const conf = model1?.confusion;
  const labels = model1?.labels || [];
  const metrics = model1?.metrics || { accuracy: model1?.accuracy, macro_f1: model1?.macro_f1, macro_precision: model1?.macro_precision };

  const cells = useMemo(() => {
    if (!conf || !labels.length) return [];
    const out = [];
    conf.forEach((row, i) => {
      const total = row.reduce((a, b) => a + b, 0);
      row.forEach((n, j) => {
        const p = total ? n / total : 0;
        out.push({
          row: i, col: j, pct: p, text: n.toLocaleString('en-MY'), sub: pct(p, 1),
          tip: `Actual ${labels[i]} → Predicted ${labels[j]}<br/><b>${n.toLocaleString('en-MY')} days</b> (${pct(p, 1)} of actual ${labels[i]})`
        });
      });
    });
    return out;
  }, [conf, labels]);

  const imp = info?.[which]?.importance;
  const impItems = useMemo(() => {
    if (!imp) return [];
    const color = which === 'model1' ? '#1f6f4a' : '#35647c';
    return imp.map((f) => ({
      key: f.name || f.key, label: f.name || f.label, value: f.value, valueText: pct(f.value, 1), color, valueColor: color,
      tip: `<b>${f.name || f.label}</b><br/>${pct(f.value, 1)} relative importance`
    }));
  }, [imp, which]);
  const impMax = useMemo(() => (impItems.length ? Math.max(...impItems.map((f) => f.value)) * 1.15 : 1), [impItems]);

  return (
    <>
      <section className="card p-space-lg md:p-space-xl relative overflow-hidden">
        <span className="pill bg-secondary-container/40 text-secondary border-secondary-fixed-dim uppercase mb-4"><Icon name="science" size={14} />Methods and model transparency</span>
        <h1 className="text-headline-xl mb-2">About DuriGuard</h1>
        <h2 className="text-headline-sm text-primary mb-2">What is DuriGuard?</h2>
        <p className="text-body-lg text-on-surface-variant max-w-3xl">
          DuriGuard is a weather-based decision-support tool for durian growers and agricultural officers in Pahang and Johor. It combines past weather patterns with machine-learning models to turn rain, humidity, wind and temperature into a clear disease-risk level and a dry-spell outlook.
        </p>
        <Icon name="psychology" className="hidden md:block absolute -right-4 -bottom-6 text-primary-container/10" size={190} />
      </section>

      <Section title="Data sources" sub="Public weather data for the Peninsular Malaysia durian belt.">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter">
          <article className="card p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between"><h3 className="flex items-center gap-2 text-headline-sm"><Icon name="satellite_alt" className="text-primary" />NASA POWER</h3><span className="pill bg-surface-container text-on-surface-variant border-outline-variant">0.5° × 0.625° grid</span></div>
            <p className="text-body-md text-on-surface-variant">Daily rainfall, relative humidity, wind speed and temperature for the six durian districts (Raub &amp; Lipis, Bentong, Jerantut, Kluang &amp; Batu Pahat, Segamat and Muar), from 2015 to 2025 (training data to 25 December 2025).</p>
            <div className="flex flex-wrap gap-2">{['Rainfall (mm)', 'Humidity (%)', 'Wind (m/s)', 'Temperature (°C)'].map((t) => <span key={t} className="px-2 py-0.5 rounded bg-surface-container-high text-label-sm text-on-surface-variant">{t}</span>)}</div>
          </article>
          <article className="card p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between"><h3 className="flex items-center gap-2 text-headline-sm"><Icon name="waves" className="text-primary" />NOAA ONI (ENSO)</h3><span className="pill bg-surface-container text-on-surface-variant border-outline-variant">Monthly, lagged 1 month</span></div>
            <p className="text-body-md text-on-surface-variant">The NINO3.4 sea-surface temperature anomaly shows El Niño and La Niña phases. It was used in the data analysis and extra experiments, but it is not an input you enter in this app.</p>
            <div className="flex flex-wrap gap-2">{['La Niña = wetter', 'El Niño = drier', 'One-month lag'].map((t) => <span key={t} className="px-2 py-0.5 rounded bg-surface-container-high text-label-sm text-on-surface-variant">{t}</span>)}</div>
          </article>
        </div>
      </Section>

      <Section title="How the two models work" sub="Two machine-learning models, each with its own job.">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter">
          <article className="card p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between"><h3 className="flex items-center gap-2 text-headline-sm"><Icon name="shield" className="text-primary" />Disease risk model</h3><span className="pill bg-primary-fixed/40 text-on-primary-fixed-variant border-primary-fixed-dim">Main model</span></div>
            <p className="text-body-md text-on-surface-variant">Rates root-rot disease risk as Low, Medium or High from 7-day rainfall, 7-day humidity, wind and today’s rain. It is a Gradient Boosting classifier trained on 2015–2023 and tested on 2024–2025, and it targets conditions that favour <em>Phytophthora palmivora</em>.</p>
            <ol className="flex flex-wrap items-center gap-2 text-label-md bg-surface-container-low border border-outline-variant rounded-lg p-3">
              {['Weather inputs', '7-day summaries', 'Gradient Boosting', 'Low / Medium / High'].map((s, i, a) => (
                <li key={s} className="flex items-center gap-2"><span className={`px-2.5 py-1 rounded-lg border ${i === a.length - 1 ? 'bg-primary-container text-on-primary border-primary-container' : 'bg-surface-container-lowest border-outline-variant'}`}>{s}</span>{i < a.length - 1 && <Icon name="arrow_forward" size={16} className="text-outline" />}</li>
              ))}
            </ol>
          </article>
          <article className="card p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between"><h3 className="flex items-center gap-2 text-headline-sm"><Icon name="light_mode" className="text-tertiary-container" />Dry-spell model</h3><span className="pill bg-surface-container text-on-surface-variant border-outline-variant">Reference only</span></div>
            <p className="text-body-md text-on-surface-variant">A Ridge Regression that estimates how many dry days in a row (under 1 mm of rain) there may be 7 days ahead. It is a weak indicator, only slightly better than guessing the average.</p>
            <div className="grid grid-cols-3 gap-2 text-body-sm">
              {[['Irrigation timing', 'Plan watering during dry runs.'], ['Flowering care', 'Watch for stress at 7 or more dry days.'], ['Spray planning', 'Avoid spraying right before rain.']].map(([t, b]) => (
                <div key={t} className="border border-outline-variant rounded-lg p-2.5"><p className="font-semibold text-label-md">{t}</p><p className="text-outline">{b}</p></div>
              ))}
            </div>
          </article>
        </div>
      </Section>

      <Section title="Model performance" sub={info ? `Results on unseen test data from ${info.test_period || '2024–2025'} (trained on 2015–2023).` : 'Results on held-out test data.'}>
        {error && <ErrorBanner message={error.message} onRetry={retry} retrying={loading} title={error.network ? 'Connection alert' : 'Could not load model results'} />}
        {!error && !info && <div className="grid md:grid-cols-2 gap-gutter"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>}
        {info && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter">
            <article className="card p-5 flex flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-headline-sm">Disease risk model</h3>
                  <p className="text-body-sm text-outline">Confusion matrix: what the model predicted compared with the true label.</p>
                </div>
                <span className="pill bg-primary-fixed/30 text-on-primary-fixed-variant">{model1?.name || 'Gradient Boosting'}</span>
              </div>
              <Heatmap rows={labels.map((l) => `Actual ${l}`)} cols={labels.map((l) => `Predicted ${l}`)} cells={cells} colorFor={confColor} textColorFor={confText}
                cellHeight={78} minCellWidth={84} labelWidth={96} colLabelHeight={28} gap={6} labelSize={11} textSize={18} subSize={12} ariaLabel={`Confusion matrix for ${model1?.name || 'Disease Risk Model'}`} />
              <p className="text-body-sm text-outline border-t border-outline-variant pt-3 flex flex-wrap gap-x-5 gap-y-1">
                <span>Accuracy: <strong className="text-on-surface">{metrics?.accuracy != null ? pct(metrics.accuracy, 1) : '–'}</strong></span>
                <span>Macro F1: <strong className="text-on-surface">{metrics?.macro_f1 != null ? Number(metrics.macro_f1).toFixed(2) : '–'}</strong></span>
                <span>Macro precision: <strong className="text-on-surface">{metrics?.macro_precision != null ? pct(metrics.macro_precision, 1) : '–'}</strong></span>
              </p>
            </article>
            <article className="card p-5 flex flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><h3 className="text-headline-sm">What matters most</h3><p className="text-body-sm text-outline">Share of each input in the model’s decisions (permutation importance on the test data).</p></div>
                <div className="seg" role="group" aria-label="Model">
                  <button type="button" className="seg-btn" aria-pressed={which === 'model1'} onClick={() => setWhich('model1')}>Disease risk</button>
                  <button type="button" className="seg-btn" aria-pressed={which === 'model2'} onClick={() => setWhich('model2')}>Dry spell</button>
                </div>
              </div>
              <BarChart items={impItems} max={impMax} rowHeight={48} ariaLabel="Feature importance" />
            </article>
          </div>
        )}
        <div className="card p-5 bg-secondary-container/20">
          <h3 className="flex items-center gap-2 text-headline-sm mb-2"><Icon name="fact_check" className="text-secondary" />How to read these scores</h3>
          <ul className="grid grid-cols-1 md:grid-cols-3 gap-4 text-body-sm text-on-surface-variant">
            <li><strong className="text-on-surface">Disease risk, same day.</strong> Random Forest and Gradient Boosting score about 0.998–0.999 because the labels are built from the same weather inputs. This shows the inputs are enough to learn the rule. It does not prove disease can be forecast.</li>
            <li><strong className="text-on-surface">Seven days ahead.</strong> Accuracy is 0.58–0.60 against 0.49 for “tomorrow looks like today”, but only 29–37% of High-risk days are caught.</li>
            <li><strong className="text-on-surface">Dry spell.</strong> Ridge error (RMSE 0.953) is barely below the plain average (0.962), so treat it as a guide.</li>
          </ul>
        </div>
      </Section>

      <section className="rounded-xl border border-tertiary-fixed-dim bg-tertiary-fixed/25 p-5 md:p-6" aria-labelledby="limits-h">
        <h2 id="limits-h" className="flex items-center gap-2 text-headline-sm text-tertiary mb-1"><Icon name="warning" className="text-tertiary-container" />Known limitations</h2>
        <p className="text-body-sm text-tertiary mb-4">Please keep these in mind before acting on a result. DuriGuard supports decisions but does not replace advice from an agricultural officer.</p>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
          {LIMITS.map(([icon, t, body]) => (
            <li key={t} className="flex items-start gap-3"><Icon name={icon} size={20} className="text-tertiary-container mt-0.5" /><div><h3 className="text-label-lg font-semibold text-on-tertiary-fixed-variant">{t}</h3><p className="text-body-sm text-on-surface-variant">{body}</p></div></li>
          ))}
        </ul>
      </section>
    </>
  );
}