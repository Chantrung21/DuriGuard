import { useState } from 'react';
import { formatDate, formatWhen, plural } from '../utils';
import Icon from './Icon';
import RiskBadge from './RiskBadge';
import { Skeleton } from './Layout';

/**
 * Recent predictions. Click or press Enter on a row to load its values back into the form.
 * Delete asks for confirmation first. Export CSV downloads the whole history.
 */
export default function HistoryTable({ items, loading, error, onLoad, onDelete, onExport, exporting, onRetry }) {
  const [confirmId, setConfirmId] = useState(null);

  return (
    <section className="card overflow-hidden" aria-label="Recent predictions">
      <div className="px-space-lg py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-lg bg-surface-container flex items-center justify-center text-primary"><Icon name="history" size={22} /></span>
          <div>
            <h2 className="text-headline-sm flex items-center gap-2">
              Recent predictions
              <span className="px-2 py-0.5 rounded bg-surface-container-high text-label-sm text-on-surface-variant">{plural(items.length, 'record', 'records')}</span>
            </h2>
            <p className="text-body-sm text-outline">Saved checks. Click a row to load its values.</p>
          </div>
        </div>
        <button type="button" className="btn-outline" onClick={onExport} disabled={!items.length || exporting}>
          <Icon name="download" size={18} className="text-primary" />{exporting ? 'Preparing…' : 'Export CSV'}
        </button>
      </div>

      {error && (
        <div className="px-space-lg py-3 border-t border-outline-variant bg-error-container/40 text-body-sm text-on-error-container flex items-center justify-between gap-3" role="alert">
          <span>{error}</span>
          {onRetry && <button type="button" className="text-error font-semibold hover:underline" onClick={onRetry}>Retry</button>}
        </div>
      )}

      {loading && !items.length ? (
        <div className="px-space-lg pb-6 flex flex-col gap-3 border-t border-outline-variant pt-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
      ) : !items.length ? (
        <div className="border-t border-outline-variant py-12 flex flex-col items-center text-center gap-2 px-4">
          <span className="w-14 h-14 rounded-full bg-secondary-container/50 text-secondary flex items-center justify-center"><Icon name="event_note" size={28} /></span>
          <h3 className="text-headline-sm">No saved predictions yet</h3>
          <p className="text-body-md text-outline">Run a prediction and press <strong className="text-on-surface">Save result</strong> to keep it here.</p>
        </div>
      ) : (
        <div className={`overflow-x-auto border-t border-outline-variant ${confirmId !== null ? 'min-h-[280px]' : ''}`}>
          <table className="w-full min-w-[720px] text-left">
            <thead className="bg-surface-container-low text-label-sm text-on-surface-variant uppercase tracking-wider">
              <tr>
                {['Time', 'District', 'Date', 'Mode', 'Risk', 'Predicted dry days'].map((h) => <th key={h} scope="col" className="px-space-lg py-3 font-semibold">{h}</th>)}
                <th scope="col" className="px-space-lg py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {items.map((r, idx) => (
                <tr
                  key={r.id} tabIndex={0} onClick={() => onLoad(r)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onLoad(r); }}
                  className="group cursor-pointer hover:bg-primary-fixed/20 focus-visible:bg-primary-fixed/20 transition-colors"
                  title="Click to load these values into the form"
                >
                  <td className="px-space-lg py-3 text-body-md whitespace-nowrap">{formatWhen(r.timestamp)}</td>
                  <td className="px-space-lg py-3 text-body-md font-medium">{r.district_name || 'Custom (manual)'}</td>
                  <td className="px-space-lg py-3 text-body-sm tabular-nums">{r.date ? formatDate(r.date) : '–'}</td>
                  <td className="px-space-lg py-3">
                    <span className={`px-2 py-0.5 rounded-full text-label-sm border ${r.mode === 'advanced' ? 'bg-secondary-container/30 text-secondary border-secondary-fixed-dim' : 'bg-surface-container-high text-on-surface-variant border-outline-variant'}`}>
                      {r.mode === 'advanced' ? 'Advanced' : 'Basic'}
                    </span>
                  </td>
                  <td className="px-space-lg py-3"><RiskBadge level={r.risk} /></td>
                  <td className="px-space-lg py-3 text-body-md">{plural(r.dry_days, 'day', 'days')}</td>
                  <td className="px-space-lg py-3 text-right relative">
                    <button
                      type="button" aria-label={`Delete prediction from ${formatWhen(r.timestamp)}`}
                      onClick={(e) => { e.stopPropagation(); setConfirmId(confirmId === r.id ? null : r.id); }}
                      className="p-1.5 rounded-lg text-outline hover:text-error hover:bg-error-container/50"
                    ><Icon name="delete" size={20} /></button>
                    {confirmId === r.id && (
                      <div role="alertdialog" aria-label="Confirm delete" onClick={(e) => e.stopPropagation()} className={`absolute right-4 z-20 ${idx > items.length / 2 ? 'bottom-full -mb-1' : 'top-full -mt-1'} w-64 bg-surface-container-lowest border border-outline-variant rounded-xl shadow-lg p-3 text-left`}>
                        <p className="flex items-center gap-2 text-label-lg font-semibold"><Icon name="warning" size={18} className="text-error" />Delete this prediction?</p>
                        <p className="text-body-sm text-outline mt-1">This removes it from your history.</p>
                        <div className="flex justify-end gap-2 mt-3 pt-2 border-t border-outline-variant">
                          <button type="button" className="btn !py-1 text-on-surface hover:bg-surface-container" onClick={() => setConfirmId(null)}>Cancel</button>
                          <button type="button" className="btn-danger !py-1" autoFocus onClick={() => { setConfirmId(null); onDelete(r); }}>Delete</button>
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {items.length > 0 && <div className="px-space-lg py-3 border-t border-outline-variant bg-surface-container-low text-body-sm text-outline text-right">Showing {items.length} of {items.length} saved predictions</div>}
    </section>
  );
}
