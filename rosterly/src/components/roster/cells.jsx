import { STATUS_META } from '../../services/availability.js';
import { cx } from '../../lib/util.js';

const STATUS_CLS = {
  WORK: 'bg-ok/[0.13] text-ok',
  WO: 'bg-[#232b3a] text-[#9aa3b5]',
  OFF: 'bg-transparent text-subtle border border-dashed border-line-strong',
  HOLIDAY: 'bg-holiday-soft text-holiday',
  LEAVE: 'bg-warn-soft text-warn',
  COMPOFF: 'bg-warn-soft text-warn',
  UNAVAILABLE: 'bg-transparent text-subtle',
  INACTIVE: 'bg-transparent text-subtle',
};

const SHORT = { WORK: '', WO: 'WO', OFF: '·', HOLIDAY: 'H', LEAVE: 'L', COMPOFF: 'CO', UNAVAILABLE: '–', INACTIVE: '—' };

/** One employee-day cell in the roster matrix. */
export function StatusCell({ status, pending, cover, override, gapCause, onClick, title, size = 'md' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cx(
        'relative flex items-center justify-center rounded-[4px] font-mono text-[10px] font-medium transition-[transform,box-shadow] hover:z-10 hover:scale-110 hover:shadow-[0_0_0_1px_var(--color-ink-2)]',
        size === 'md' ? 'h-7 w-full' : 'h-6 w-full',
        STATUS_CLS[status],
        gapCause && 'shadow-[0_0_0_1.5px_var(--color-bad)]',
        pending && 'shadow-[0_0_0_1.5px_var(--color-pending)]',
      )}
    >
      {status === 'WORK' ? <span className="size-1.5 rounded-full bg-ok/80" /> : SHORT[status]}
      {cover && <span className="absolute right-0.5 bottom-0.5 size-1.5 rounded-full bg-accent" />}
      {override && <span className="absolute top-0.5 left-0.5 size-1 rounded-full bg-ink-2" />}
      {pending && <span className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-pending" />}
    </button>
  );
}

/** Coverage cell: available / required for one brand-process on one day. */
export function CoverageCell({ cov, onClick }) {
  if (!cov.operates) {
    return (
      <div className="flex h-6 items-center justify-center text-[10px] text-subtle" title={cov.closedReason === 'holiday' ? `Closed: ${cov.holiday?.name}` : 'Not operating'}>
        {cov.closedReason === 'holiday' ? <span className="text-holiday">H</span> : '·'}
      </div>
    );
  }
  const tone = cov.gap === 0 ? 'ok' : cov.available === 0 ? 'bad' : 'warn';
  const cls = { ok: 'bg-ok/[0.10] text-ok', warn: 'bg-warn-soft text-warn', bad: 'bg-bad/25 text-[#ff98a0] shadow-[0_0_0_1px_var(--color-bad)]' }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${cov.available} of ${cov.required} required${cov.covers.length ? ` · ${cov.covers.length} backup` : ''}`}
      className={cx('num relative flex h-6 w-full items-center justify-center rounded-[4px] font-mono text-[10px] font-medium hover:z-10 hover:scale-110', cls)}
    >
      {cov.available}/{cov.required}
      {cov.covers.length > 0 && <span className="absolute right-0.5 bottom-0.5 size-1 rounded-full bg-accent" />}
    </button>
  );
}

export function statusLabel(status) {
  return STATUS_META[status]?.label || status;
}
