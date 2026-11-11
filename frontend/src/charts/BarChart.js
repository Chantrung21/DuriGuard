import { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { createTooltip, useWidth } from './chartUtils';

/**
 * Horizontal bars, one row per item, animated when values change.
 * Used for class probabilities (CH4), feature importance (CH3) and, through ThresholdScale, CH5.
 *
 * items: [{ key, label, value, valueText, color, bold, tip (html) }]
 * max:   value that fills the track (1 = 100%)
 * refLine: { value, label } dashed vertical line across all rows
 */
export default function BarChart({ items, max = 1, rowHeight = 40, refLine, ariaLabel, duration = 500 }) {
  const wrap = useRef(null);
  const svgRef = useRef(null);
  const width = useWidth(wrap, 400);

  useEffect(() => {
    const top = refLine ? 16 : 0;
    const height = top + items.length * rowHeight;
    const svg = d3.select(svgRef.current).attr('width', width).attr('height', height);
    const x = d3.scaleLinear().domain([0, max]).range([0, width]).clamp(true);
    const tip = createTooltip(wrap.current);

    const body = svg.selectAll('g.body').data([null]).join('g').attr('class', 'body').attr('transform', `translate(0,${top})`);
    const rows = body
      .selectAll('g.row')
      .data(items, (d) => d.key)
      .join((enter) => {
        const g = enter.append('g').attr('class', 'row');
        g.append('rect').attr('class', 'track').attr('y', 20).attr('height', 8).attr('rx', 4).attr('fill', '#e4effd');
        g.append('rect').attr('class', 'bar').attr('y', 20).attr('height', 8).attr('rx', 4).attr('width', 0);
        g.append('text').attr('class', 'lbl').attr('y', 12).attr('font-size', 12);
        g.append('text').attr('class', 'val').attr('y', 12).attr('font-size', 12).attr('text-anchor', 'end');
        g.append('rect').attr('class', 'hit').attr('height', rowHeight).attr('fill', 'transparent');
        return g;
      });

    rows.attr('transform', (d, i) => `translate(0,${i * rowHeight})`);
    rows.select('.track').attr('width', width);
    rows.select('.hit').attr('width', width);
    rows.select('.lbl').text((d) => d.label).attr('fill', '#3f4942').attr('font-weight', (d) => (d.bold ? 700 : 500));
    rows.select('.val').attr('x', width).text((d) => d.valueText ?? `${Math.round(d.value * 100)}%`).attr('fill', (d) => d.valueColor || d.color).attr('font-weight', 600);
    rows.select('.bar').transition().duration(duration).ease(d3.easeCubicOut).attr('width', (d) => x(d.value)).attr('fill', (d) => d.color);

    rows
      .on('mousemove', (event, d) => d.tip && tip.show(d.tip, event))
      .on('mouseleave', () => tip.hide());

    svg.selectAll('g.ref').remove();
    if (refLine) {
      const g = svg.append('g').attr('class', 'ref');
      const rx = x(refLine.value);
      g.append('line').attr('x1', rx).attr('x2', rx).attr('y1', 12).attr('y2', height).attr('stroke', '#d73027').attr('stroke-width', 1.2).attr('stroke-dasharray', '4 3');
      g.append('text').attr('x', rx).attr('y', 8).attr('text-anchor', 'middle').attr('font-size', 10).attr('font-weight', 600).attr('fill', '#d73027').text(refLine.label);
    }
    return () => tip.destroy();
  }, [items, max, rowHeight, refLine, width, duration]);

  return (
    <div ref={wrap} className="chart-wrap">
      <svg ref={svgRef} role="img" aria-label={ariaLabel} />
    </div>
  );
}
