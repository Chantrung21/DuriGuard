import { clamp } from '../utils';
import Icon from './Icon';

/**
 * One model input: label + unit + info tooltip, number box and slider that edit the same value.
 * `value` is a string so people can type freely (e.g. "12." or empty) without the field fighting them.
 * error   -> red text, blocks prediction.   warning -> amber text, prediction still runs.
 */
export default function ParameterField({ param, value, onChange, error, warning }) {
  const id = `pf-${param.key}`;
  const n = Number(value);
  const sliderMax = param.sliderMax ?? param.max;
  const sliderValue = value === '' || !Number.isFinite(n) ? param.min : clamp(n, param.min, sliderMax);
  const tone = error ? 'bg-error-container/40 border-error/50' : warning ? 'bg-tertiary-fixed/30 border-tertiary-fixed-dim' : 'border-transparent';

  return (
    <div className={`flex flex-col gap-1.5 rounded-lg border p-2 -mx-2 transition-colors ${tone}`}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="flex items-center gap-1 text-label-md font-medium text-on-surface-variant">
          <span>{param.label} <span className="text-outline">({param.unit})</span></span>
          <span className="relative group inline-flex">
            <span tabIndex={0} className="inline-flex cursor-help focus-visible:rounded-full" aria-label={`About ${param.label}: ${param.info}`}>
              <Icon name="info" size={14} className="text-outline" />
            </span>
            <span role="tooltip" className="hidden group-hover:block group-focus-within:block absolute z-30 left-5 -top-1 w-56 bg-inverse-surface text-inverse-on-surface text-body-sm rounded-lg px-3 py-2 shadow-lg">{param.info}</span>
          </span>
        </label>
        <input
          id={id} type="number" inputMode="decimal" step={param.step} min={param.min} max={param.max} value={value}
          onChange={(e) => onChange(param.key, e.target.value)}
          aria-invalid={error ? 'true' : 'false'} aria-describedby={error || warning ? `${id}-msg` : undefined}
          className={`w-24 px-2 py-1 text-right text-label-md font-semibold text-on-surface border rounded-lg bg-surface-container-lowest focus:ring-1 outline-none ${error ? 'border-error focus:border-error focus:ring-error' : 'border-outline-variant focus:border-primary focus:ring-primary'}`}
        />
      </div>
      <input
        type="range" min={param.min} max={sliderMax} step={param.step} value={sliderValue}
        onChange={(e) => onChange(param.key, e.target.value)} aria-label={`${param.label} slider`}
        style={error ? { accentColor: '#ba1a1a' } : warning ? { accentColor: '#a14719' } : undefined}
      />
      {(error || warning) && (
        <p id={`${id}-msg`} role={error ? 'alert' : undefined} className={`flex items-start gap-1 text-label-md ${error ? 'text-error' : 'text-tertiary'}`}>
          <Icon name={error ? 'error' : 'warning'} size={14} className="mt-px" />
          <span>{error || warning}</span>
        </p>
      )}
    </div>
  );
}
