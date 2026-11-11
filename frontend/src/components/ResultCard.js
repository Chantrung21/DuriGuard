import ThresholdScale from '../charts/ThresholdScale';
import DryProgress from '../charts/DryProgress';
import { plural } from '../utils';
import { Skeleton } from './Layout';
import Icon from './Icon';
import RiskBadge from './RiskBadge';

const BANNER = {
  Low: 'bg-secondary-container/30 border-secondary text-on-secondary-fixed-variant',
  Medium: 'bg-surface-container-low border-tertiary-container text-on-surface',
  High: 'bg-error-container/60 border-error text-on-error-container',
};

export function ResultSkeleton() {
  return (
    <div className="card p-space-lg flex flex-col gap-5" aria-busy="true" aria-label="Calculating risk">
      <div className="flex justify-between"><Skeleton className="h-7 w-48" /><Skeleton className="h-8 w-24 !rounded-full" /></div>
      <Skeleton className="h-20 w-full" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
    </div>
  );
}

/** Disease card: badge, closeness line, explanation, advice and threshold bars. No probabilities (plain outcome for farmers). */
export default function ResultCard({ result, title = 'Disease risk today', loading = false }) {
  const { risk, factors, warnings = [] } = result;
  return (
    <section className={`card p-space-lg flex flex-col gap-5 transition-opacity ${loading ? 'opacity-60' : ''}`} aria-busy={loading} aria-label="Disease risk result">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-headline-md">{title}</h2>
          <p className="text-body-sm text-outline">Target disease: Phytophthora root rot (P. palmivora)</p>
        </div>
        <RiskBadge level={risk.label} size="lg" />
      </div>

      {risk.closeness && (
        <p className="flex items-center gap-2 text-label-lg font-semibold text-on-surface">
          <Icon name="speed" size={18} className="text-primary" />{risk.closeness}
        </p>
      )}

      <div className={`flex items-start gap-3 rounded-lg border-l-4 px-4 py-3 ${BANNER[risk.label]}`}>
        <Icon name={risk.label === 'High' ? 'warning' : 'info'} size={20} className="mt-0.5 shrink-0" />
        <p className="text-body-md">{risk.explanation}</p>
      </div>

      {warnings.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-lg bg-tertiary-fixed/30 border border-tertiary-fixed-dim px-3 py-2 text-body-sm text-on-tertiary-fixed-variant">
          {warnings.map((w) => <li key={w} className="flex items-start gap-1.5"><Icon name="warning" size={14} className="mt-0.5" />{w}</li>)}
        </ul>
      )}

      {risk.advice?.length > 0 && (
        <div>
          <h3 className="text-label-sm text-outline mb-2 uppercase tracking-wider">What you can do</h3>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {risk.advice.map((a) => (
              <li key={a} className="flex items-start gap-2 bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2.5 text-body-md">
                <Icon name="check_circle" size={18} className="text-primary mt-0.5 shrink-0" />{a}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="border-t border-outline-variant pt-5">
        <h3 className="text-label-lg font-semibold">How close are conditions to the high-risk level?</h3>
        <p className="text-body-sm text-outline mb-1">Each bar is a % of the high-risk level (p75 of 2015–2023 data). High needs at least 2 of the 3 bars past 100%.</p>
        <ThresholdScale factors={factors} />
      </div>
    </section>
  );
}

/** Dry-spell card: progress bar (CH6) with Model 2 estimate, flagged as reference only. */
export function DrySpellCard({ dry, loading = false }) {
  return (
    <section className={`card p-space-lg flex flex-col gap-4 transition-opacity ${loading ? 'opacity-60' : ''}`} aria-busy={loading} aria-label="Dry spell result">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-headline-sm"><Icon name="light_mode" size={22} className="text-tertiary-container" />Dry spell</h2>
        <span className="pill bg-tertiary-fixed/50 text-tertiary border-tertiary-fixed-dim" title="This model is weak. Use it as a guide only.">
          <Icon name="warning" size={14} />{dry.reliability === 'low' ? 'Low reliability' : 'Reference only'}
        </span>
      </div>
      <p className="text-body-sm text-outline">Days in a row with under 1 mm of rain. This matters for flowering stress.</p>
      <DryProgress current={dry.current} estimate={dry.estimate} />
      <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-body-sm">
        <div className="bg-surface-container-low rounded-lg px-3 py-2"><dt className="text-outline">Now</dt><dd className="text-label-lg font-semibold">{plural(dry.current, 'dry day', 'dry days')}</dd></div>
        <div className="bg-surface-container-low rounded-lg px-3 py-2"><dt className="text-outline">If it stays dry</dt><dd className="text-label-lg font-semibold">{plural(dry.if_no_rain, 'dry day', 'dry days')} in 7 days</dd></div>
        <div className="bg-surface-container-low rounded-lg px-3 py-2"><dt className="text-outline">Model estimate</dt><dd className="text-label-lg font-semibold">{plural(dry.estimate, 'dry day', 'dry days')} in 7 days</dd></div>
      </dl>
      {dry.estimate < dry.current && (
        <p className="flex items-center gap-1.5 text-body-sm text-secondary"><Icon name="water_drop" size={16} />Rain would reset the count.</p>
      )}
    </section>
  );
}