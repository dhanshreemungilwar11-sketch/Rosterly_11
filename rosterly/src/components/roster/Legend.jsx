import { cx } from '../../lib/util.js';

export const LEGEND = [
  { key: 'WORK', label: 'Working', cls: 'bg-ok/80' },
  { key: 'WO', label: 'Weekly off / rest day', cls: 'bg-off' },
  { key: 'LEAVE', label: 'Leave / comp-off', cls: 'bg-warn' },
  { key: 'HOLIDAY', label: 'Public holiday', cls: 'bg-holiday' },
  { key: 'GAP', label: 'Coverage gap', cls: 'bg-bad' },
  { key: 'PENDING', label: 'Pending approval', cls: 'bg-pending' },
  { key: 'COVER', label: 'Backup cover', cls: 'bg-accent' },
];

export function Legend({ vertical, className }) {
  return (
    <div className={cx(vertical ? 'grid grid-cols-1 gap-1.5' : 'flex flex-wrap items-center gap-x-4 gap-y-1.5', 'text-[12px] text-muted', className)}>
      {LEGEND.map((l) => (
        <span key={l.key} className="inline-flex items-center gap-1.5">
          <span className={cx('size-2.5 rounded-[3px]', l.cls)} />
          {l.label}
        </span>
      ))}
    </div>
  );
}
