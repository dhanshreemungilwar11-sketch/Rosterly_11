import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Check, X, CalendarClock, CalendarCheck, CalendarX, Repeat, AlertTriangle, CheckCircle2, CalendarDays, Table2, Trash2 } from 'lucide-react';
import { useStore, newId } from '../store/AppStore.jsx';
import { PageHeader, MonthSelector } from '../components/layout/Header.jsx';
import { Avatar, Badge, Button, Card, DataTable, EmptyState, Field, Input, Modal, Segmented, Select, Stat, Textarea, useConfirm, useToast } from '../components/ui/index.js';
import { buildContext, bpLabel } from '../services/context.js';
import { pendingLeaveImpact, withApprovedLeave } from '../services/conflictDetector.js';
import { repairRoster, regenerateAffected, affectedTeam } from '../services/rosterEngine.js';
import { coverageFor } from '../services/coverageValidator.js';
import { rangeDates, monthOf, fmtDate, fmtDay, monthDates, weekdayOf, monthLabel } from '../lib/dates.js';
import { cx, plural } from '../lib/util.js';

export const LEAVE_TYPES = { planned: 'Planned leave', sick: 'Sick leave', compoff: 'Comp-off', unplanned: 'Unplanned leave' };
const STATUS_TONE = { approved: 'ok', pending: 'pending', rejected: 'bad' };

/** What approving a leave does to coverage, under each approval mode. */
function useLeaveImpact(leave) {
  const { ctx, ws } = useStore();
  return useMemo(() => {
    if (!leave) return null;
    const dates = rangeDates(leave.startDate, leave.endDate);
    const gapsByMode = { approve: [], cover: [], replan: [] };
    const sim = withApprovedLeave(ctx, leave);
    const months = [...new Set(dates.map(monthOf))];
    let generated = false;
    for (const m of months) {
      const roster = ws.rosters[m];
      if (!roster || roster.status === 'not_generated') continue;
      generated = true;
      const ds = dates.filter((d) => monthOf(d) === m);
      const base = pendingLeaveImpact(ctx, roster, leave, ds);
      gapsByMode.approve.push(...base);
      const covered = repairRoster(sim, roster, ds).roster;
      const replanned = regenerateAffected(sim, roster, { employeeIds: affectedTeam(ctx, [leave.employeeId]).filter((id) => id !== leave.employeeId), dates: ds }).roster;
      for (const g of base) {
        if (coverageFor(sim, covered, g.bp, g.date).gap > 0) gapsByMode.cover.push(g);
        if (coverageFor(sim, replanned, g.bp, g.date).gap > 0) gapsByMode.replan.push(g);
      }
    }
    return { dates, gaps: gapsByMode, generated };
  }, [leave, ctx, ws]);
}

function DecisionModal({ leave, onClose }) {
  const { ctx, decideLeave } = useStore();
  const toast = useToast();
  const navigate = useNavigate();
  const impact = useLeaveImpact(leave);
  const [mode, setMode] = useState(impact?.gaps.approve.length ? 'cover' : 'approve');
  const [note, setNote] = useState('');
  const emp = ctx.empById.get(leave.employeeId);
  const days = rangeDates(leave.startDate, leave.endDate).length;

  const approve = () => {
    const res = decideLeave(leave.id, 'approved', { mode });
    const remaining = impact.gaps[mode].length;
    toast({
      type: remaining ? 'warning' : 'success',
      title: `Leave approved for ${emp.name}`,
      description: `${res.added ? `${res.added} backup cover${res.added > 1 ? 's' : ''} added. ` : ''}${remaining ? `${remaining} gap${remaining > 1 ? 's' : ''} still need attention.` : 'Coverage is intact.'}`,
      action: remaining ? { label: 'Resolve gaps', onClick: () => navigate('/coverage') } : undefined,
    });
    onClose();
  };
  const reject = () => {
    decideLeave(leave.id, 'rejected', { note });
    toast({ type: 'info', title: `Leave rejected for ${emp.name}` });
    onClose();
  };

  const MODES = [
    { value: 'approve', label: 'Approve only', hint: 'Keep the roster as is; gaps are flagged for you to resolve.' },
    { value: 'cover', label: 'Approve and auto-cover', hint: 'Keep everyone’s weekly offs; fill gaps with eligible in-pod backups.' },
    { value: 'replan', label: 'Approve and re-plan the week', hint: 'Re-plan weekly offs of co-workers on the same processes, then fill gaps.' },
  ];

  return (
    <Modal
      open
      onClose={onClose}
      title="Review leave request"
      description={`${emp.name} · ${LEAVE_TYPES[leave.type]} · ${plural(days, 'day')}`}
      icon={CalendarClock}
      size="lg"
      footer={
        <>
          <Button variant="danger-ghost" icon={X} onClick={reject} className="mr-auto">Reject</Button>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={Check} onClick={approve}>Approve</Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-3 rounded-sm border border-line bg-surface-2/50 p-3 text-[12.5px] sm:grid-cols-3">
          <div><div className="text-muted">Dates</div><div className="text-ink">{fmtDay(leave.startDate)}{leave.endDate !== leave.startDate && ` – ${fmtDay(leave.endDate)}`}</div></div>
          <div><div className="text-muted">Reason</div><div className="text-ink">{leave.reason}</div></div>
          <div><div className="text-muted">Requested</div><div className="text-ink">{fmtDate(leave.requestedAt)}</div></div>
        </div>

        <div>
          <h4 className="mb-2 text-[13px] font-semibold text-ink">Coverage impact</h4>
          {!impact.generated ? (
            <p className="text-[12.5px] text-muted">No roster has been generated for {monthLabel(monthOf(leave.startDate))} yet, so there's nothing to recalculate. The leave will be respected when the roster is generated.</p>
          ) : impact.gaps.approve.length ? (
            <div className="space-y-1.5">
              {impact.gaps.approve.map((g) => (
                <div key={g.bp.id + g.date} className="flex items-center gap-2 text-[12.5px]">
                  <AlertTriangle className={cx('size-3.5 shrink-0', g.available === 0 ? 'text-bad' : 'text-warn')} />
                  <span className="text-ink-2">{fmtDay(g.date)} · {g.label}</span>
                  <span className={cx('num ml-auto', g.available === 0 ? 'text-bad' : 'text-warn')}>{g.available}/{g.required}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="flex items-center gap-2 text-[12.5px] text-ok"><CheckCircle2 className="size-4" />No coverage impact — co-workers already cover every process on these days.</p>
          )}
        </div>

        {impact.generated && impact.gaps.approve.length > 0 && (
          <div>
            <h4 className="mb-2 text-[13px] font-semibold text-ink">How to approve</h4>
            <div className="space-y-1.5">
              {MODES.map((m) => {
                const left = impact.gaps[m.value].length;
                return (
                  <button key={m.value} onClick={() => setMode(m.value)} className={cx('flex w-full items-start gap-3 rounded-sm border px-3 py-2.5 text-left transition-colors', mode === m.value ? 'border-accent bg-accent-soft' : 'border-line-strong hover:bg-surface-2')}>
                    <span className={cx('mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border', mode === m.value ? 'border-accent' : 'border-line-strong')}>{mode === m.value && <span className="size-2 rounded-full bg-accent" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium text-ink">{m.label}</span>
                      <span className="block text-[12px] text-muted">{m.hint}</span>
                    </span>
                    <Badge tone={left ? 'warn' : 'ok'}>{left ? `${left} gap${left > 1 ? 's' : ''} remain` : 'All covered'}</Badge>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <Field label="Note (shared on rejection)"><Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" className="min-h-[56px]" /></Field>
      </div>
    </Modal>
  );
}

function AddLeaveModal({ onClose }) {
  const { ctx, commit, month } = useStore();
  const toast = useToast();
  const [f, setF] = useState({ employeeId: '', type: 'planned', startDate: `${month}-15`, endDate: `${month}-15`, reason: '', status: 'pending' });
  const [err, setErr] = useState({});
  const save = () => {
    const e = {};
    if (!f.employeeId) e.employeeId = 'Choose an employee';
    if (!f.startDate || !f.endDate) e.dates = 'Pick dates';
    else if (f.endDate < f.startDate) e.dates = 'End date is before start date';
    else if (rangeDates(f.startDate, f.endDate).length > 31) e.dates = 'Maximum 31 days per request';
    if (f.reason.trim().length < 3) e.reason = 'Add a short reason';
    const overlap = ctx.ws.leaves.find((l) => l.employeeId === f.employeeId && l.status !== 'rejected' && l.startDate <= f.endDate && l.endDate >= f.startDate);
    if (overlap) e.dates = `Overlaps an existing ${overlap.status} request (${fmtDate(overlap.startDate)}–${fmtDate(overlap.endDate)})`;
    setErr(e);
    if (Object.keys(e).length) return;
    const leave = { id: newId('lv'), ...f, reason: f.reason.trim(), status: 'pending', requestedAt: new Date().toISOString().slice(0, 10), decidedAt: null, decidedBy: null, note: '' };
    commit((w) => ({ ...w, leaves: [...w.leaves, leave] }), { type: 'upsert', collection: 'leaves', item: leave }, { type: 'leave', text: `Leave request logged for ${ctx.empById.get(f.employeeId).name} (${fmtDate(f.startDate)}–${fmtDate(f.endDate)})`, link: '/leave' });
    toast({ title: 'Leave request added', description: f.status === 'approved' ? 'Review its impact to approve it.' : 'It is waiting for approval.' });
    onClose(f.status === 'approved' ? leave : null);
  };
  return (
    <Modal open onClose={() => onClose()} title="Add leave" description="Log a request. Approval shows its coverage impact first." icon={Plus} footer={<><Button variant="ghost" onClick={() => onClose()}>Cancel</Button><Button variant="primary" onClick={save}>{f.status === 'approved' ? 'Continue to approval' : 'Add request'}</Button></>}>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Employee" required error={err.employeeId} className="md:col-span-2"><Select value={f.employeeId} onChange={(v) => setF({ ...f, employeeId: v })} placeholder="Select employee" invalid={!!err.employeeId} options={ctx.activeEmployees.map((e) => ({ value: e.id, label: `${e.name} · ${ctx.podById.get(e.podId).name}` }))} /></Field>
        <Field label="Leave type"><Select value={f.type} onChange={(v) => setF({ ...f, type: v })} options={Object.entries(LEAVE_TYPES).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label="Then"><Select value={f.status} onChange={(v) => setF({ ...f, status: v })} options={[{ value: 'pending', label: 'Keep as pending' }, { value: 'approved', label: 'Review & approve now' }]} /></Field>
        <Field label="Start date" error={err.dates}><Input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value, endDate: f.endDate < e.target.value ? e.target.value : f.endDate })} invalid={!!err.dates} /></Field>
        <Field label="End date"><Input type="date" value={f.endDate} min={f.startDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></Field>
        <Field label="Reason" required error={err.reason} className="md:col-span-2"><Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} invalid={!!err.reason} placeholder="e.g. Family function" /></Field>
      </div>
    </Modal>
  );
}

export default function Leave() {
  const { ctx, ws, month, remove, analysis } = useStore();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'pending';
  const [view, setView] = useState('table');
  const [emp, setEmp] = useState('');
  const [type, setType] = useState('');
  const [reviewing, setReviewing] = useState(null);
  const [adding, setAdding] = useState(false);

  const counts = { pending: 0, approved: 0, rejected: 0 };
  for (const l of ws.leaves) counts[l.status] = (counts[l.status] || 0) + 1;
  const monthApprovedDays = ws.leaves.filter((l) => l.status === 'approved').reduce((s, l) => s + rangeDates(l.startDate, l.endDate).filter((d) => monthOf(d) === month).length, 0);
  const compoffs = ws.leaves.filter((l) => l.type === 'compoff' && l.status !== 'rejected').length;

  const rows = ws.leaves
    .filter((l) => tab === 'all' || l.status === tab)
    .filter((l) => !emp || l.employeeId === emp)
    .filter((l) => !type || l.type === type)
    .map((l) => ({ ...l, days: rangeDates(l.startDate, l.endDate).length, emp: ctx.empById.get(l.employeeId), risk: analysis.conflicts.find((c) => c.leaveId === l.id) }));

  const del = async (l) => {
    const ok = await confirm({ title: 'Delete this leave record?', message: `${ctx.empById.get(l.employeeId).name} · ${fmtDate(l.startDate)}–${fmtDate(l.endDate)}. ${l.status === 'approved' ? 'They will be rostered as working again on those days.' : ''}`, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    remove('leaves', l.id, `Deleted ${l.status} leave for ${ctx.empById.get(l.employeeId).name} (${fmtDate(l.startDate)}–${fmtDate(l.endDate)})`);
    toast({ title: 'Leave record deleted' });
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Leave Management" description="Approve requests with their coverage impact in view. Approved leave is applied to the roster immediately." actions={<><MonthSelector /><Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>Add leave</Button></>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Pending requests" value={counts.pending} icon={CalendarClock} tone={counts.pending ? 'pending' : undefined} sub={`${analysis.conflicts.filter((c) => c.type === 'PENDING_LEAVE_RISK').length} would open gaps`} onClick={() => setParams({ tab: 'pending' })} />
        <Stat label={`Leave days · ${monthLabel(month)}`} value={monthApprovedDays} icon={CalendarCheck} sub="Approved, across all employees" onClick={() => setParams({ tab: 'approved' })} />
        <Stat label="Rejected" value={counts.rejected} icon={CalendarX} onClick={() => setParams({ tab: 'rejected' })} />
        <Stat label="Comp-offs" value={compoffs} icon={Repeat} sub="For holidays or extra days worked" />
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <Segmented value={tab} onChange={(v) => setParams({ tab: v })} options={[{ value: 'pending', label: 'Pending', count: counts.pending }, { value: 'approved', label: 'Approved', count: counts.approved }, { value: 'rejected', label: 'Rejected', count: counts.rejected }, { value: 'all', label: 'All', count: ws.leaves.length }]} />
          <Select className="w-48" value={emp} onChange={setEmp} placeholder="All employees" options={ctx.employees.map((e) => ({ value: e.id, label: e.name }))} />
          <Select className="w-40" value={type} onChange={setType} placeholder="All types" options={Object.entries(LEAVE_TYPES).map(([value, label]) => ({ value, label }))} />
          <Segmented className="ml-auto" value={view} onChange={setView} options={[{ value: 'table', label: 'List', icon: Table2 }, { value: 'calendar', label: 'Calendar', icon: CalendarDays }]} />
        </div>
        {view === 'table' ? (
          <DataTable
            rows={rows}
            initialSort={{ key: 'start', dir: 'asc' }}
            empty={<EmptyState icon={CalendarCheck} title={tab === 'pending' ? 'No pending requests' : 'No leave records'}>{tab === 'pending' ? 'All caught up.' : 'Nothing matches these filters.'}</EmptyState>}
            columns={[
              { key: 'emp', header: 'Employee', sort: (r) => r.emp?.name, render: (r) => <button onClick={() => navigate(`/team/${r.employeeId}`)} className="flex items-center gap-2 text-left"><Avatar name={r.emp?.name} size={24} /><div><div className="font-medium text-ink hover:text-accent-strong">{r.emp?.name}</div><div className="text-[11.5px] text-muted">{ctx.podById.get(r.emp?.podId)?.name}</div></div></button> },
              { key: 'type', header: 'Type', sort: (r) => r.type, render: (r) => <span className="text-ink-2">{LEAVE_TYPES[r.type]}</span> },
              { key: 'start', header: 'Start', sort: (r) => r.startDate, render: (r) => <span className="text-ink-2">{fmtDay(r.startDate)}</span> },
              { key: 'end', header: 'End', sort: (r) => r.endDate, render: (r) => <span className="text-ink-2">{fmtDay(r.endDate)}</span> },
              { key: 'days', header: 'Days', align: 'right', sort: (r) => r.days, render: (r) => <span className="num">{r.days}</span> },
              { key: 'reason', header: 'Reason', render: (r) => <div className="max-w-[240px]"><div className="truncate text-ink-2">{r.reason}</div>{r.note && <div className="truncate text-[11.5px] text-muted">Note: {r.note}</div>}</div> },
              { key: 'impact', header: 'Coverage', render: (r) => r.status === 'pending' ? (r.risk ? <Badge tone="warn">Opens gaps</Badge> : <Badge tone="ok">No impact</Badge>) : <span className="text-[12px] text-subtle">—</span> },
              { key: 'status', header: 'Status', sort: (r) => r.status, render: (r) => <Badge tone={STATUS_TONE[r.status]} dot>{r.status[0].toUpperCase() + r.status.slice(1)}</Badge> },
              {
                key: 'actions', header: '', render: (r) => (
                  <div className="flex justify-end gap-1">
                    {r.status === 'pending' && <Button size="xs" variant="primary" onClick={() => setReviewing(ws.leaves.find((l) => l.id === r.id))}>Review</Button>}
                    <Button size="icon-sm" variant="ghost" icon={Trash2} aria-label="Delete leave" onClick={() => del(r)} />
                  </div>
                ),
              },
            ]}
          />
        ) : (
          <LeaveCalendar leaves={rows} onOpen={(l) => l.status === 'pending' && setReviewing(ws.leaves.find((x) => x.id === l.id))} />
        )}
      </Card>
      {reviewing && <DecisionModal leave={reviewing} onClose={() => setReviewing(null)} />}
      {adding && <AddLeaveModal onClose={(l) => { setAdding(false); if (l) setReviewing(l); }} />}
    </div>
  );
}

function LeaveCalendar({ leaves, onOpen }) {
  const { ctx, month } = useStore();
  const dates = monthDates(month);
  const lead = (weekdayOf(dates[0]) + 6) % 7;
  return (
    <div>
      <div className="grid grid-cols-7 border-b border-line">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="px-3 py-2 text-[11.5px] font-medium text-subtle">{d}</div>)}</div>
      <div className="grid grid-cols-7">
        {Array.from({ length: lead }).map((_, i) => <div key={i} className="min-h-[96px] border-r border-b border-line bg-canvas/40" />)}
        {dates.map((d) => {
          const here = leaves.filter((l) => l.startDate <= d && l.endDate >= d && l.status !== 'rejected');
          const hol = ctx.holidaysByDate.get(d)?.[0];
          return (
            <div key={d} className="min-h-[96px] border-r border-b border-line p-1.5">
              <div className="mb-1 flex items-center justify-between"><span className={cx('num text-[12px] font-medium', hol ? 'text-holiday' : 'text-ink-2')}>{Number(d.slice(8))}</span>{hol && <span className="truncate text-[10px] text-holiday">{hol.name}</span>}</div>
              <div className="space-y-0.5">
                {here.slice(0, 4).map((l) => (
                  <button key={l.id} onClick={() => onOpen(l)} className={cx('block w-full truncate rounded-[3px] px-1 py-0.5 text-left text-[10.5px] font-medium', l.status === 'approved' ? 'bg-warn-soft text-warn' : 'bg-pending-soft text-pending')} title={`${l.emp?.name} · ${LEAVE_TYPES[l.type]} · ${l.status}`}>
                    {l.emp?.name}
                  </button>
                ))}
                {here.length > 4 && <span className="text-[10.5px] text-muted">+{here.length - 4} more</span>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex gap-4 px-3 py-2 text-[11.5px] text-muted"><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-warn" />Approved</span><span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-pending" />Pending — click to review</span></div>
    </div>
  );
}
