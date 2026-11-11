import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useApp } from '../context';
import { formatDate } from '../utils';
import Icon from './Icon';

const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/risk-check', label: 'Risk Check' },
  { to: '/trends', label: 'Trends' },
  { to: '/about', label: 'About' },
];

/** Red banner with a message and a Retry button (network or server failures). */
export function ErrorBanner({ title = 'Connection alert', message, onRetry, retrying = false, time }) {
  if (!message) return null;
  return (
    <div role="alert" className="w-full bg-error-container border border-error/40 text-on-error-container rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-card">
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-full bg-error/15 text-error flex items-center justify-center shrink-0">
          <Icon name="warning" size={20} />
        </div>
        <div>
          <p className="text-label-lg text-error font-semibold">{title}</p>
          <p className="text-body-md">{message}</p>
        </div>
      </div>
      <div className="flex items-center gap-3 self-end sm:self-auto shrink-0">
        {time && <span className="text-label-sm text-error/80 hidden md:inline">Last attempt: {time}</span>}
        {onRetry && (
          <button type="button" onClick={onRetry} disabled={retrying} className="btn bg-error text-on-error hover:bg-error/90 shadow-sm">
            <Icon name="autorenew" size={18} className={retrying ? 'animate-spin' : ''} />
            Retry
          </button>
        )}
      </div>
    </div>
  );
}

/** Grey shimmer block for loading states. */
export const Skeleton = ({ className = '' }) => <div className={`skeleton ${className}`} aria-hidden="true" />;

const TOAST_STYLE = {
  success: { icon: 'check_circle', ring: 'border-primary-container', iconBg: 'bg-primary-fixed text-primary' },
  error: { icon: 'error', ring: 'border-error', iconBg: 'bg-error-container text-error' },
  info: { icon: 'info', ring: 'border-secondary', iconBg: 'bg-secondary-container text-secondary' },
};

function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-[min(92vw,360px)]" aria-live="polite">
      {toasts.map((t) => {
        const s = TOAST_STYLE[t.type] || TOAST_STYLE.success;
        return (
          <div key={t.id} role="status" className={`toast-in bg-surface-container-lowest border-2 ${s.ring} rounded-xl shadow-lg p-3 flex items-start gap-3`}>
            <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${s.iconBg}`}><Icon name={s.icon} fill size={22} /></span>
            <div className="flex-1 min-w-0">
              <p className="text-label-lg font-semibold">{t.title}</p>
              {t.message && <p className="text-body-sm text-on-surface-variant">{t.message}</p>}
            </div>
            <button type="button" onClick={() => dismissToast(t.id)} className="text-outline hover:text-on-surface p-0.5" aria-label="Dismiss message"><Icon name="close" size={18} /></button>
          </div>
        );
      })}
    </div>
  );
}

export default function Layout() {
  const { meta, metaError, reloadMeta, refresh, refreshing } = useApp();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const asOf = meta ? formatDate(meta.date_max) : null;
  const linkCls = ({ isActive }) =>
    `inline-flex items-center h-full px-1 text-label-lg border-b-[3px] transition-colors ${isActive ? 'text-primary border-primary font-semibold' : 'text-on-surface border-transparent hover:text-primary'}`;

  return (
    <div className="min-h-screen flex flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-[70] focus:bg-primary focus:text-on-primary focus:px-4 focus:py-2 focus:m-2 focus:rounded-lg">Skip to content</a>
      <header className="w-full bg-surface-container-lowest sticky top-0 z-50 border-b border-outline-variant shadow-card">
        <div className="w-full h-16 flex items-center justify-between px-4 md:px-space-xl max-w-[1440px] mx-auto gap-3">
          <div className="flex items-center gap-space-lg min-w-0">
            <Link to="/" className="flex items-center gap-1 text-headline-sm text-primary tracking-tight" onClick={() => setOpen(false)}>
              <Icon name="eco" fill size={26} className="text-primary-container" />
              <span>DuriGuard</span>
            </Link>
            <div className="hidden xl:flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-low border border-outline-variant text-body-sm text-on-surface-variant">
              <Icon name="location_on" size={16} className="text-primary" />
              <span className="font-medium text-on-surface">Pahang &amp; Johor orchards</span>
              {asOf && <span className="text-outline text-[11px] ml-1">Data to {asOf}</span>}
            </div>
          </div>
          <nav className="h-full hidden md:flex items-center gap-space-lg" aria-label="Main">
            {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={linkCls}>{n.label}</NavLink>)}
          </nav>
          <div className="flex items-center gap-2">
            <button type="button" onClick={refresh} className="btn-outline !py-1.5 text-primary" title="Reload the data on this page">
              <Icon name="refresh" size={18} className={refreshing ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Refresh data</span>
            </button>
            <button type="button" className="md:hidden p-2 rounded-lg hover:bg-surface-container" aria-expanded={open} aria-controls="mobile-nav" aria-label="Menu" onClick={() => setOpen((o) => !o)}>
              <Icon name={open ? 'close' : 'menu'} size={24} />
            </button>
          </div>
        </div>
        {open && (
          <nav id="mobile-nav" className="md:hidden border-t border-outline-variant bg-surface-container-lowest px-4 py-2 flex flex-col" aria-label="Main">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)}
                className={({ isActive }) => `py-3 text-label-lg border-b border-outline-variant/50 last:border-0 ${isActive ? 'text-primary font-semibold' : 'text-on-surface'}`}>
                {n.label}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <main id="main" key={pathname} className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-space-xl py-6 md:py-8 flex flex-col gap-6">
        {metaError && !meta && (
          <ErrorBanner message={metaError.message} onRetry={reloadMeta} title={metaError.network ? 'Connection alert' : 'Could not load settings'} />
        )}
        <Outlet />
      </main>

      <footer className="border-t border-outline-variant bg-surface-container-lowest">
        <div className="max-w-[1440px] mx-auto px-4 md:px-space-xl py-5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-body-sm text-outline">
          <p>
            COS30049 – Group 08{asOf ? ` · Data as of ${asOf}` : ''}. DuriGuard is a decision-support tool and does not replace professional agricultural advice.
          </p>
          <Link to="/about" className="text-primary hover:underline whitespace-nowrap">Data sources and limitations</Link>
        </div>
      </footer>
      <Toasts />
    </div>
  );
}
