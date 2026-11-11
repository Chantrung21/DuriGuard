import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getOverview } from '../api';
import { useApp } from '../context';
import { RISK_COLORS } from '../constants';
import { fmt, formatDate, parseIso } from '../utils';
import LineChart from '../charts/LineChart';
import Icon from '../components/Icon';
import RiskBadge from '../components/RiskBadge';
import { ErrorBanner, Skeleton } from '../components/Layout';

const CARD_BORDER = { Low: 'hover:border-secondary', Medium: 'hover:border-tertiary-container', High: 'border-error/40 hover:border-error' };

function DistrictCard({ d, date, onOpen }) {
  const data = useMemo(() => d.rain14.map((r) => ({ date: parseIso(r.date), value: r.mm })), [d.rain14]);
  return (
    <article
      className={`card p-5 flex flex-col gap-4 cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-md ${CARD_BORDER[d.risk]}`}
      onClick={onOpen}
    >
      <header className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-headline-sm">
            <Link to={`/risk-check?district=${d.key}&date=${date}`} className="hover:underline focus-visible:underline" onClick={(e) => e.stopPropagation()}>{d.name}</Link>
          </h3>
          <p className="text-body-sm text-outline">{d.state}</p>
        </div>
        <RiskBadge level={d.risk} suffix=" RISK" />
      </header>
      <div className="flex items-center justify-between bg-secondary-container/25 border border-secondary-fixed-dim/60 rounded-lg px-3 py-2.5">
        <span className="text-body-sm text-on-surface-variant">Dry spell tracker</span>
        <span className="text-label-lg font-semibold text-secondary">Dry days in a row: {d.dry_days}</span>
      </div>
      <div className="border-t border-outline-variant pt-3">
        <div className="flex items-center justify-between text-body-sm mb-1">
          <span className="text-on-surface-variant">Rainfall, last 14 days</span>
          <span className={`font-semibold ${d.risk === 'High' ? 'text-error' : ''}`}>Total: {fmt(d.cumulative_mm)} mm</span>
        </div>
        <LineChart variant="spark" data={data} color={RISK_COLORS[d.risk]} unit="mm" ariaLabel={`Rainfall in ${d.name} over the last 14 days`} />
      </div>
    </article>
  );
}

export default function Home() {
  const { refreshKey } = useApp();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true); setError(null);
    // No date: the backend uses the newest available day (NASA live), and falls back to the CSV if NASA is down.
    getOverview()
      .then((r) => alive && setData(r))
      .catch((e) => alive && setError(e))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [refreshKey, tick]);

  const retry = useCallback(() => setTick((t) => t + 1), []);
  const high = data?.districts.filter((d) => d.risk === 'High').map((d) => d.name) ?? [];
  const joinNames = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0]);

  return (
    <>
      <section className="pt-4 md:pt-8 pb-2 flex flex-col items-start gap-5 max-w-3xl">
        <span className="pill bg-primary-fixed/50 text-on-primary-fixed-variant border-primary-fixed-dim uppercase">
          <span className="w-1.5 h-1.5 rounded-full bg-primary" />Early warning · Peninsular Malaysia
        </span>
        <h1 className="text-headline-xl md:text-[44px] md:leading-[52px] tracking-tight font-semibold">Know your durian orchard’s disease risk before it spreads</h1>
        <p className="text-body-lg text-on-surface-variant">Weather-based early warning for Pahang and Johor.</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Link to="/risk-check" className="btn-primary !px-6 !py-3 text-label-lg"><span>Check your orchard’s risk</span><Icon name="arrow_forward" size={20} /></Link>
          <span className="flex items-center gap-1.5 text-body-sm text-on-surface-variant"><Icon name="verified_user" size={16} className="text-primary" />Root rot risk model</span>
          <span className="flex items-center gap-1.5 text-body-sm text-on-surface-variant"><Icon name="water_drop" size={16} className="text-primary" />Dry-spell tracking</span>
        </div>
      </section>

      <section aria-labelledby="districts-h" className="flex flex-col gap-4 mt-6">
        <div className="flex items-end justify-between border-b border-outline-variant pb-4 gap-3">
          <div>
            <h2 id="districts-h" className="text-headline-lg">Conditions by district</h2>
            <p className="text-body-sm text-outline">Disease risk level and dry days for the six durian districts. Click a card to open it in Risk Check.</p>
          </div>
          <div className="flex items-center gap-2 text-body-sm text-on-surface-variant shrink-0">
            <span className="hidden sm:inline">Data as of <strong className="text-on-surface">{data ? formatDate(data.date) : '…'}</strong>{data && <> · {data.source === 'nasa' ? 'NASA POWER (live)' : 'Historical dataset'}</>}</span>
            <button type="button" onClick={retry} className="btn-outline !p-2" aria-label="Reload district data" disabled={loading}>
              <Icon name="refresh" size={18} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {error && <ErrorBanner message={error.message} onRetry={retry} retrying={loading} title={error.network ? 'Connection alert' : 'Could not load districts'} />}
        {data?.fallback && (
          <p className="flex items-center gap-2 rounded-lg bg-tertiary-fixed/30 border border-tertiary-fixed-dim px-3 py-2 text-body-sm text-on-tertiary-fixed-variant">
            <Icon name="warning" size={16} />Live NASA data is not available, so these cards show the last day in the dataset ({formatDate(data.date)}).
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter" aria-busy={loading}>
          {data
            ? data.districts.map((d) => <DistrictCard key={d.key} d={d} date={data.date} onOpen={() => navigate(`/risk-check?district=${d.key}&date=${data.date}`)} />)
            : !error && [0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-72 !rounded-xl" />)}
        </div>

        {data && (
          <aside className="card bg-secondary-container/20 p-5 flex flex-col md:flex-row md:items-center gap-4 justify-between">
            <div className="flex items-start gap-4">
              <span className="w-11 h-11 shrink-0 rounded-lg bg-surface-container-lowest border border-outline-variant flex items-center justify-center text-primary"><Icon name="tips_and_updates" size={24} /></span>
              <div>
                <h3 className="text-headline-sm">Field advisory note</h3>
                <p className="text-body-md text-on-surface-variant max-w-3xl">
                  {high.length
                    ? `${joinNames(high)} ${high.length > 1 ? 'are' : 'is'} at high risk. Inspect root flares and trunk collars for gummy ooze (patch canker) and check drainage around the trees.`
                    : 'No district is at high risk right now. Keep inspecting trees weekly in wet weather and keep drains clear.'}
                </p>
              </div>
            </div>
            <Link to="/about" className="btn-outline whitespace-nowrap"><Icon name="menu_book" size={18} />How it works</Link>
          </aside>
        )}
      </section>
    </>
  );
}