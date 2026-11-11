import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { getMeta } from './api';
import { AppContext, useApp as useApp2 } from './context';
import Layout, { Skeleton } from './components/Layout';
import Home from './pages/Home';
import RiskCheck from './pages/RiskCheck';
import Trends from './pages/Trends';
import About from './pages/About';

export default function App() {
  const [meta, setMeta] = useState(null);
  const [metaError, setMetaError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [toasts, setToasts] = useState([]);
  const nextToast = useRef(1);

  const loadMeta = useCallback(async () => {
    setMetaError(null);
    try { setMeta(await getMeta()); } catch (e) { setMetaError(e); }
  }, []);
  useEffect(() => { loadMeta(); }, [loadMeta]);

  const dismissToast = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((message, { type = 'success', title } = {}) => {
    const id = nextToast.current++;
    setToasts((t) => [...t.slice(-2), { id, type, title: title || message, message: title ? message : '' }]);
    setTimeout(() => dismissToast(id), 4500);
  }, [dismissToast]);

  const refresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 700);
    if (!meta) loadMeta();
  }, [meta, loadMeta]);

  const value = useMemo(
    () => ({ meta, metaError, reloadMeta: loadMeta, refreshKey, refresh, refreshing, toast, toasts, dismissToast }),
    [meta, metaError, loadMeta, refreshKey, refresh, refreshing, toast, toasts, dismissToast],
  );

  return (
    <AppContext.Provider value={value}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Gate><Home /></Gate>} />
          <Route path="risk-check" element={<Gate><RiskCheck /></Gate>} />
          <Route path="trends" element={<Gate><Trends /></Gate>} />
          <Route path="about" element={<Gate><About /></Gate>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </AppContext.Provider>
  );
}

/** Pages need /meta (districts, limits, thresholds). Show a skeleton until it arrives. */
function Gate({ children }) {
  const { meta, metaError } = useApp2();
  if (meta) return children;
  if (metaError) return null; // Layout already shows the error banner with Retry
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-10 w-72" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function NotFound() {
  return (
    <div className="card p-10 text-center">
      <h1 className="text-headline-lg">Page not found</h1>
      <p className="text-body-md text-outline mt-2">Use the menu above to go back to Home, Risk Check, Trends or About.</p>
    </div>
  );
}
