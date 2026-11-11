 "Ticks at 7 days (minimum dry spell) and 15 days (flowering threshold). One tooltip at a time"
import { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { createTooltip, useWidth } from './chartUtils';
import { DRY_MAX_DAYS, DRY_TRIGGER_DAYS } from '../constants';
import { plural } from '../utils';

/**
 * CH6. Dry-spell bar from 0 to 15 days.
 * Solid fill + dot = dry days today. Hollow circle = Model 2 estimate for 7 days ahead (reference only).
 * Ticks at 7 days (stress trigger) and 15 days (severe drought). One tooltip at a time.
 */
export default function DryProgress({ current, estimate }) {
  const wrap = useRef(null);
  const svgRef = useRef(null);
  const width = useWidth(wrap, 500);

  useEffect(() => {
    const padX = 14;
    const barY = 38;
    const height = 92;
    const x = d3.scaleLinear().domain([0, DRY_MAX_DAYS]).range([padX, width - padX]).clamp(true);
    const svg = d3.select(svgRef.current).attr('width', width).attr('height', height);
    const tip = createTooltip(wrap.current);
    svg.selectAll('*').remove();

    const defs = svg.append('defs');
    const grad = defs.append('linearGradient').attr('id', 'dry-fill').attr('x1', 0).attr('x2', 1);
    grad.append('stop').attr('offset', '0%').attr('stop-color', '#1f6f4a');
    grad.append('stop').attr('offset', '100%').attr('stop-color', '#fc8d59');

    svg.append('rect').attr('x', padX).attr('y', barY).attr('width', width - 2 * padX).attr('height', 12).attr('rx', 6).attr('fill', '#e4effd');
    const fill = svg.append('rect').attr('x', padX).attr('y', barY).attr('height', 12).attr('rx', 6).attr('fill', 'url(#dry-fill)').attr('width', 0);
    fill.transition().duration(500).ease(d3.easeCubicOut).attr('width', Math.max(12, x(current) - padX));

    // ticks
    const ticks = [
          { v: 0, text: '0 days', anchor: 'start', tip: 'Baseline: rain recorded today.' },
          { v: DRY_TRIGGER_DAYS, text: '7 days · minimum dry spell', anchor: 'middle', tip: 'Around 7 dry days in a row is the shortest spell that matters for flowering.' },
          { v: DRY_MAX_DAYS, text: '15 days · flowering threshold', anchor: 'end', tip: 'About 15 dry days in a row is needed to trigger flowering.' },
        ];
        ticks.forEach((t) => {
          const g = svg.append('g').style('cursor', 'help');
          g.append('line').attr('x1', x(t.v)).attr('x2', x(t.v)).attr('y1', barY + 16).attr('y2', barY + 24).attr('stroke', '#6f7a71');
          g.append('text').attr('x', x(t.v)).attr('y', barY + 38).attr('text-anchor', t.anchor).attr('font-size', 11).attr('fill', '#6f7a71').text(t.text);
          g.append('rect').attr('x', x(t.v) - 30).attr('y', barY + 14).attr('width', 60).attr('height', 30).attr('fill', 'transparent');
          g.on('mousemove', (e) => tip.show(t.tip, e)).on('mouseleave', tip.hide);
        });

    // today dot
    const cur = svg.append('circle').attr('cx', x(Math.min(current, DRY_MAX_DAYS))).attr('cy', barY + 6).attr('r', 8).attr('fill', '#005635').attr('stroke', '#fff').attr('stroke-width', 2).style('cursor', 'help');
    cur.on('mousemove', (e) => tip.show(`<b>Today: ${plural(current, 'dry day', 'dry days')}</b><br/>Days in a row with under 1 mm of rain.`, e)).on('mouseleave', tip.hide);

    // forecast marker (hollow) + label
    const ex = x(Math.min(estimate, DRY_MAX_DAYS));
    const label = 'In 7 days (reference only)';
    const lw = 148;
    const lx = Math.min(Math.max(ex - lw / 2, 0), width - lw);
    svg.append('rect').attr('x', lx).attr('y', 2).attr('width', lw).attr('height', 20).attr('rx', 6).attr('fill', '#fff').attr('stroke', '#bfc9c0');
    svg.append('text').attr('x', lx + lw / 2).attr('y', 16).attr('text-anchor', 'middle').attr('font-size', 11).attr('fill', '#35647c').text(label);
    svg.append('line').attr('x1', ex).attr('x2', ex).attr('y1', 22).attr('y2', barY - 2).attr('stroke', '#bfc9c0');
    const fc = svg.append('circle').attr('cx', ex).attr('cy', barY + 6).attr('r', 8).attr('fill', '#fff').attr('stroke', '#35647c').attr('stroke-width', 2.5).style('cursor', 'help');
    fc.on('mousemove', (e) => tip.show(`<b>Model estimate: ${plural(estimate, 'dry day', 'dry days')} in 7 days</b><br/>Reference only. This model is weak, so treat it as a guide.`, e)).on('mouseleave', tip.hide);

    return () => tip.destroy();
  }, [current, estimate, width]);

  return (
    <div ref={wrap} className="chart-wrap">
      <svg ref={svgRef} role="img" aria-label={`Dry spell: ${current} dry days now, estimated ${estimate} in 7 days`} />
    </div>
  );
}
