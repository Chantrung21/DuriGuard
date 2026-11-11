import { useMemo } from 'react';
import BarChart from './BarChart';
import { RISK_COLORS } from '../constants';
import { dot } from './chartUtils';
import { fmt } from '../utils';

const SCALE_MAX = 2; // fixed scale (0–200 % of p75) so bars stay comparable in Basic and Advanced mode

/**
 * CH5. Each factor is drawn as a percentage of its p75 threshold, with a dashed line at 100 %.
 * Bars at or above 100 % turn red; between p25 and p75 they are orange; below p25 they are blue.
 * factors: [{ key, label, unit, value, p25, p75, pct_of_p75 }]
 */
export default function ThresholdScale({ factors }) {
  const items = useMemo(
    () =>
      factors.map((f) => {
        const ratio = f.pct_of_p75 / 100;
        const level = ratio >= 1 ? 'High' : f.value >= f.p25 ? 'Medium' : 'Low';
        const zone = { High: 'High zone (at or above p75)', Medium: 'Medium zone (between p25 and p75)', Low: 'Low zone (below p25)' }[level];
        return {
          key: f.key,
          label: f.label,
          value: ratio,
          valueText: `${Math.round(f.pct_of_p75)}%`,
          color: RISK_COLORS[level],
          valueColor: level === 'High' ? '#ba1a1a' : level === 'Medium' ? '#a14719' : '#35647c',
          tip: `<div class="tt-title">${f.label}</div>${dot(RISK_COLORS[level])}<b>${fmt(f.value)} ${f.unit}</b> · ${Math.round(f.pct_of_p75)}% of p75<br/>${zone}<br/>p25 ${fmt(f.p25)} · p75 ${fmt(f.p75)} ${f.unit}`,
        };
      }),
    [factors],
  );
  return <BarChart items={items} max={SCALE_MAX} refLine={{ value: 1, label: '100% = p75' }} rowHeight={42} ariaLabel="Key weather factors as a percentage of the high-risk threshold" />;
}
