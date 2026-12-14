// Shared chart styling: recessive axes/grid, thin rounded bars, dark tooltip.
// Series colours come from the validated categorical order (pods / processes);
// status colours (ok / warn / bad) are reserved for coverage health only.
import { cx } from '../../lib/util.js';

export const CHART = {
  grid: '#1e2635',
  axis: '#5d677a',
  text: '#8590a4',
  ok: '#34d399',
  warn: '#f5b544',
  bad: '#f0616d',
  off: '#3a4356',
  holiday: '#b07cf5',
  accent: '#6e7bff',
  surface: '#0f141e',
};

export const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#9887ef'];

export const axisProps = {
  stroke: CHART.grid,
  tick: { fill: CHART.text, fontSize: 11.5 },
  tickLine: false,
  axisLine: false,
};

export function ChartTooltip({ active, payload, label, formatter, labelFormatter }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-[140px] rounded-sm border border-line-strong bg-[#151b28] px-2.5 py-2 text-[12px] shadow-pop">
      {label != null && <div className="mb-1 font-medium text-ink">{labelFormatter ? labelFormatter(label, payload) : label}</div>}
      {payload.map((p) => (
        <div key={p.dataKey + p.name} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-muted">
            <span className="size-2 rounded-[2px]" style={{ background: p.color || p.payload?.fill }} />
            {p.name}
          </span>
          <span className="num font-medium text-ink">{formatter ? formatter(p.value, p) : p.value}</span>
        </div>
      ))}
    </div>
  );
}

export function ChartLegend({ items, className }) {
  return (
    <div className={cx('flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11.5px] text-muted', className)}>
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Horizontal meter list — used where a ranked list reads better than a chart. */
export function MeterList({ rows, onClick, max = 1, format = (v) => `${Math.round(v * 100)}%` }) {
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key}>
          <button type="button" onClick={onClick ? () => onClick(r) : undefined} className={cx('group w-full text-left', !onClick && 'cursor-default')}>
            <div className="mb-1 flex items-center justify-between gap-3 text-[12.5px]">
              <span className="flex min-w-0 items-center gap-2 truncate text-ink-2 group-hover:text-ink">
                {r.swatch && <span className="size-2 shrink-0 rounded-[2px]" style={{ background: r.swatch }} />}
                <span className="truncate">{r.label}</span>
                {r.tag}
              </span>
              <span className="num shrink-0 text-ink">{format(r.value)}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, (r.value / max) * 100)}%`, background: r.color }} />
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}
