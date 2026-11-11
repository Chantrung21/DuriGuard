import { createContext, useContext } from 'react';

/**
 * App-wide state provided by App.js:
 *  meta         /meta payload (districts, date limits, params, thresholds) or null while loading
 *  metaError    normalised error or null
 *  reloadMeta() retry loading /meta
 *  refreshKey   number that increases when the user presses "Refresh data"; pages refetch when it changes
 *  refresh()    bump refreshKey
 *  toast(msg, {type, title})  show a short message
 */
export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);
