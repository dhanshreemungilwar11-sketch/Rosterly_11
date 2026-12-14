import { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Pencil, CalendarDays, Users, Building2, ShieldAlert, Crown, ShieldCheck, Workflow, Repeat } from 'lucide-react';
import { useStore } from '../store/AppStore.jsx';
import { BackLink } from '../components/layout/Header.jsx';
import { usePageCrumb } from '../components/layout/crumbs.jsx';
import { Avatar, Badge, Button, Card, CardHeader, DataTable, EmptyState, Stat, SeverityBadge } from '../components/ui/index.js';
import { PodModal } from './Pods.jsx';
import { brandStaffing } from '../services/staffing.js';
import { employeeBrandIds, employeeProcessIds } from '../services/context.js';
import { standingAllocation } from '../services/resourceAllocator.js';
import { monthLabel, weekdayOf, fmtDate, WEEKDAYS } from '../lib/dates.js';
import { cx, pct, healthTone, TONES } from '../lib/util.js';

export default function PodDetail() {
  const { id } = useParams();
  const { ctx, analysis, ws, month } = useStore();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const pod = ctx.podById.get(id);
  usePageCrumb(pod?.name);
  if (!pod) return <EmptyState title="Pod not found" action={<Link to="/pods"><Button>Back to pods</Button></Link>} />;

  const lead = ctx.empById.get(pod.leadId);
  const members = ctx.activeEmployees.filter((e) => e.podId === id);
  const brands = ctx.brands.filter((b) => b.podId === id);
  const bps = ctx.bps.filter((bp) => bp.active && brands.some((b) => b.id === bp.brandId && b.status === 'active'));
  const agg = analysis.coverage.byPod.get(id) || { rate: 1, gapDays: 0, criticalDays: 0 };
  const issues = analysis.conflicts.filter((c) => (c.brandId && brands.some((b) => b.id === c.brandId)) || c.employeeIds?.some((e) => ctx.empById.get(e)?.podId === id));
  const covers = (ws.rosters[month]?.covers || []);
  const coversGiven = covers.filter((c) => ctx.empById.get(c.employeeId)?.podId === id);
  const crossPodIn = covers.filter((c) => bps.some((bp) => bp.id === c.bpId) && ctx.empById.get(c.employeeId)?.podId !== id);
  const { dates } = analysis;

  return (
    <div className="space-y-4">
      <BackLink to="/pods">Pods & Teams</BackLink>
      <Card className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <span className="flex size-12 items-center justify-center rounded-md border border-line-strong font-mono text-[13px] font-semibold" style={{ background: pod.color + '1f', color: pod.color }}>{pod.code}</span>
          <div>
            <h1 className="text-[20px] font-semibold tracking-tight text-ink">{pod.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[12.5px] text-muted">
              <Link to={`/team/${lead?.id}`} className="flex items-center gap-1.5 hover:text-ink"><Crown className="size-3 text-warn" />Lead: {lead?.name}</Link>
              <span>{pod.focus}</span>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <Button icon={CalendarDays} onClick={() => navigate(`/roster?view=pod&pod=${id}`)}>Pod roster</Button>
          <Button icon={Pencil} onClick={() => setEditing(true)}>Edit pod</Button>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`Coverage · ${monthLabel(month)}`} value={pct(agg.rate, 1)} tone={healthTone(agg.rate)} icon={ShieldCheck} sub={`${agg.gapDays} gap days · ${agg.criticalDays} uncovered`} />
        <Stat label="Employees" value={members.length} icon={Users} sub={`${members.filter((m) => m.role === 'Relief Associate').length} relief · 1 lead`} />
        <Stat label="Brands" value={brands.length} icon={Building2} sub={`${bps.length} active processes`} />
        <Stat label="Backup covers" value={coversGiven.length} icon={Repeat} sub={crossPodIn.length ? `${crossPodIn.length} received from other pods` : 'All covered within the pod'} />
      </div>

      <Card className="min-w-0">
        <CardHeader title="Daily coverage" subtitle="Processes in this pod with a gap, per day" icon={ShieldCheck} />
        <div className="overflow-x-auto p-4">
          <div className="grid min-w-[700px] gap-[3px]" style={{ gridTemplateColumns: `repeat(${dates.length}, minmax(18px,1fr))` }}>
            {dates.map((d) => {
              const gaps = bps.filter((bp) => analysis.coverage.cells.get(bp.id + '|' + d).gap > 0).length;
              const crit = bps.some((bp) => { const c = analysis.coverage.cells.get(bp.id + '|' + d); return c.gap && !c.available; });
              return (
                <button key={d} onClick={() => navigate(`/roster?view=pod&pod=${id}&date=${d}`)} title={`${fmtDate(d)}: ${gaps} gap(s)`} className="flex flex-col items-center gap-1">
                  <span className={cx('text-[10px]', weekdayOf(d) === 0 ? 'text-warn/80' : 'text-subtle')}>{WEEKDAYS[weekdayOf(d)][0]}</span>
                  <span className={cx('num flex h-7 w-full items-center justify-center rounded-[4px] text-[10.5px] font-medium', gaps ? (crit ? 'bg-bad/25 text-[#ff98a0]' : 'bg-warn-soft text-warn') : 'bg-ok/[0.1] text-ok')}>{Number(d.slice(8))}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      <div className="grid gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Team members" subtitle="Employees under this pod lead" icon={Users} />
          <DataTable
            rows={members}
            onRowClick={(e) => navigate(`/team/${e.id}`)}
            columns={[
              { key: 'name', header: 'Employee', sort: (e) => e.name, render: (e) => <div className="flex items-center gap-2"><Avatar name={e.name} size={24} /><div><div className="font-medium text-ink">{e.name}</div><div className="text-[11.5px] text-muted">{e.role}</div></div></div> },
              { key: 'brands', header: 'Brands', render: (e) => <div className="flex flex-wrap gap-1">{employeeBrandIds(ctx, e.id).map((b) => <Badge key={b}>{ctx.brandById.get(b).code}</Badge>)}{!employeeBrandIds(ctx, e.id).length && <span className="text-[12px] text-subtle">Backup pool</span>}</div> },
              { key: 'procs', header: 'Processes', render: (e) => <span className="text-[12px] text-ink-2">{employeeProcessIds(ctx, e.id).map((p) => ctx.procById.get(p).code).join(', ') || '—'}</span> },
              { key: 'alloc', header: 'Alloc.', align: 'right', sort: (e) => standingAllocation(ctx, e.id), render: (e) => <span className="num">{standingAllocation(ctx, e.id)}%</span> },
              { key: 'work', header: 'Working', align: 'right', sort: (e) => analysis.empStats.get(e.id)?.work, render: (e) => <span className="num">{analysis.empStats.get(e.id)?.work}</span> },
              { key: 'covers', header: 'Covers', align: 'right', sort: (e) => analysis.empStats.get(e.id)?.covers, render: (e) => <span className="num text-accent-strong">{analysis.empStats.get(e.id)?.covers || 0}</span> },
              { key: 'leave', header: 'Leave', align: 'right', render: (e) => <span className={cx('num', analysis.empStats.get(e.id)?.leave ? 'text-warn' : 'text-muted')}>{analysis.empStats.get(e.id)?.leave || 0}</span> },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Open issues" subtitle={`${issues.length} in ${monthLabel(month)}`} icon={ShieldAlert} />
          <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">
            {issues.map((c) => (
              <li key={c.key}>
                <button onClick={() => navigate(`/coverage?focus=${encodeURIComponent(c.key)}`)} className="flex w-full items-start gap-2 px-4 py-2.5 text-left hover:bg-surface-2">
                  <SeverityBadge severity={c.severity} />
                  <span className="min-w-0 text-[12.5px] text-ink-2">{c.title}{c.date && <span className="text-muted"> · {fmtDate(c.date)}</span>}</span>
                </button>
              </li>
            ))}
            {!issues.length && <li className="px-4 py-6 text-center text-[12.5px] text-muted">No issues in this pod.</li>}
          </ul>
        </Card>
      </div>

      <Card>
        <CardHeader title="Brands" icon={Building2} />
        <div className="grid gap-px bg-line sm:grid-cols-2 xl:grid-cols-4">
          {brands.map((b) => {
            const s = brandStaffing(ctx, b.id);
            const c = analysis.coverage.byBrand.get(b.id) || { rate: 1 };
            return (
              <Link key={b.id} to={`/brands/${b.id}`} className="bg-surface p-4 hover:bg-surface-2">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-medium text-ink">{b.name}</span>
                  <span className={cx('num text-[12px] font-medium', TONES[healthTone(c.rate)].text)}>{pct(c.rate, 1)}</span>
                </div>
                <div className="mt-1 text-[11.5px] text-muted">{s.label}</div>
                <div className="mt-2 flex items-center gap-1.5"><Workflow className="size-3 text-subtle" /><span className="text-[11.5px] text-ink-2">{s.bps.map((bp) => ctx.procById.get(bp.processId).code).join(' · ')}</span></div>
                <div className="mt-2 flex -space-x-1.5">{s.people.map((e) => <Avatar key={e.id} name={e.name} size={20} ring />)}</div>
              </Link>
            );
          })}
        </div>
      </Card>
      {editing && <PodModal pod={pod} onClose={() => setEditing(false)} />}
    </div>
  );
}
