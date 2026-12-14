import { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Pencil, CalendarDays, UserX, UserCheck, Mail, Phone, MapPin, Briefcase, CalendarClock, ShieldAlert, Users } from 'lucide-react';
import { useStore } from '../store/AppStore.jsx';
import { BackLink } from '../components/layout/Header.jsx';
import { usePageCrumb } from '../components/layout/crumbs.jsx';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, KeyValue, SeverityBadge, Progress } from '../components/ui/index.js';
import { EmployeeModal } from '../components/forms/EmployeeModal.jsx';
import { useEmployeeActions } from '../hooks/useEmployeeActions.jsx';
import { assigneesOf } from '../services/context.js';
import { allocationOf, standingAllocation } from '../services/resourceAllocator.js';
import { dayInfo, STATUS } from '../services/availability.js';
import { WEEKDAYS_LONG, weekdayOf, fmtDate, fmtDay, fmtDateLong, monthLabel, rangeDates, toISO } from '../lib/dates.js';
import { cx } from '../lib/util.js';
import { statusLabel } from '../components/roster/cells.jsx';

const DAY_TONE = { WORK: 'bg-ok/70', WO: 'bg-off', OFF: 'bg-surface-3', HOLIDAY: 'bg-holiday', LEAVE: 'bg-warn', COMPOFF: 'bg-warn', UNAVAILABLE: 'bg-surface-3', INACTIVE: 'bg-surface-3' };
const LEAVE_TONE = { approved: 'ok', pending: 'pending', rejected: 'bad' };
const LEAVE_TYPE = { planned: 'Planned', sick: 'Sick', compoff: 'Comp-off', unplanned: 'Unplanned' };

export default function EmployeeProfile() {
  const { id } = useParams();
  const { ctx, ws, analysis, month } = useStore();
  const navigate = useNavigate();
  const { toggleActive } = useEmployeeActions();
  const [editing, setEditing] = useState(false);
  const emp = ctx.empById.get(id);
  usePageCrumb(emp?.name);
  if (!emp) return <EmptyState title="Employee not found" action={<Link to="/team"><Button>Back to team</Button></Link>} />;

  const roster = ws.rosters[month];
  const pod = ctx.podById.get(emp.podId);
  const lead = ctx.empById.get(pod?.leadId);
  const assigns = (ctx.assignmentsByEmp.get(emp.id) || []).map((a) => ({ a, bp: ctx.bpById.get(a.bpId) }));
  const st = analysis.empStats.get(emp.id) || { work: 0, wo: 0, leave: 0, covers: 0, holidayWorked: 0, avgLoad: 0 };
  const alloc = standingAllocation(ctx, emp.id);
  const dates = analysis.dates;
  const lead0 = (weekdayOf(dates[0]) + 6) % 7;
  const infos = dates.map((d) => ({ d, ...dayInfo(ctx, roster, emp.id, d) }));
  const weeklyOffs = infos.filter((i) => i.status === STATUS.WO);
  const today = toISO(new Date());
  const start = today > dates[0] && today <= dates.at(-1) ? today : dates[0];
  const upcoming = infos.filter((i) => i.d >= start && i.status === STATUS.WORK).slice(0, 7);
  const leaves = ws.leaves.filter((l) => l.employeeId === emp.id).sort((a, b) => b.startDate.localeCompare(a.startDate));
  const issues = analysis.conflicts.filter((c) => c.employeeIds?.includes(emp.id));
  const coworkers = [...new Set(assigns.flatMap(({ bp }) => assigneesOf(ctx, bp.id).map((e) => e.id)))].filter((x) => x !== emp.id);

  return (
    <div className="space-y-4">
      <BackLink to="/team">Team Management</BackLink>
      <Card className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <Avatar name={emp.name} size={52} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[20px] font-semibold tracking-tight text-ink">{emp.name}</h1>
              <Badge tone={emp.status === 'active' ? 'ok' : 'off'} dot>{emp.status === 'active' ? 'Active' : 'Inactive'}</Badge>
              {assigns.length > 0 && new Set(assigns.map(({ bp }) => bp.brandId)).size === 1 && assigns.every(({ bp }) => assigneesOf(ctx, bp.id).length === 1) && <Badge tone="accent">Single-resource owner</Badge>}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-muted">
              <span>{emp.role} · <span className="font-mono">{emp.code}</span></span>
              <Link to={`/pods/${pod.id}`} className="flex items-center gap-1.5 hover:text-ink"><span className="size-2 rounded-[2px]" style={{ background: pod.color }} />{pod.name}</Link>
              <span className="flex items-center gap-1"><Mail className="size-3" />{emp.email}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button icon={CalendarDays} onClick={() => navigate(`/roster?view=employee&emp=${emp.id}`)}>View in roster</Button>
          <Button icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>
          <Button variant={emp.status === 'active' ? 'danger-ghost' : 'secondary'} icon={emp.status === 'active' ? UserX : UserCheck} onClick={() => toggleActive(emp)}>{emp.status === 'active' ? 'Deactivate' : 'Reactivate'}</Button>
        </div>
      </Card>

      <div className="grid gap-3 xl:grid-cols-3">
        <div className="space-y-3">
          <Card>
            <CardHeader title="Work information" icon={Briefcase} />
            <div className="p-4">
              <KeyValue
                items={[
                  ['Pod lead', emp.role === 'Pod Lead' ? 'Leads this pod' : <Link className="hover:text-accent-strong" to={`/team/${lead?.id}`}>{lead?.name}</Link>],
                  ['Phone', <span className="flex items-center gap-1.5"><Phone className="size-3 text-subtle" />{emp.phone || '—'}</span>],
                  ['Location', <span className="flex items-center gap-1.5"><MapPin className="size-3 text-subtle" />{emp.location}</span>],
                  ['Joined', fmtDateLong(emp.joinDate)],
                  ['Availability', ctx.calById.get(emp.availability)?.days.length === 7 ? 'Any day of the week' : ctx.calById.get(emp.availability)?.name],
                  ['Weekly offs', `${emp.weeklyOffs ?? ctx.settings.weeklyOffsPerWeek} per week${emp.weeklyOffs == null ? ' (default)' : ''}`],
                  ['Preferred off', (emp.preferredOffDays || []).map((d) => WEEKDAYS_LONG[d]).join(', ') || 'No preference'],
                  ['Trained on', <div className="flex flex-wrap gap-1">{emp.skills.map((s) => <Badge key={s}>{ctx.procById.get(s)?.code}</Badge>)}</div>],
                ]}
              />
              <div className="mt-4">
                <div className="mb-1.5 flex justify-between text-[12px]"><span className="text-muted">Standing allocation</span><span className={cx('num font-medium', alloc > 100 ? 'text-bad' : 'text-ink')}>{alloc}%</span></div>
                <Progress value={alloc / 100} tone={alloc > 100 ? 'bad' : alloc > 90 ? 'warn' : 'accent'} />
                {emp.baseLoad > 0 && <div className="mt-1 text-[11.5px] text-subtle">Includes {emp.baseLoad}% base duties</div>}
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Assigned brands & processes" subtitle={`${assigns.length} assignment${assigns.length === 1 ? '' : 's'}`} icon={Users} />
            <ul className="divide-y divide-line">
              {assigns.map(({ a, bp }) => {
                const others = assigneesOf(ctx, bp.id).filter((e) => e.id !== emp.id);
                return (
                  <li key={a.id} className="px-4 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Link to={`/brands/${bp.brandId}`} className="truncate text-[13px] font-medium text-ink hover:text-accent-strong">{ctx.brandById.get(bp.brandId).name}</Link>
                      <span className="num text-[12px] text-muted">{allocationOf(ctx, a)}%</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11.5px] text-muted">
                      <span style={{ color: ctx.procById.get(bp.processId).color }}>{ctx.procById.get(bp.processId).name}</span>
                      <span>· {ctx.calById.get(bp.calendarId)?.short}</span>
                      <span>· {ctx.shiftById.get(bp.shiftId)?.name}</span>
                      <span>· {others.length ? `shared with ${others.map((o) => o.name.split(' ')[0]).join(', ')}` : 'sole owner'}</span>
                    </div>
                  </li>
                );
              })}
              {!assigns.length && <li className="px-4 py-4 text-[12.5px] text-muted">No queue assignments. {emp.role === 'Pod Lead' ? 'Supervises the pod and acts as a backup.' : 'Available as a backup for trained processes.'}</li>}
            </ul>
            {coworkers.length > 0 && <div className="border-t border-line px-4 py-2.5 text-[12px] text-muted">Works alongside {coworkers.map((c) => ctx.empById.get(c)?.name).join(', ')}</div>}
          </Card>
        </div>

        <div className="space-y-3 xl:col-span-2">
          <Card>
            <CardHeader title={`Monthly attendance · ${monthLabel(month)}`} subtitle={roster ? 'From the generated roster' : 'No roster generated for this month'} icon={CalendarDays} />
            <div className="grid gap-4 p-4 lg:grid-cols-[1fr_260px]">
              <div>
                <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[10.5px] text-subtle">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
                <div className="grid grid-cols-7 gap-1">
                  {Array.from({ length: lead0 }).map((_, i) => <span key={i} />)}
                  {infos.map((i) => (
                    <button key={i.d} onClick={() => navigate(`/roster?view=employee&emp=${emp.id}`)} title={`${fmtDay(i.d)}: ${statusLabel(i.status)}${i.covers.length ? ' + backup' : ''}`} className={cx('relative flex h-9 items-center justify-center rounded-xs text-[11.5px] font-medium', DAY_TONE[i.status], i.status === 'WORK' ? 'text-[#05261a]' : 'text-ink', i.pending && 'ring-2 ring-pending')}>
                      {Number(i.d.slice(8))}
                      {i.covers.length > 0 && <span className="absolute right-1 bottom-1 size-1.5 rounded-full bg-accent" />}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 content-start gap-2">
                {[['Working days', st.work], ['Off / rest', st.wo], ['Leave days', st.leave], ['Backup covers', st.covers], ['Holidays worked', st.holidayWorked], ['Avg day load', `${st.avgLoad}%`]].map(([l, v]) => (
                  <div key={l} className="rounded-sm border border-line bg-surface-2/50 px-3 py-2">
                    <div className="num text-[17px] font-semibold text-ink">{v}</div>
                    <div className="text-[11px] text-muted">{l}</div>
                  </div>
                ))}
                {st.holidayWorked > 0 && <p className="col-span-2 text-[11.5px] text-muted">Eligible for {st.holidayWorked} comp-off{st.holidayWorked > 1 ? 's' : ''} for public holidays worked.</p>}
              </div>
            </div>
          </Card>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader title="Weekly-off schedule" subtitle={`${weeklyOffs.length} weekly offs this month`} icon={CalendarClock} />
              <ul className="divide-y divide-line">
                {weeklyOffs.map((i) => {
                  const pref = (emp.preferredOffDays || []).includes(weekdayOf(i.d));
                  return (
                    <li key={i.d} className="flex items-center justify-between px-4 py-2 text-[12.5px]">
                      <span className="text-ink">{fmtDay(i.d)}</span>
                      <span className="flex items-center gap-1.5">
                        {i.override && <Badge>Manual</Badge>}
                        <Badge tone={pref ? 'ok' : 'neutral'}>{pref ? 'Preferred day' : 'Moved for coverage'}</Badge>
                      </span>
                    </li>
                  );
                })}
                {!weeklyOffs.length && <li className="px-4 py-4 text-[12.5px] text-muted">{infos.some((i) => i.status === 'OFF') ? 'Rest days come from brand calendars (e.g. Sundays closed).' : 'No weekly offs assigned yet.'}</li>}
              </ul>
            </Card>
            <Card>
              <CardHeader title="Upcoming shifts" subtitle={`Next working days in ${monthLabel(month)}`} icon={Briefcase} />
              <ul className="divide-y divide-line">
                {upcoming.map((i) => {
                  const shifts = [...i.duties.map((bp) => ctx.shiftById.get(bp.shiftId)), ...i.covers.map((c) => ctx.shiftById.get(ctx.bpById.get(c.bpId).shiftId))].filter(Boolean);
                  const start = shifts.map((s) => s.start).sort()[0];
                  const end = shifts.map((s) => s.end).sort().at(-1);
                  return (
                    <li key={i.d} className="px-4 py-2 text-[12.5px]">
                      <div className="flex items-center justify-between">
                        <span className="text-ink">{fmtDay(i.d)}</span>
                        <span className="num text-muted">{start ? `${start}–${end}` : 'Supervision / relief'}</span>
                      </div>
                      <div className="mt-0.5 truncate text-[11.5px] text-muted">
                        {i.duties.map((bp) => `${ctx.brandById.get(bp.brandId).code} ${ctx.procById.get(bp.processId).code}`).join(', ')}
                        {i.covers.length > 0 && <span className="text-accent-strong"> + backup {i.covers.map((c) => `${ctx.brandById.get(ctx.bpById.get(c.bpId).brandId).code} ${ctx.procById.get(ctx.bpById.get(c.bpId).processId).code}`).join(', ')}</span>}
                      </div>
                    </li>
                  );
                })}
                {!upcoming.length && <li className="px-4 py-4 text-[12.5px] text-muted">No upcoming working days in this month.</li>}
              </ul>
            </Card>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader title="Leave history" icon={CalendarClock} action={<Link to="/leave" className="text-[12px] text-accent-strong hover:underline">Manage</Link>} />
              <ul className="divide-y divide-line">
                {leaves.map((l) => (
                  <li key={l.id} className="flex items-start justify-between gap-3 px-4 py-2.5 text-[12.5px]">
                    <div className="min-w-0">
                      <div className="text-ink">{LEAVE_TYPE[l.type]} · {l.startDate === l.endDate ? fmtDate(l.startDate) : `${fmtDate(l.startDate)}–${fmtDate(l.endDate)}`} <span className="text-muted">({rangeDates(l.startDate, l.endDate).length}d)</span></div>
                      <div className="truncate text-[11.5px] text-muted">{l.reason}</div>
                    </div>
                    <Badge tone={LEAVE_TONE[l.status]} dot>{l.status[0].toUpperCase() + l.status.slice(1)}</Badge>
                  </li>
                ))}
                {!leaves.length && <li className="px-4 py-4 text-[12.5px] text-muted">No leave on record.</li>}
              </ul>
            </Card>
            <Card>
              <CardHeader title="Scheduling issues" subtitle={monthLabel(month)} icon={ShieldAlert} />
              <ul className="divide-y divide-line">
                {issues.map((c) => (
                  <li key={c.key}>
                    <button onClick={() => navigate(`/coverage?focus=${encodeURIComponent(c.key)}`)} className="flex w-full items-start gap-2 px-4 py-2.5 text-left hover:bg-surface-2">
                      <SeverityBadge severity={c.severity} />
                      <span className="min-w-0 text-[12.5px] text-ink-2">{c.title}{c.date && <span className="text-muted"> · {fmtDate(c.date)}</span>}</span>
                    </button>
                  </li>
                ))}
                {!issues.length && <li className="px-4 py-4 text-[12.5px] text-muted">No issues involve {emp.name.split(' ')[0]} this month.</li>}
              </ul>
            </Card>
          </div>
        </div>
      </div>
      {editing && <EmployeeModal employee={emp} onClose={() => setEditing(false)} />}
    </div>
  );
}
