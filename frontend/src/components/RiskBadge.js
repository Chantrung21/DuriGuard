import { RISK_COLORS } from '../constants';

const STYLES = {
  Low: 'bg-secondary-container/40 text-secondary border-secondary-fixed-dim',
  Medium: 'bg-tertiary-fixed/60 text-tertiary border-tertiary-fixed-dim',
  High: 'bg-error-container text-on-error-container border-error/40',
};

/** Coloured Low / Medium / High badge used everywhere. `size="lg"` is the big result badge. */
export default function RiskBadge({ level, size = 'sm', suffix = '' }) {
  if (!STYLES[level]) return <span className="text-outline">–</span>;
  const big = size === 'lg';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap ${STYLES[level]} ${
        big ? 'px-4 py-1.5 text-label-lg' : 'px-2.5 py-0.5 text-label-sm'
      }`}
    >
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: RISK_COLORS[level] }} aria-hidden="true" />
      {big ? level : level.toUpperCase()}
      {suffix}
    </span>
  );
}
