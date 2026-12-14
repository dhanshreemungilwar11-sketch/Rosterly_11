import { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Pencil, CalendarDays, Users, Workflow, ShieldCheck, Check, Info, CalendarRange } from 'lucide-react';
import { useStore } from '../store/AppStore.jsx';
import { BackLink } from '../components/layout/Header.jsx';
import { usePageCrumb } from '../components/layout/crumbs.jsx';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Stat } from '../components/ui/index.js';
import { BrandModal } from '../components/forms/BrandModal.jsx';
import { CoverageCell } from '../components/roster/cells.jsx';
import { brandStaffing } from '../services/staffing.js';
import { assigneesOf } from '../services/context.js';
import { WEEKDAYS, WEEKDAYS_LONG, weekdayOf, monthLabel, monthWeeks, fmtDate } from '../lib/dates.js';
import { cx, pct, healthTone, TONES } from '../lib/util.js';

export default function BrandDetail() {
  const { id } = useParams();
  const { ctx, analysis, month, ws } = useStore();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const brand = ctx.brandById.get(id);
  usePageCrumb(brand?.name);
  if (!brand) return <EmptyState title="Brand not found" action={<Link to="/brands"><Button>Back to brands</Button></Link>} />;

  const s = brandStaffing(ctx, id);
  const allBps = ctx.bpsByBrand.get(id) || [];
  const pod = ctx.podById.get(brand.podId);
  const cov = analysis.coverage.byBrand.get(id) || { rate: 1, gapDays: 0, criticalDays: 0 };
  const { dates } = analysis;
  const typicalWeek = monthWeeks(month).find((w) => w.length === 7) || monthWeeks(month)[0];
  const covers = (ws.rosters[month]?.covers || []).filter((c) => allBps.some((b) => b.id === c.bpId));
  const gaps = analysis.conflicts.filter((c) => c.brandId === id && c.type === 'GAP');

  return (
    <div className="space-y-4">
      <BackLink to="/brands">Brands & Clients</BackLink>
      <Card className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex size-12 items-center justify-center rounded-md border border-line-strong bg-surface-2 font-mono text-[13px] font-semibold text-ink">{brand.code}</div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[20px] font-semibold tracking-tight text-ink">{brand.name}</h1>
              <Badge tone={brand.status === 'active' ? 'ok' : 'off'} dot>{brand.status === 'active' ? 'Active' : 'Inactive'}</Badge>
              <Badge tone={s.single ? 'neutral' : 'accent'}>{s.label}</Badge>
            </div>
            <div className="mt-1 flex flex-wrap gap-x-4 text-[12.5px] text-muted">
              <Link to={`/pods/${pod.id}`} className="flex items-center gap-1.5 hover:text-ink"><span className="size-2 rounded-[2px]" style={{ background: pod.color }} />{pod.name}</Link>
              <span>{brand.industry}</span>
              <span>{brand.tier} tier</span>
              <span>Client since {fmtDate(brand.since, { month: 'short', year: 'numeric' })}</span>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <Button icon={CalendarDays} onClick={() => navigate(`/roster?view=brand&brand=${id}`)}>View in roster</Button>
          <Button icon={Pencil} onClick={() => setEditing(true)}>Edit brand & rules</Button>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`Coverage · ${monthLabel(month)}`} value={pct(cov.rate, 1)} tone={healthTone(cov.rate)} icon={ShieldCheck} sub={`${cov.gapDays} gap day${cov.gapDays === 1 ? '' : 's'} · ${cov.criticalDays} with no cover`} />
        <Stat label="Assigned employees" value={s.people.length} icon={Users} sub={s.single ? 'One person owns every process' : `${s.bps.length} processes between them`} />
        <Stat label="Active processes" value={s.bps.length} icon={Workflow} sub={`${s.bps.reduce((a, bp) => a + bp.minStaff, 0)} seats required per day`} />
        <Stat label="Backup covers" value={covers.length} icon={CalendarRange} sub="Days someone else covered a process" />
      </div>

      <Card>
        <CardHeader title="Staffing model" subtitle={s.description} icon={Info} />
        <div className="overflow-x-auto p-4">
          <table className="w-full min-w-[520px] text-[12.5px]">
            <thead>
              <tr className="text-left text-[11px] tracking-wide text-subtle uppercase">
                <th className="pb-2 font-medium">Process</th>
                {s.people.map((e) => <th key={e.id} className="pb-2 text-center font-medium normal-case"><Link to={`/team/${e.id}`} className="inline-flex flex-col items-center gap-1 text-ink-2 hover:text-ink"><Avatar name={e.name} size={22} />{e.name.split(' ')[0]}</Link></th>)}
                <th className="pb-2 text-right font-medium">Assigned / min</th>
              </tr>
            </thead>
            <tbody>
              {s.bps.map((bp) => {
                const as = assigneesOf(ctx, bp.id);
                return (
                  <tr key={bp.id} className="border-t border-line/60">
                    <td className="py-2"><span className="font-medium" style={{ color: ctx.procById.get(bp.processId).color }}>{ctx.procById.get(bp.processId).code}</span> <span className="text-ink-2">{ctx.procById.get(bp.processId).name}</span></td>
                    {s.people.map((e) => <td key={e.id} className="py-2 text-center">{as.some((x) => x.id === e.id) ? <Check className="mx-auto size-4 text-ok" /> : <span className="text-subtle">·</span>}</td>)}
                    <td className={cx('num py-2 text-right', as.length < bp.minStaff ? 'text-bad' : as.length === bp.minStaff ? 'text-warn' : 'text-ok')}>{as.length} / {bp.minStaff}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 text-[12px] text-muted">Amber means no spare person on that process: every weekly off or leave day needs a backup from the pod.</p>
        </div>
      </Card>

      <Card>
        <CardHeader title="Processes & operating calendars" subtitle="Each process runs on its own calendar, separate from employees' weekly offs" icon={Workflow} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-[12.5px]">
            <thead>
              <tr className="border-b border-line text-left text-[11px] tracking-wide text-subtle uppercase">
                {['Process', 'Calendar', 'Operates on', 'Shift', 'Min staff', 'Seat load', 'Assigned', `Gaps · ${monthLabel(month)}`].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {allBps.map((bp) => {
                const cal = ctx.calById.get(bp.calendarId);
                const agg = analysis.coverage.byBp.get(bp.id);
                const sh = ctx.shiftById.get(bp.shiftId);
                return (
                  <tr key={bp.id} className={cx('border-b border-line/60 last:border-0', !bp.active && 'opacity-50')}>
                    <td className="px-4 py-2.5"><div className="font-medium text-ink">{ctx.procById.get(bp.processId).name}</div>{bp.notes && <div className="text-[11.5px] text-muted">{bp.notes}</div>}</td>
                    <td className="px-4 py-2.5 text-ink-2">{cal?.name}{!bp.active && ' (off)'}</td>
                    <td className="px-4 py-2.5"><div className="flex gap-0.5">{WEEKDAYS.map((w, i) => <span key={w} className={cx('flex size-5 items-center justify-center rounded-[3px] text-[10px]', cal?.days.includes(i) ? 'bg-accent-soft text-accent-strong' : 'bg-surface-3 text-subtle')}>{w[0]}</span>)}<span className={cx('ml-1 text-[11px]', cal?.holidays === 'work' ? 'text-holiday' : 'text-subtle')}>{cal?.holidays === 'work' ? '+holidays' : ''}</span></div></td>
                    <td className="px-4 py-2.5 text-ink-2">{sh?.name} <span className="text-muted">{sh?.start}–{sh?.end}</span></td>
                    <td className="px-4 py-2.5 text-ink-2">{bp.minStaff}{Object.entries(bp.dayMins || {}).map(([d, v]) => <span key={d} className="ml-1.5 text-[11.5px] text-warn">{WEEKDAYS[d]}: {v}</span>)}</td>
                    <td className="num px-4 py-2.5 text-muted">{bp.load}%</td>
                    <td className="px-4 py-2.5">{assigneesOf(ctx, bp.id).map((e) => e.name.split(' ')[0]).join(', ') || <span className="text-bad">Nobody</span>}</td>
                    <td className={cx('num px-4 py-2.5', agg?.gapDays ? 'text-bad' : 'text-ok')}>{bp.active ? (agg?.gapDays ? `${agg.gapDays} day${agg.gapDays > 1 ? 's' : ''}` : 'None') : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-3 xl:grid-cols-[360px_1fr]">
        <Card>
          <CardHeader title="Weekly staffing schedule" subtitle={`Week of ${fmtDate(typicalWeek[0])} · available / required`} icon={CalendarDays} />
          <div className="p-4">
            <div className="grid gap-1 text-[11px]" style={{ gridTemplateColumns: `52px repeat(${typicalWeek.length}, 1fr)` }}>
              <span />
              {typicalWeek.map((d) => <span key={d} className="text-center text-subtle">{WEEKDAYS[weekdayOf(d)]}</span>)}
              {s.bps.map((bp) => (
                <div key={bp.id} className="contents">
                  <span className="self-center font-medium" style={{ color: ctx.procById.get(bp.processId).color }}>{ctx.procById.get(bp.processId).code}</span>
                  {typicalWeek.map((d) => <CoverageCell key={d} cov={analysis.coverage.cells.get(bp.id + '|' + d)} onClick={() => navigate(`/roster?view=brand&brand=${id}&date=${d}`)} />)}
                </div>
              ))}
            </div>
            <div className="mt-4 space-y-1.5 text-[12px]">
              {typicalWeek.map((d) => {
                const working = s.people.filter((e) => analysis.grid.get(e.id)?.get(d) === 'WORK');
                const off = s.people.filter((e) => analysis.grid.get(e.id)?.get(d) !== 'WORK');
                const dayCovers = covers.filter((c) => c.date === d);
                return (
                  <div key={d} className="flex gap-2">
                    <span className="w-9 shrink-0 text-subtle">{WEEKDAYS[weekdayOf(d)]}</span>
                    <span className="min-w-0 truncate text-ink-2">
                      {working.map((e) => e.name.split(' ')[0]).join(', ') || <span className="text-muted">—</span>}
                      {dayCovers.length > 0 && <span className="text-accent-strong"> + {dayCovers.map((c) => ctx.empById.get(c.employeeId)?.name.split(' ')[0]).join(', ')} (backup)</span>}
                      {off.length > 0 && <span className="text-subtle"> · off: {off.map((e) => e.name.split(' ')[0]).join(', ')}</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>

        <Card className="min-w-0">
          <CardHeader title={`Coverage status · ${monthLabel(month)}`} subtitle={gaps.length ? `${gaps.length} open gap${gaps.length > 1 ? 's' : ''}` : 'Every required day is covered'} icon={ShieldCheck} action={gaps.length > 0 && <Button size="sm" variant="primary" onClick={() => navigate(`/coverage?brand=${id}`)}>Resolve gaps</Button>} />
          <div className="overflow-x-auto p-4">
            <div className="grid min-w-[760px] gap-[3px]" style={{ gridTemplateColumns: `56px repeat(${dates.length}, minmax(20px, 1fr))` }}>
              <span />
              {dates.map((d) => <span key={d} className={cx('num text-center text-[10px]', weekdayOf(d) === 0 ? 'text-warn/80' : 'text-subtle')}>{Number(d.slice(8))}</span>)}
              {s.bps.map((bp) => (
                <div key={bp.id} className="contents">
                  <span className="self-center text-[11.5px] font-medium" style={{ color: ctx.procById.get(bp.processId).color }}>{ctx.procById.get(bp.processId).code}</span>
                  {dates.map((d) => <CoverageCell key={d} cov={analysis.coverage.cells.get(bp.id + '|' + d)} onClick={() => navigate(`/roster?view=brand&brand=${id}&date=${d}`)} />)}
                </div>
              ))}
            </div>
            {gaps.length > 0 && (
              <ul className="mt-4 space-y-1.5 text-[12.5px]">
                {gaps.slice(0, 6).map((g) => (
                  <li key={g.key}>
                    <button onClick={() => navigate(`/coverage?focus=${encodeURIComponent(g.key)}`)} className="text-left hover:underline">
                      <span className={g.severity === 'critical' ? 'text-bad' : 'text-warn'}>{fmtDate(g.date)}</span> <span className="text-ink-2">{ctx.procById.get(g.processId).name}: {g.available}/{g.required} — {g.summary}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Assigned employees" icon={Users} />
        <div className="grid gap-px bg-line sm:grid-cols-2 xl:grid-cols-3">
          {s.people.map((e) => {
            const st = analysis.empStats.get(e.id);
            const procs = s.bps.filter((bp) => assigneesOf(ctx, bp.id).some((x) => x.id === e.id));
            return (
              <Link key={e.id} to={`/team/${e.id}`} className="flex items-center gap-3 bg-surface p-4 hover:bg-surface-2">
                <Avatar name={e.name} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium text-ink">{e.name}</div>
                  <div className="truncate text-[11.5px] text-muted">{e.role} · {procs.map((bp) => ctx.procById.get(bp.processId).code).join(', ')}</div>
                  <div className="mt-0.5 text-[11.5px] text-subtle">Prefers {(e.preferredOffDays || []).map((d) => WEEKDAYS_LONG[d]).join(', ') || 'any day'} off · {st?.work} working days</div>
                </div>
              </Link>
            );
          })}
          {!s.people.length && <div className="bg-surface p-4 text-[12.5px] text-muted">Nobody assigned yet. <Link to="/allocation" className="text-accent-strong hover:underline">Assign in Resource Allocation</Link></div>}
        </div>
      </Card>

      {editing && <BrandModal brand={brand} onClose={() => setEditing(false)} />}
    </div>
  );
}
