import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarDays, CheckCircle2, ShieldAlert, Briefcase } from 'lucide-react';
import { useStore, newId } from '../../store/AppStore.jsx';
import { buildContext, bpLabel } from '../../services/context.js';
import { analyzeMonth, diffAnalyses } from '../../services/analysis.js';
import { dayInfo, STATUS } from '../../services/availability.js';
import { setOverride, addCover, repairRoster, emptyRoster } from '../../services/rosterEngine.js';
import { operates } from '../../services/calendarRules.js';
import { assigneesOf } from '../../services/context.js';
import { fmtDay, fmtDate, monthOf } from '../../lib/dates.js';
import { cx, pct, SEVERITY } from '../../lib/util.js';
import { Badge, Button, Modal, Select, useToast, Avatar } from '../ui/index.js';
import { statusLabel } from './cells.jsx';

const LEAVE_TYPES = [
  { value: 'planned', label: 'Planned leave' },
  { value: 'sick', label: 'Sick leave' },
  { value: 'unplanned', label: 'Unplanned leave' },
  { value: 'compoff', label: 'Comp-off' },
];

/** Edit one employee-day and preview the coverage impact before applying. */
export function CellEditor({ empId, date, onClose }) {
  const { ctx, ws, saveRoster, commit } = useStore();
  const toast = useToast();
  const navigate = useNavigate();
  const month = monthOf(date);
  const roster = ws.rosters[month] || emptyRoster(month);
  const emp = ctx.empById.get(empId);
  const info = dayInfo(ctx, roster, empId, date);
  const [action, setAction] = useState(null);
  const [leaveType, setLeaveType] = useState('sick');
  const [coverBp, setCoverBp] = useState('');

  const coverOptions = useMemo(() => {
    return ctx.bps
      .filter((bp) => bp.active && emp.skills?.includes(bp.processId) && operates(ctx, bp, date) && !assigneesOf(ctx, bp.id).some((e) => e.id === empId))
      .map((bp) => ({ value: bp.id, label: bpLabel(ctx, bp), pod: ctx.brandById.get(bp.brandId).podId }))
      .sort((a, b) => Number(b.pod === emp.podId) - Number(a.pod === emp.podId) || a.label.localeCompare(b.label));
  }, [ctx, emp, date, empId]);

  const options = [
    info.status !== STATUS.WORK && { value: 'WORK', label: 'Mark as working', hint: 'Manual override' },
    info.status !== STATUS.WO && { value: 'WO', label: 'Give a weekly off', hint: 'Manual override' },
    info.status !== STATUS.LEAVE && info.status !== STATUS.COMPOFF && { value: 'LEAVE', label: 'Mark approved leave', hint: 'Creates a leave record' },
    info.override && { value: 'CLEAR', label: 'Clear manual change', hint: 'Back to the generated plan' },
    info.status === STATUS.WORK && coverOptions.length && { value: 'COVER', label: 'Cover another process', hint: 'Temporary backup' },
  ].filter(Boolean);

  const proposal = useMemo(() => {
    if (!action) return null;
    if (action === 'LEAVE') {
      const leave = { id: newId('lv'), employeeId: empId, type: leaveType, startDate: date, endDate: date, status: 'approved', reason: 'Marked from roster', requestedAt: date, decidedAt: new Date().toISOString().slice(0, 10), decidedBy: 'Operations Manager', note: '' };
      return { ws: { ...ws, leaves: [...ws.leaves, leave] }, roster, leave };
    }
    if (action === 'COVER') return coverBp ? { ws, roster: addCover(roster, { date, employeeId: empId, bpId: coverBp }) } : null;
    return { ws, roster: setOverride(roster, empId, date, action === 'CLEAR' ? null : action) };
  }, [action, leaveType, coverBp, ws, roster, empId, date]);

  const impact = useMemo(() => {
    if (!proposal) return null;
    const before = analyzeMonth(ctx, roster, month);
    const ctxB = proposal.ws === ws ? { ...ctx, _opCache: new Map() } : buildContext(proposal.ws);
    const after = analyzeMonth(ctxB, proposal.roster, month);
    return { ...diffAnalyses(before, after), ctxB };
  }, [proposal, ctx, roster, month, ws]);

  const apply = (autoCover) => {
    let r = proposal.roster;
    if (autoCover) r = repairRoster(impact.ctxB, r, [date]).roster;
    const label = { WORK: 'marked working', WO: 'given a weekly off', LEAVE: `marked on ${leaveType === 'compoff' ? 'comp-off' : 'leave'}`, CLEAR: 'reset to the generated plan', COVER: `assigned to cover ${coverBp && bpLabel(ctx, ctx.bpById.get(coverBp))}` }[action];
    const text = `${emp.name} ${label} on ${fmtDate(date)}`;
    if (action === 'LEAVE') {
      commit((w) => ({ ...w, leaves: [...w.leaves, proposal.leave], rosters: { ...w.rosters, [month]: r } }), { type: 'upsert', collection: 'leaves', item: proposal.leave }, { type: 'leave', text, link: '/leave' });
    } else {
      saveRoster(month, r, text);
    }
    const gaps = impact.added.filter((c) => c.type === 'GAP');
    if (gaps.length && !autoCover) {
      toast({ type: 'warning', title: 'Change applied with coverage gaps', description: `${gaps.length} gap${gaps.length > 1 ? 's' : ''} opened. Resolve them before publishing.`, action: { label: 'Resolve now', onClick: () => navigate(`/coverage?focus=${encodeURIComponent(gaps[0].key)}`) } });
    } else toast({ title: 'Roster updated', description: text });
    onClose();
  };

  const blocking = impact?.blocking.length > 0;
  const newGaps = impact?.added.filter((c) => c.type === 'GAP') || [];

  return (
    <Modal
      open
      onClose={onClose}
      title={emp.name}
      description={`${fmtDay(date)} · ${ctx.podById.get(emp.podId)?.name}`}
      size="md"
      icon={CalendarDays}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          {proposal && newGaps.length > 0 && <Button onClick={() => apply(true)}>Apply & auto-cover</Button>}
          <Button variant={blocking ? 'danger' : 'primary'} disabled={!proposal} onClick={() => apply(false)}>
            {blocking ? 'Apply anyway' : 'Apply change'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-sm border border-line bg-surface-2/50 p-3">
          <Avatar name={emp.name} size={32} />
          <div className="min-w-0 flex-1 text-[12.5px]">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={{ WORK: 'ok', WO: 'off', OFF: 'off', HOLIDAY: 'holiday', LEAVE: 'warn', COMPOFF: 'warn' }[info.status] || 'off'} dot>{statusLabel(info.status)}</Badge>
              {info.override && <Badge tone="neutral">Manual change</Badge>}
              {info.pending && <Badge tone="pending">Pending leave request</Badge>}
              {info.leave && <span className="text-muted">{info.leave.reason}</span>}
            </div>
            <div className="mt-2 space-y-1">
              {info.duties.map((bp) => (
                <div key={bp.id} className="flex items-center gap-2 text-ink-2">
                  <Briefcase className="size-3 text-subtle" />
                  {bpLabel(ctx, bp)}
                  <span className="text-subtle">{ctx.shiftById.get(bp.shiftId)?.name}</span>
                </div>
              ))}
              {info.covers.map((c) => (
                <div key={c.id} className="flex items-center gap-2 text-accent-strong">
                  <Briefcase className="size-3" />
                  Backup: {bpLabel(ctx, ctx.bpById.get(c.bpId))}
                </div>
              ))}
              {!info.duties.length && !info.covers.length && <div className="text-muted">No duties this day</div>}
            </div>
          </div>
        </div>

        <div>
          <div className="label mb-2">Change</div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {options.map((o) => (
              <button
                key={o.value}
                onClick={() => setAction(o.value)}
                className={cx('rounded-sm border px-3 py-2 text-left transition-colors', action === o.value ? 'border-accent bg-accent-soft' : 'border-line-strong hover:bg-surface-2')}
              >
                <div className="text-[13px] font-medium text-ink">{o.label}</div>
                <div className="text-[11.5px] text-muted">{o.hint}</div>
              </button>
            ))}
          </div>
          {action === 'LEAVE' && (
            <div className="mt-3 max-w-xs">
              <Select value={leaveType} onChange={setLeaveType} options={LEAVE_TYPES} />
            </div>
          )}
          {action === 'COVER' && (
            <div className="mt-3">
              <Select value={coverBp} onChange={setCoverBp} placeholder="Choose a process to cover…" options={coverOptions.map((o) => ({ value: o.value, label: `${o.label}${o.pod !== emp.podId ? ' (other pod)' : ''}` }))} />
            </div>
          )}
        </div>

        {impact && (
          <div className="rounded-sm border border-line">
            <div className="flex items-center justify-between border-b border-line px-3 py-2">
              <span className="text-[12.5px] font-medium text-ink">Impact preview</span>
              <span className="num text-[12px] text-muted">
                Coverage {pct(impact.coverageBefore, 1)} <ArrowRight className="inline size-3" /> <span className={impact.coverageAfter < impact.coverageBefore ? 'text-bad' : impact.coverageAfter > impact.coverageBefore ? 'text-ok' : 'text-ink'}>{pct(impact.coverageAfter, 1)}</span>
              </span>
            </div>
            <div className="space-y-1.5 px-3 py-2.5 text-[12.5px]">
              {impact.added.slice(0, 5).map((c) => (
                <div key={c.key} className="flex items-start gap-2">
                  <ShieldAlert className={cx('mt-0.5 size-3.5 shrink-0', c.severity === 'critical' ? 'text-bad' : c.severity === 'high' ? 'text-warn' : 'text-pending')} />
                  <span className="text-ink-2">
                    <span className="text-ink">New {SEVERITY[c.severity].label.toLowerCase()}:</span> {c.title}
                    {c.date && <span className="text-muted"> · {fmtDate(c.date)}</span>}
                  </span>
                </div>
              ))}
              {impact.added.length > 5 && <div className="text-muted">and {impact.added.length - 5} more</div>}
              {impact.resolved.slice(0, 3).map((c) => (
                <div key={c.key} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-ok" />
                  <span className="text-ink-2"><span className="text-ink">Resolves:</span> {c.title}</span>
                </div>
              ))}
              {!impact.added.length && !impact.resolved.length && (
                <div className="flex items-center gap-2 text-ok">
                  <CheckCircle2 className="size-3.5" /> No coverage impact. Every process stays at its minimum.
                </div>
              )}
              {blocking && <p className="pt-1 text-[12px] text-muted">This change breaks a mandatory rule. You can still apply it — the issue will be flagged and will block publishing until resolved.</p>}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
