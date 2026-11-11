import { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { createTooltip, useWidth } from './chartUtils';

/**
 * Generic grid heat map. Used for the 12 x 31 risk calendar (CH8) and the 3 x 3 confusion matrix (CH2).
 *
 * rows / cols : label arrays
 * cells       : [{ row, col, value, disabled, text, sub, tip }]  (row/col are indexes)
 * colorFor    : (cell) => fill colour
 * textColorFor: (cell) => colour of text drawn inside the cell
 * onCellClick : (cell) => void, only for non-disabled cells
 * selected    : cell key `${row}-${col}` drawn with a dark outline
 */
export default function Heatmap({
  rows, cols, cells, colorFor, textColorFor = () => '#121d26', onCellClick, selected,
  cellHeight = 22, minCellWidth = 18, labelWidth = 44, colLabelHeight = 22, gap = 3,
  labelSize = 11, textSize = 14, subSize = 11, rowLabelWeight = 600, ariaLabel, duration = 350,
}) {
  const wrap = useRef(null);
  const svgRef = useRef(null);
  const width = useWidth(wrap, 700);

  useEffect(() => {
    const svgW = Math.max(width, labelWidth + cols.length * minCellWidth);
    const cw = (svgW - labelWidth) / cols.length;
    const h = colLabelHeight + rows.length * cellHeight;
    const svg = d3.select(svgRef.current).attr('width', svgW).attr('height', h);
    const tip = createTooltip(wrap.current);

    svg.selectAll('g.col-labels').data([cols]).join('g').attr('class', 'col-labels')
      .selectAll('text').data((d) => d).join('text')
      .attr('x', (d, i) => labelWidth + i * cw + cw / 2).attr('y', colLabelHeight - 8)
      .attr('text-anchor', 'middle').attr('font-size', labelSize).attr('fill', '#6f7a71').text((d) => d);

    svg.selectAll('g.row-labels').data([rows]).join('g').attr('class', 'row-labels')
      .selectAll('text').data((d) => d).join('text')
      .attr('x', labelWidth - 8).attr('y', (d, i) => colLabelHeight + i * cellHeight + cellHeight / 2 + 4)
      .attr('text-anchor', 'end').attr('font-size', labelSize).attr('font-weight', rowLabelWeight).attr('fill', '#3f4942').text((d) => d);

    const cellG = svg.selectAll('g.cells').data([null]).join('g').attr('class', 'cells');
    const sel = cellG.selectAll('g.cell').data(cells, (d) => `${d.row}-${d.col}`).join((enter) => {
      const g = enter.append('g').attr('class', 'cell');
      g.append('rect').attr('rx', 4).attr('fill', 'transparent');
      g.append('text').attr('class', 't1').attr('text-anchor', 'middle').attr('pointer-events', 'none');
      g.append('text').attr('class', 't2').attr('text-anchor', 'middle').attr('pointer-events', 'none');
      return g;
    });
    sel.attr('transform', (d) => `translate(${labelWidth + d.col * cw},${colLabelHeight + d.row * cellHeight})`);
    sel.select('rect')
      .attr('x', gap / 2).attr('y', gap / 2).attr('width', Math.max(1, cw - gap)).attr('height', cellHeight - gap)
      .attr('stroke', (d) => (selected === `${d.row}-${d.col}` ? '#121d26' : d.disabled ? '#d9e3f1' : 'transparent'))
      .attr('stroke-width', (d) => (selected === `${d.row}-${d.col}` ? 2 : 1))
      .attr('stroke-dasharray', (d) => (d.disabled ? '2 2' : null))
      .style('cursor', (d) => (onCellClick && !d.disabled ? 'pointer' : 'default'))
      .transition().duration(duration).attr('fill', (d) => (d.disabled ? 'transparent' : colorFor(d)));
    const mid = cellHeight / 2;
    sel.select('.t1').attr('x', cw / 2).attr('y', (d) => (d.sub ? mid - 2 : mid + 4)).attr('font-size', textSize).attr('font-weight', 600)
      .attr('fill', (d) => textColorFor(d)).text((d) => d.text ?? '');
    sel.select('.t2').attr('x', cw / 2).attr('y', mid + 14).attr('font-size', subSize)
      .attr('fill', (d) => textColorFor(d)).attr('opacity', 0.85).text((d) => d.sub ?? '');

    sel
      .on('mousemove', function onMove(event, d) {
        if (d.tip) tip.show(d.tip, event);
        if (!d.disabled) d3.select(this).select('rect').attr('stroke', '#121d26').attr('stroke-width', 1.5);
      })
      .on('mouseleave', function onLeave(event, d) {
        tip.hide();
        const isSel = selected === `${d.row}-${d.col}`;
        d3.select(this).select('rect').attr('stroke', isSel ? '#121d26' : d.disabled ? '#d9e3f1' : 'transparent').attr('stroke-width', isSel ? 2 : 1);
      })
      .on('click', (event, d) => { if (onCellClick && !d.disabled) onCellClick(d); });
    return () => tip.destroy();
  }, [rows, cols, cells, colorFor, textColorFor, onCellClick, selected, width, cellHeight, minCellWidth, labelWidth, colLabelHeight, gap, labelSize, textSize, subSize, rowLabelWeight, duration]);

  return (
    <div ref={wrap} className="chart-wrap">
      <div className="overflow-x-auto pb-1">
        <svg ref={svgRef} role="img" aria-label={ariaLabel} />
      </div>
    </div>
  );
}
