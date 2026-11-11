// Shared helpers for all D3 charts: resize hook, tooltip, colours.
import { useEffect, useState } from 'react';
import * as d3 from 'd3';
import { RISK_COLORS } from '../constants';

export const riskColor = (level) => RISK_COLORS[level] || '#d9e3f1';

/** Calendar/heat-map fill for a risk level (opacity keeps Low < Medium < High in both hue and weight). */
export function riskFill(level) {
  if (!RISK_COLORS[level]) return null;
  const c = d3.color(RISK_COLORS[level]);
  c.opacity = { Low: 0.5, Medium: 0.75, High: 1 }[level];
  return c.formatRgb();
}

/** Width of an element, kept up to date when the layout changes. */
export function useWidth(ref, fallback = 600) {
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setW(Math.max(120, el.clientWidth || fallback));
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      const cw = Math.round(entries[0].contentRect.width);
      if (cw) setW((prev) => (Math.abs(prev - cw) > 1 ? Math.max(120, cw) : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, fallback]);
  return w;
}

/** One tooltip per chart container. Call destroy() in the effect cleanup. */
export function createTooltip(container) {
  const root = d3.select(container);
  root.selectAll('.chart-tip').remove();
  const tip = root.append('div').attr('class', 'chart-tip').style('opacity', 0).attr('role', 'status');
  const api = {
    show(html, event) { tip.html(html).style('opacity', 1); api.move(event); },
    move(event) {
      const [x, y] = d3.pointer(event, container);
      const node = tip.node();
      const w = node.offsetWidth;
      const h = node.offsetHeight;
      const cw = container.clientWidth;
      let left = x + 14;
      if (left + w > cw) left = x - w - 14;
      tip.style('left', `${Math.max(0, left)}px`).style('top', `${y - h - 12 < 0 ? y + 16 : y - h - 12}px`);
    },
    hide() { tip.style('opacity', 0); },
    destroy() { tip.remove(); },
  };
  return api;
}

export const ensure = (parent, tag, cls) => {
  const s = parent.select(`${tag}.${cls.split(' ').join('.')}`);
  return s.empty() ? parent.append(tag).attr('class', cls) : s;
};

export const dot = (color) => `<span class="tt-dot" style="background:${color}"></span>`;
