import { useMemo, useState } from 'react';
import { CheckCircle2, Siren } from 'lucide-react';
import { useStore } from '../../store/AppStore.jsx';
import { coverageFor } from '../../services/coverageValidator.js';
import { dayStatus, STATUS } from '../../services/availability.js';
import { emptyRoster } from '../../services/rosterEngine.js';
import { fmtDateLong, monthOf } from '../../lib/dates.js';
import { cx } from '../../lib/util.js';
import { Avatar, Badge, Button, Drawer, Modal } from '../ui/index.js';
import { ResolveGap } from '../conflicts/ResolveGap.jsx';
import { statusLabel } from './cells.jsx';

const GROUPS = [
  { key: 'WORK', label: 'Working', tone: 'ok' },
  { key: 'WO', label: 'Weekly off', tone: 'off' },
  { key: 'LEAVE', label: 'Leave & comp-off', tone: 'warn', includes: ['LEAVE', 'COMPOFF'] },
  { key: 'HOLIDAY', label: 'Holiday', tone: 'holiday' },
  { key: 'OFF', label: 'Rest day', tone: 'off', includes: ['OFF', 'UNAVAILABLE'] },
];

/** Side panel for one date: coverage of every process in scope plus who is in or out. */
export function DayPanel({ date, bpIds, employeeIds, onClose, onEditCell }) {
  const { ctx, ws, analysis } = useStore();
  const [resolving, setResolving] = useState(null);
  const month = monthOf(date);
  const roster = ws.rosters[month] || emptyRoster(month);
  const holiday = ctx.holidaysByDate.get(date)?.[0];

  const rows = useMemo(() => {
    return bpIds
      .map((id) => ctx.bpById.get(id))
      .map((bp) => ({ bp, cov: coverageFor(ctx, roster, bp, date) }))
      .filter((r) => r.cov.operates)
      .sort((a, b) => b.cov.gap - a.cov.gap || a.cov.available - b.cov.available);
  }, [bpIds, ctx, roster, date]);

  const people = employeeIds.map((id) => ({ emp: ctx.empById.get(id), status: dayStatus(ctx, roster, id, date) })).filter((p) => p.emp?.status === 'active');
  const met = rows.filter((r) => r.cov.gap === 0).length;
  const conflictFor = (bp) => analysis.conflicts.find((c) => c.key === `GAP|${bp.id}|${date}`);

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        width={480}
        title={fmtDateLong(date)}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {holiday && <Badge tone="holiday">{holiday.name}</Badge>}
            <span>{met} of {rows.length} processes covered</span>
          </span>
        }
      >
        <div className="grid grid-cols-4 border-b border-line text-center">
          {[
            ['Working', people.filter((p) => p.status === STATUS.WORK).length, 'text-ok'],
            ['Weekly off', people.filter((p) => p.status === STATUS.WO).length, 'text-ink'],
            ['Leave', people.filter((p) => p.status === STATUS.LEAVE || p.status === STATUS.COMPOFF).length, 'text-warn'],
            ['Gaps', rows.filter((r) => r.cov.gap > 0).length, rows.some((r) => r.cov.gap > 0) ? 'text-bad' : 'text-ink'],
          ].map(([l, v, c]) => (
            <div key={l} className="border-r border-line py-3 last:border-0">
              <div className={cx('num text-[18px] font-semibold', c)}>{v}</div>
              <div className="text-[11px] text-muted">{l}</div>
            </div>
          ))}
        </div>

        <section className="px-5 py-4">
          <h3 className="label mb-2">Process coverage</h3>
          <ul className="space-y-1.5">
            {rows.map(({ bp, cov }) => {
              const brand = ctx.brandById.get(bp.brandId);
              const proc = ctx.procById.get(bp.processId);
              const gap = cov.gap > 0;
              return (
                <li key={bp.id} className={cx('rounded-sm border px-3 py-2', gap ? (cov.available ? 'border-warn/30 bg-warn-soft' : 'border-bad/30 bg-bad-soft') : 'border-line')}>
                  <div className="flex items-center gap-2">
                    {gap ? <Siren className={cx('size-3.5 shrink-0', cov.available ? 'text-warn' : 'text-bad')} /> : <CheckCircle2 className="size-3.5 shrink-0 text-ok" />}
                    <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">
                      {brand.name} <span className="text-muted">· {proc.code}</span>
                    </span>
                    <span className={cx('num text-[12px] font-medium', gap ? 'text-bad' : 'text-ok')}>
                      {cov.available}/{cov.required}
                    </span>
                    {gap && (
                      <Button size="xs" variant="primary" onClick={() => setResolving(bp.id)}>
                        Resolve
                      </Button>
                    )}
                  </div>
                  <div className="mt-1 truncate pl-5.5 text-[11.5px] text-muted">
                    {[...cov.workers.map((id) => ctx.empById.get(id)?.name), ...cov.covers.map((c) => `${ctx.empById.get(c.employeeId)?.name} (backup)`)].join(', ') || 'Nobody available'}
                    {cov.absent.length > 0 && <span className="text-subtle"> · out: {cov.absent.map((a) => `${ctx.empById.get(a.employeeId)?.name.split(' ')[0]} (${statusLabel(a.status).toLowerCase()})`).join(', ')}</span>}
                  </div>
                </li>
              );
            })}
            {!rows.length && <li className="text-[12.5px] text-muted">No process in this view operates on this day.</li>}
          </ul>
        </section>

        <section className="border-t border-line px-5 py-4">
          <h3 className="label mb-2">People</h3>
          {GROUPS.map((g) => {
            const list = people.filter((p) => (g.includes || [g.key]).includes(p.status));
            if (!list.length) return null;
            return (
              <div key={g.key} className="mb-3">
                <div className="mb-1.5 flex items-center gap-2 text-[12px] text-muted">
                  <Badge tone={g.tone} dot>{g.label}</Badge> {list.length}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((p) => (
                    <button key={p.emp.id} onClick={() => onEditCell(p.emp.id, date)} className="flex items-center gap-1.5 rounded-sm border border-line bg-surface-2 py-1 pr-2 pl-1 text-[12px] text-ink-2 hover:border-line-strong hover:text-ink">
                      <Avatar name={p.emp.name} size={18} />
                      {p.emp.name}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      </Drawer>
      {resolving && (
        <Modal open onClose={() => setResolving(null)} title="Resolve coverage gap" size="lg">
          <ResolveGap bpId={resolving} date={date} conflict={conflictFor(ctx.bpById.get(resolving))} />
        </Modal>
      )}
    </>
  );
}
