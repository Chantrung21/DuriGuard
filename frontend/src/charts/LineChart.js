import { useEffect, useId, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { createTooltip, dot, ensure, riskColor, useWidth } from './chartUtils';
import { escapeHtml, fmt, formatDate } from '../utils';

const M = { top: 20, right: 14, bottom: 24, left: 46 };
const OV_GAP = 16; // space between main chart and overview
const OV_H = 46; // overview (brush) height

/**
 * One component, two looks:
 *  variant="spark"  CH1  tiny 14-day line with hover tooltip (Home cards)
 *  variant="full"   CH7  axes, crosshair + tooltip (date, value, risk), overview strip with a brush to zoom,
 *                        Reset zoom button, smooth transition when the metric changes (no refetch needed)
 *
 * data: [{ date: Date, value: number, risk?: 'Low'|'Medium'|'High' }]   (sorted by date)
 * Remount with a new `key` when the date range changes so the zoom resets.
 */
export default function LineChart({
  data, variant = 'full', height = variant === 'spark' ? 56 : 280, color = '#1f6f4a',
  unit = '', metricLabel = '', ariaLabel, valueDigits = 1,
}) {
  const wrap = useRef(null);
  const svgRef = useRef(null);
  const width = useWidth(wrap, variant === 'spark' ? 260 : 700);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [domain, setDomain] = useState(null);
  const domainRef = useRef(null);
  domainRef.current = domain;
  const brushRef = useRef(null);
  const prev = useRef({ metric: null, len: 0 });
  const full = useMemo(() => d3.extent(data, (d) => d.date), [data]);
  const svgH = variant === 'spark' ? height : height + OV_GAP + OV_H + 22;

  /* ---------- sparkline ---------- */
  useEffect(() => {
    if (variant !== 'spark' || data.length < 2) return undefined;
    const svg = d3.select(svgRef.current).attr('width', width).attr('height', height);
    svg.selectAll('*').remove();
    const tip = createTooltip(wrap.current);
    const x = d3.scaleTime().domain(full).range([3, width - 6]);
    const y = d3.scaleLinear().domain([0, Math.max(1, d3.max(data, (d) => d.value))]).range([height - 4, 8]);
    const gid = `sp-${uid}`;
    const grad = svg.append('defs').append('linearGradient').attr('id', gid).attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
    grad.append('stop').attr('offset', '0%').attr('stop-color', color).attr('stop-opacity', 0.28);
    grad.append('stop').attr('offset', '100%').attr('stop-color', color).attr('stop-opacity', 0);
    svg.append('line').attr('x1', 0).attr('x2', width).attr('y1', height - 4).attr('y2', height - 4).attr('stroke', '#d9e3f1').attr('stroke-dasharray', '3 3');
    svg.append('path').attr('d', d3.area().x((d) => x(d.date)).y0(height - 4).y1((d) => y(d.value)).curve(d3.curveMonotoneX)(data)).attr('fill', `url(#${gid})`);
    svg.append('path').attr('d', d3.line().x((d) => x(d.date)).y((d) => y(d.value)).curve(d3.curveMonotoneX)(data)).attr('fill', 'none').attr('stroke', color).attr('stroke-width', 2);
    const last = data[data.length - 1];
    svg.append('circle').attr('cx', x(last.date)).attr('cy', y(last.value)).attr('r', 3).attr('fill', color);
    const cross = svg.append('g').style('display', 'none');
    const vline = cross.append('line').attr('y1', 0).attr('y2', height - 4).attr('stroke', color).attr('stroke-dasharray', '3 3');
    const pt = cross.append('circle').attr('r', 4.5).attr('fill', color).attr('stroke', '#fff').attr('stroke-width', 2);
    const bis = d3.bisector((d) => d.date).center;
    svg.append('rect').attr('width', width).attr('height', height).attr('fill', 'transparent')
      .on('mousemove', (event) => {
        const d = data[bis(data, x.invert(d3.pointer(event)[0]))];
        cross.style('display', null);
        vline.attr('x1', x(d.date)).attr('x2', x(d.date));
        pt.attr('cx', x(d.date)).attr('cy', y(d.value));
        tip.show(`${formatDate(d.date)} · <b>${fmt(d.value, valueDigits)} ${unit}</b>`, event);
      })
      .on('mouseleave', () => { cross.style('display', 'none'); tip.hide(); });
    return () => tip.destroy();
  }, [variant, data, width, height, color, unit, valueDigits, full, uid]);

  /* ---------- full chart: main plot ---------- */
  useEffect(() => {
    if (variant !== 'full' || data.length < 2) return undefined;
    const innerW = width - M.left - M.right;
    const innerH = height - M.top - M.bottom;
    const svg = d3.select(svgRef.current).attr('width', width).attr('height', svgH);
    const tip = createTooltip(wrap.current);
    const xDom = domain || full;
    const x = d3.scaleTime().domain(xDom).range([0, innerW]);
    const visible = data.filter((d) => d.date >= xDom[0] && d.date <= xDom[1]);
    const shown = visible.length ? visible : data;
    const y = d3.scaleLinear().domain([0, (d3.max(shown, (d) => d.value) || 1) * 1.12]).nice().range([innerH, 0]);
    const animate = prev.current.metric !== null && prev.current.metric !== metricLabel && prev.current.len === data.length;
    prev.current = { metric: metricLabel, len: data.length };
    const t = animate ? d3.transition().duration(450).ease(d3.easeCubicInOut) : null;
    const go = (sel) => (t ? sel.transition(t) : sel);

    const defs = ensure(svg, 'defs', 'defs');
    const clipId = `clip-${uid}`;
    const gradId = `grad-${uid}`;
    const clip = ensure(defs, 'clipPath', 'clip').attr('id', clipId);
    ensure(clip, 'rect', 'cr').attr('x', 0).attr('y', -4).attr('width', innerW).attr('height', innerH + 8);
    const grad = ensure(defs, 'linearGradient', 'grad').attr('id', gradId).attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
    grad.selectAll('stop').data([[0, 0.3], [1, 0.02]]).join('stop').attr('offset', (d) => `${d[0] * 100}%`).attr('stop-color', color).attr('stop-opacity', (d) => d[1]);

    const root = ensure(svg, 'g', 'main').attr('transform', `translate(${M.left},${M.top})`);
    ensure(root, 'text', 'unit-label').attr('x', -M.left + 4).attr('y', -8).attr('font-size', 11).attr('fill', '#6f7a71').text(unit);
    go(ensure(root, 'g', 'y-axis')).call(d3.axisLeft(y).ticks(5).tickSize(-innerW).tickPadding(8));
    ensure(root, 'g', 'x-axis').attr('transform', `translate(0,${innerH})`).call(d3.axisBottom(x).ticks(width < 520 ? 4 : 7).tickSizeOuter(0));

    const plot = ensure(root, 'g', 'plot').attr('clip-path', `url(#${clipId})`);
    const area = d3.area().x((d) => x(d.date)).y0(innerH).y1((d) => y(d.value)).curve(d3.curveMonotoneX);
    const line = d3.line().x((d) => x(d.date)).y((d) => y(d.value)).curve(d3.curveMonotoneX);
    go(ensure(plot, 'path', 'area').attr('fill', `url(#${gradId})`)).attr('d', area(data));
    go(ensure(plot, 'path', 'line').attr('fill', 'none').attr('stroke-width', 2).attr('stroke-linejoin', 'round')).attr('d', line(data)).attr('stroke', color);

    const flagged = visible.length <= 120 ? visible.filter((d) => d.risk && d.risk !== 'Low') : [];
    plot.selectAll('circle.risk').data(flagged, (d) => +d.date).join('circle').attr('class', 'risk')
      .attr('r', 3.5).attr('stroke', '#fff').attr('stroke-width', 1.2)
      .attr('cx', (d) => x(d.date)).attr('cy', (d) => y(d.value)).attr('fill', (d) => riskColor(d.risk));

    const cross = ensure(root, 'g', 'cross').style('display', 'none');
    const vline = ensure(cross, 'line', 'v').attr('y1', 0).attr('y2', innerH).attr('stroke', '#6f7a71').attr('stroke-dasharray', '3 3');
    const pt = ensure(cross, 'circle', 'pt').attr('r', 5).attr('stroke', '#fff').attr('stroke-width', 2);
    const bis = d3.bisector((d) => d.date).center;
    ensure(root, 'rect', 'overlay').attr('width', innerW).attr('height', innerH).attr('fill', 'transparent')
      .on('mousemove', (event) => {
        if (!visible.length) return;
        const d = visible[bis(visible, x.invert(d3.pointer(event)[0]))];
        cross.style('display', null);
        vline.attr('x1', x(d.date)).attr('x2', x(d.date));
        pt.attr('cx', x(d.date)).attr('cy', y(d.value)).attr('fill', color);
        tip.show(
          `<div class="tt-title">${escapeHtml(formatDate(d.date))}</div>${escapeHtml(metricLabel)} <b>${fmt(d.value, 1)} ${escapeHtml(unit)}</b>` +
          (d.risk ? `<br/>${dot(riskColor(d.risk))}${d.risk} risk` : ''), event);
      })
      .on('mouseleave', () => { cross.style('display', 'none'); tip.hide(); });
    return () => tip.destroy();
  }, [variant, data, width, height, svgH, domain, full, color, unit, metricLabel, uid]);

  /* ---------- full chart: overview strip with brush ---------- */
  useEffect(() => {
    if (variant !== 'full' || data.length < 2) return;
    const innerW = width - M.left - M.right;
    const svg = d3.select(svgRef.current);
    const ov = ensure(svg, 'g', 'overview').attr('transform', `translate(${M.left},${height + OV_GAP})`);
    const bx = d3.scaleTime().domain(full).range([0, innerW]);
    const by = d3.scaleLinear().domain([0, d3.max(data, (d) => d.value) || 1]).range([OV_H, 2]);
    ensure(ov, 'path', 'ov-area').attr('fill', color).attr('opacity', 0.16)
      .attr('d', d3.area().x((d) => bx(d.date)).y0(OV_H).y1((d) => by(d.value)).curve(d3.curveMonotoneX)(data));
    ensure(ov, 'path', 'ov-line').attr('fill', 'none').attr('stroke', color).attr('stroke-width', 1).attr('opacity', 0.7)
      .attr('d', d3.line().x((d) => bx(d.date)).y((d) => by(d.value)).curve(d3.curveMonotoneX)(data));
    ensure(ov, 'g', 'x-axis').attr('transform', `translate(0,${OV_H})`).call(d3.axisBottom(bx).ticks(width < 520 ? 3 : 6).tickSizeOuter(0));

    const g = ensure(ov, 'g', 'brush');
    const brush = d3.brushX().extent([[0, 0], [innerW, OV_H]]).on('brush end', (event) => {
      if (!event.sourceEvent) return; // ignore programmatic moves
      if (!event.selection) { setDomain(null); return; }
      const [a, b] = event.selection.map(bx.invert);
      setDomain([a, b]);
    });
    g.call(brush);
    brushRef.current = { brush, g };
    if (domainRef.current) brush.move(g, domainRef.current.map(bx)); else brush.move(g, null);
  }, [variant, data, width, height, full, color]);

  const reset = () => {
    setDomain(null);
    if (brushRef.current) brushRef.current.brush.move(brushRef.current.g, null);
  };

  if (data.length < 2) {
    return <div ref={wrap} className="chart-wrap text-body-sm text-outline py-4">Not enough data to draw this chart.</div>;
  }
  return (
    <div ref={wrap} className="chart-wrap">
      {variant === 'full' && (
        <button type="button" onClick={reset} disabled={!domain} className="absolute right-1 top-0 inline-flex items-center gap-1 text-label-sm text-primary hover:underline disabled:text-outline disabled:no-underline disabled:cursor-default">
          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">restart_alt</span>Reset zoom
        </button>
      )}
      <svg ref={svgRef} role="img" aria-label={ariaLabel} />
      {variant === 'full' && <p className="text-label-sm text-outline mt-1 pl-[46px]">Drag across the strip above to zoom into a date range.</p>}
    </div>
  );
}
