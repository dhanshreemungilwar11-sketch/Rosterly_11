import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown } from 'lucide-react';
import { cx } from '../../lib/util.js';
import { EmptyState } from './core.jsx';

/**
 * columns: [{ key, header, render?(row), sort?(row) => comparable, align?, width?, className? }]
 */
export function DataTable({ columns, rows, rowKey = (r) => r.id, onRowClick, pageSize = 0, empty, initialSort, dense, className, rowClassName }) {
  const [sort, setSort] = useState(initialSort || null);
  const [page, setPage] = useState(0);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = col.sort(a);
      const vb = col.sort(b);
      if (va === vb) return 0;
      return (va > vb ? 1 : -1) * dir;
    });
  }, [rows, sort, columns]);

  const pages = pageSize ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  const current = Math.min(page, pages - 1);
  const visible = pageSize ? sorted.slice(current * pageSize, current * pageSize + pageSize) : sorted;

  const toggleSort = (c) => {
    if (!c.sort) return;
    setSort((s) => (s?.key === c.key ? (s.dir === 'asc' ? { key: c.key, dir: 'desc' } : null) : { key: c.key, dir: 'asc' }));
  };

  return (
    <div className={cx('min-w-0', className)}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-line">
              {columns.map((c) => (
                <th
                  key={c.key}
                  style={{ width: c.width }}
                  className={cx('h-9 px-3 text-[11.5px] font-medium tracking-wide whitespace-nowrap text-subtle uppercase', c.align === 'right' ? 'text-right' : 'text-left', c.sort && 'cursor-pointer select-none hover:text-ink-2')}
                  onClick={() => toggleSort(c)}
                >
                  <span className={cx('inline-flex items-center gap-1', c.align === 'right' && 'flex-row-reverse')}>
                    {c.header}
                    {c.sort && (sort?.key === c.key ? sort.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : <ChevronsUpDown className="size-3 opacity-40" />)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr
                key={rowKey(r)}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                className={cx('border-b border-line/70 transition-colors last:border-0', onRowClick && 'cursor-pointer hover:bg-surface-2', rowClassName?.(r))}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cx('px-3 align-middle', dense ? 'py-1.5' : 'py-2.5', c.align === 'right' && 'text-right', c.className)}>
                    {c.render ? c.render(r) : r[c.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (empty || <EmptyState title="Nothing to show" />)}
      {pageSize > 0 && rows.length > pageSize && (
        <div className="flex items-center justify-between border-t border-line px-3 py-2 text-[12px] text-muted">
          <span className="num">
            {current * pageSize + 1}–{Math.min(rows.length, (current + 1) * pageSize)} of {rows.length}
          </span>
          <div className="flex items-center gap-1">
            <button disabled={current === 0} onClick={() => setPage(current - 1)} className="rounded-xs p-1 hover:bg-surface-3 disabled:opacity-30" aria-label="Previous page">
              <ChevronLeft className="size-4" />
            </button>
            <span className="num px-1">
              {current + 1} / {pages}
            </span>
            <button disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="rounded-xs p-1 hover:bg-surface-3 disabled:opacity-30" aria-label="Next page">
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
