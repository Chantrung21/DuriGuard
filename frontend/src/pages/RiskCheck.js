import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { deletePrediction, exportPredictions, getFeatures, getPredictions, predict } from '../api';
import { useApp } from '../context';
import { DEBOUNCE_MS, DEFAULT_DISTRICT, MODE_ADVANCED, MODE_BASIC, SOURCE_LABELS } from '../constants';
import { fmt, formatDate, useDebounce, validateDate, validateParams } from '../utils';
import Icon from '../components/Icon';
import HistoryTable from '../components/HistoryTable';
import ParameterField from '../components/ParameterField';
import ResultCard, { DrySpellCard, ResultSkeleton } from '../components/ResultCard';
import { ErrorBanner, Skeleton } from '../components/Layout';

const typicalValues = (params) => Object.fromEntries(params.map((p) => [p.key, String(p.typical ?? 0)]));
const toStrings = (features, params) => Object.fromEntries(params.map((p) => [p.key, String(features[p.key] ?? '')]));

export default function RiskCheck() {
  const { meta, refreshKey, toast } = useApp();
  const [search] = useSearchParams();
  const params = meta.params;
  // Last date a user can pick: NASA live data when the backend has it, otherwise the end of the CSV.
  const maxDate = meta.date_max_live ?? meta.date_max;

  /* ---- form state (district/date can be pre-filled from Home or Trends: ?district=&date=) ---- */
  const qd = search.get('district');
  const qdate = search.get('date');
  const [mode, setMode] = useState(MODE_BASIC);
  const [district, setDistrict] = useState(() =>
    meta.districts.some((d) => d.key === qd) ? qd : (meta.districts.find((d) => d.key === DEFAULT_DISTRICT) || meta.districts[0]).key);
  const [date, setDate] = useState(() => (qdate && !validateDate(qdate, meta.date_min, maxDate) ? qdate : meta.date_max));
  const [values, setValues] = useState(() => typicalValues(params));
  const [showValues, setShowValues] = useState(false);

  /* ---- result state ---- */
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [lastBasic, setLastBasic] = useState(null);
  const [tick, setTick] = useState(0);
  const [saving, setSaving] = useState(false);

  /* ---- history ---- */
  const [history, setHistory] = useState([]);
  const [hLoading, setHLoading] = useState(true);
  const [hError, setHError] = useState(null);
  const [exporting, setExporting] = useState(false);

  const dateError = validateDate(date, meta.date_min, maxDate);
  const check = useMemo(() => validateParams(values, params), [values, params]);
  const debounced = useDebounce(values, DEBOUNCE_MS);
  const settling = mode === MODE_ADVANCED && debounced !== values;

  /* Basic: run automatically whenever district or date changes. */
  useEffect(() => {
    if (mode !== MODE_BASIC) return undefined;
    if (dateError) { setResult(null); setError(null); setLoading(false); return undefined; }   // never show an old result under an invalid date
    const ctrl = new AbortController();
    setLoading(true); setError(null);
    predict({ mode: 'basic', district, date, save: false }, { signal: ctrl.signal })
      .then((r) => { if (ctrl.signal.aborted) return; setResult(r); setLastBasic(r.features); })
      .catch((e) => { if (ctrl.signal.aborted || e.aborted) return; setError(e); setResult(null); })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, [mode, district, date, dateError, refreshKey, tick]);

  /* Advanced: validate first, then run 300 ms after the last change. Invalid values never reach the server. */
  useEffect(() => {
    if (mode !== MODE_ADVANCED) return undefined;
    const c = validateParams(debounced, params);
    if (!c.valid) { setLoading(false); return undefined; }
    const ctrl = new AbortController();
    setLoading(true); setError(null);
    predict({ mode: 'advanced', features: c.numbers, save: false }, { signal: ctrl.signal })
      .then((r) => { if (!ctrl.signal.aborted) setResult(r); })
      .catch((e) => { if (ctrl.signal.aborted || e.aborted) return; setError(e); setResult(null); })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, [mode, debounced, params, refreshKey, tick]);

  const loadHistory = useCallback(async () => {
    setHLoading(true); setHError(null);
    try { setHistory(await getPredictions()); } catch (e) { setHError(e.message); } finally { setHLoading(false); }
  }, []);
  useEffect(() => { loadHistory(); }, [loadHistory, refreshKey]);

  /* ---- actions ---- */
  const switchMode = (m) => { if (m !== mode) { setMode(m); setResult(null); setError(null); } };
  const setValue = (key, v) => setValues((cur) => ({ ...cur, [key]: v }));

  const copyFromBasic = async () => {
    try {
      const features = lastBasic || (await getFeatures(district, date)).features;
      setValues(toStrings(features, params));
      toast('Weather values copied into the form.', { type: 'info', title: 'Values copied' });
    } catch (e) { toast(e.message, { type: 'error', title: 'Could not copy values' }); }
  };

  const canSave = !!result && !loading && !settling && !error && !saving && (mode === MODE_BASIC ? !dateError : check.valid);
  const save = async () => {
    setSaving(true);
    try {
      const body = mode === MODE_BASIC ? { mode, district, date, save: true } : { mode, features: check.numbers, save: true };
      await predict(body);
      const name = mode === MODE_BASIC ? meta.districts.find((d) => d.key === district)?.name : 'custom values';
      toast(`Prediction recorded for ${name}`, { title: 'Saved to history' });
      loadHistory();
    } catch (e) { toast(e.message, { type: 'error', title: 'Could not save' }); } finally { setSaving(false); }
  };

  const loadFromHistory = (r) => {
    if (r.mode === 'basic' && r.district) { setMode(MODE_BASIC); setDistrict(r.district); setDate(r.date); }
    else { setMode(MODE_ADVANCED); setValues(toStrings(r.features, params)); }
    setResult(null); setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast('Values loaded into the form.', { type: 'info', title: 'Loaded from history' });
  };
  const removeFromHistory = async (r) => {
    try { await deletePrediction(r.id); setHistory((h) => h.filter((x) => x.id !== r.id)); toast('Prediction deleted.', { type: 'info', title: 'Deleted' }); }
    catch (e) { toast(e.message, { type: 'error', title: 'Could not delete' }); loadHistory(); }
  };
  const exportCsv = async () => {
    setExporting(true);
    try { await exportPredictions(); } catch (e) { toast(e.message, { type: 'error', title: 'Export failed' }); } finally { setExporting(false); }
  };

  /* ---- render ---- */
  const title = mode === MODE_ADVANCED ? 'Disease risk for these values' : `Disease risk on ${formatDate(result?.date || date)}`;
  const errorEntries = Object.entries(check.errors);
  const busy = loading || settling;

  let right;
  if (mode === MODE_BASIC && dateError) {
    right = (
      <div className="lg:col-span-8 border-2 border-dashed border-outline-variant bg-surface-container-low/60 rounded-xl p-8 flex flex-col items-center justify-center text-center gap-4 min-h-[320px]">
        <span className="w-14 h-14 rounded-xl bg-error-container text-error flex items-center justify-center"><Icon name="event_busy" size={30} /></span>
        <h2 className="text-headline-md">Choose a valid date to see results.</h2>
        <p className="text-body-md text-on-surface-variant max-w-md">{dateError}</p>
      </div>
    );
  } else if (mode === MODE_ADVANCED && !check.valid) {
    right = (
      <div className="lg:col-span-8 border-2 border-dashed border-outline-variant bg-surface-container-low/60 rounded-xl p-8 flex flex-col items-center justify-center text-center gap-4 min-h-[320px]">
        <span className="w-14 h-14 rounded-xl bg-error-container text-error flex items-center justify-center"><Icon name="rule" size={30} /></span>
        <h2 className="text-headline-md">Fix the highlighted fields to see results.</h2>
        <p className="text-body-md text-on-surface-variant max-w-md">Results pause while a value is invalid. Correct the fields on the left and they will update again.</p>
        <ul className="w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded-lg p-4 text-left text-body-sm flex flex-col gap-2">
          <li className="text-label-sm text-outline uppercase tracking-wider">Required corrections ({errorEntries.length})</li>
          {errorEntries.map(([k, msg]) => (
            <li key={k} className="flex items-start gap-2 text-on-surface"><Icon name="close" size={16} className="text-error mt-0.5" /><span><strong>{params.find((p) => p.key === k)?.label}:</strong> {msg}</span></li>
          ))}
        </ul>
      </div>
    );
  } else if (result) {
    right = <div className="lg:col-span-8 flex flex-col gap-gutter"><ResultCard result={result} title={title} loading={busy} /><DrySpellCard dry={result.dry} loading={busy} /></div>;
  } else if (error) {
    right = (
      <div className="lg:col-span-8 card p-8 flex flex-col items-center justify-center text-center gap-3 min-h-[320px]">
        <span className="w-14 h-14 rounded-full bg-surface-container text-outline flex items-center justify-center"><Icon name={error.network ? 'cloud_off' : 'search_off'} size={30} /></span>
        <h2 className="text-headline-md">{error.network ? 'No result while offline' : 'No result for this selection'}</h2>
        <p className="text-body-md text-outline max-w-md">{error.network ? 'Results will appear as soon as the connection is back.' : 'Try another district or date, or switch to Advanced mode and enter the values yourself.'}</p>
      </div>
    );
  } else {
    right = <div className="lg:col-span-8 flex flex-col gap-gutter"><ResultSkeleton /><Skeleton className="h-52 !rounded-xl" /></div>;
  }

  const sourceKey = mode === MODE_ADVANCED ? 'manual' : result?.source;

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-outline-variant pb-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-headline-xl">Risk Check</h1>
            {error?.network && <span className="pill bg-error-container text-on-error-container border-error/40"><Icon name="cloud_off" size={14} />Offline</span>}
          </div>
          <p className="text-body-md text-on-surface-variant mt-1">Check the disease risk and dry-spell outlook for your orchard from recent weather.</p>
        </div>
        <div className="seg self-start md:self-auto" role="group" aria-label="Input mode">
          <button type="button" className="seg-btn !px-4 !py-1.5 flex items-center gap-1.5" aria-pressed={mode === MODE_BASIC} onClick={() => switchMode(MODE_BASIC)}><Icon name="tune" size={16} />Basic</button>
          <button type="button" className="seg-btn !px-4 !py-1.5 flex items-center gap-1.5" aria-pressed={mode === MODE_ADVANCED} onClick={() => switchMode(MODE_ADVANCED)}><Icon name="science" size={16} />Advanced</button>
        </div>
      </div>

      {error && <ErrorBanner message={error.message} onRetry={() => setTick((t) => t + 1)} retrying={loading} title={error.network ? 'Connection alert' : 'Could not get a result'} time={new Date().toLocaleTimeString('en-GB')} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter items-start">
        {/* ---------------- form ---------------- */}
        <section className="lg:col-span-4 card p-space-lg flex flex-col gap-4 lg:sticky lg:top-24" aria-label="Inputs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-headline-sm"><Icon name={mode === MODE_BASIC ? 'forest' : 'thermostat'} size={22} className="text-primary" />{mode === MODE_BASIC ? 'Your orchard' : 'Weather values'}</h2>
            {sourceKey && <span className="pill bg-primary-fixed/40 text-on-primary-fixed-variant border-primary-fixed-dim">{mode === MODE_ADVANCED ? 'Source: manual' : `Source: ${SOURCE_LABELS[sourceKey]}`}</span>}
          </div>

          {mode === MODE_BASIC ? (
            <>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="district" className="text-label-md font-medium text-on-surface-variant">District</label>
                <select id="district" className="field" value={district} onChange={(e) => setDistrict(e.target.value)}>
                  {meta.districts.map((d) => <option key={d.key} value={d.key}>{d.name} ({d.state})</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="date" className="text-label-md font-medium text-on-surface-variant">Evaluation date</label>
                  <button type="button" className="text-label-sm text-primary hover:underline" onClick={() => setDate(maxDate)}>Use latest</button>
                </div>
                <input id="date" type="date" className={`field ${dateError ? '!border-error' : ''}`} value={date} min={meta.date_min} max={maxDate}
                  onChange={(e) => setDate(e.target.value)} aria-invalid={!!dateError} aria-describedby="date-help" />
                <p id="date-help" role={dateError ? 'alert' : undefined} className={`text-body-sm flex items-start gap-1 ${dateError ? 'text-error' : 'text-outline'}`}>
                  <Icon name={dateError ? 'error' : 'info'} size={14} className="mt-0.5" />
                  {dateError || (maxDate > meta.date_max
                    ? `Pick any date from ${formatDate(meta.date_min)} up to ${formatDate(maxDate)}. Dates after ${formatDate(meta.date_max)} use live NASA POWER data.`
                    : `Pick any date from ${formatDate(meta.date_min)} up to ${formatDate(maxDate)}.`)}
                </p>
              </div>
              <div className="rounded-lg border border-outline-variant bg-surface-container-low/60">
                <button type="button" className="w-full flex items-center justify-between px-3 py-2.5 text-label-lg" aria-expanded={showValues} onClick={() => setShowValues((s) => !s)}>
                  <span className="flex items-center gap-2">Weather values used <span className="px-1.5 rounded-full bg-surface-container-high text-label-sm">{params.length}</span></span>
                  <Icon name={showValues ? 'expand_less' : 'expand_more'} size={20} />
                </button>
                {showValues && (
                  <dl className="px-3 pb-3 grid grid-cols-2 gap-x-3 gap-y-2 text-body-sm">
                    {params.map((p) => (
                      <div key={p.key} className="border-t border-outline-variant/60 pt-1.5">
                        <dt className="text-outline">{p.label}</dt>
                        <dd className="font-semibold">{result?.features ? `${fmt(result.features[p.key])} ${p.unit}` : '…'}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            </>
          ) : (
            <>
              <button type="button" onClick={copyFromBasic} className="self-start flex items-center gap-1.5 text-label-md text-primary hover:underline">
                <Icon name="content_copy" size={16} />Copy values from last Basic result
              </button>
              <div className="flex flex-col gap-3 border-t border-outline-variant pt-4">
                {params.map((p) => (
                  <ParameterField key={p.key} param={p} value={values[p.key]} onChange={setValue} error={check.errors[p.key]} warning={check.warnings[p.key]} />
                ))}
              </div>
            </>
          )}

          <p className="flex items-start gap-2 rounded-lg bg-secondary-container/25 border border-secondary-fixed-dim/60 px-3 py-2 text-body-sm text-on-secondary-fixed-variant">
            <Icon name="autorenew" size={16} className={`mt-0.5 ${busy ? 'animate-spin' : ''}`} />
            {mode === MODE_BASIC ? 'Results update automatically when you change the district or date.' : 'Change any value to test a what-if. Results update after a short pause.'}
          </p>

          <div className="flex items-center gap-2">
            {mode === MODE_ADVANCED && <button type="button" className="btn-outline flex-1" onClick={() => setValues(typicalValues(params))}><Icon name="restart_alt" size={18} />Reset</button>}
            <button type="button" className="btn-primary flex-1" disabled={!canSave} onClick={save}><Icon name="save" size={18} />{saving ? 'Saving…' : 'Save result'}</button>
          </div>
          {mode === MODE_ADVANCED && errorEntries.length > 0 && <p className="text-label-md text-error flex items-center gap-1 -mt-2"><Icon name="cancel" size={14} />{errorEntries.length} blocking {errorEntries.length === 1 ? 'error' : 'errors'}</p>}
        </section>

        {right}
      </div>

      <HistoryTable items={history} loading={hLoading} error={hError} onRetry={loadHistory} onLoad={loadFromHistory} onDelete={removeFromHistory} onExport={exportCsv} exporting={exporting} />
    </>
  );
}