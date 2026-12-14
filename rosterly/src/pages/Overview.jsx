import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import {
  Users, Building2, Boxes, ShieldCheck, CalendarClock, Siren, Wand2, CalendarDays, ArrowUpRight, ShieldAlert, Clock, CalendarHeart, UserX, Gauge, FlaskConical, CheckCircle2, CalendarCheck, RefreshCw, UserCheck, Settings, Activity, ChevronRight,
} from 'lucide-react';
import { useStore } from '../store/AppStore.jsx';
import { PageHeader } from '../components/layout/Header.jsx';
import { Button, Card, CardHeader, Stat, Badge, EmptyState } from '../components/ui/index.js';
import { ChartTooltip, ChartLegend, MeterList, axisProps, CHART } from '../components/charts/ChartKit.jsx';
import { RosterStatusBadge } from '../components/roster/RosterStatus.jsx';
import { useRosterActions } from '../hooks/useRosterActions.jsx';
import { assigneesOf } from '../services/context.js';
import { fmtDate, fmtDay, monthLabel, relativeTime, rangeDates, monthOf, weekdayOf } from '../lib/dates.js';
import { cx, healthTone, TONES, pct } from '../lib/util.js';
import { operates } from '../services/calendarRules.js';

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

const ACTIVITY_ICON = { leave: CalendarCheck, rule: Settings, assign: UserCheck, roster: CalendarDays, resolve: CheckCircle2, validate: ShieldCheck, settings: Settings, update: RefreshCw, employees: Users, brands: Building2, assignments: UserCheck, holidays: CalendarHeart, leaves: CalendarCheck };

export default function Overview() {
  const { ctx, ws, analysis, month } = useStore();
  const navigate = useNavigate();
  const actions = useRosterActions();
  const { summary, coverage, conflicts, daily } = analysis;
  const roster = ws.rosters[month];
  const generated = roster && roster.status !== 'not_generated';

  const people = ctx.activeEmployees;
  const leads = people.filter((e) => e.role === 'Pod Lead').length;
  const relief = people.filter((e) => e.role === 'Relief Associate').length;
  const brandHeads = useMemo(() => {
    const m = new Map();
    for (const b of ctx.brands) {
      const set = new Set();
      for (const bp of ctx.bpsByBrand.get(b.id) || []) for (const e of assigneesOf(ctx, bp.id)) set.add(e.id);
      m.set(b.id, set.size);
    }
    return m;
  }, [ctx]);
  const activeBrands = ctx.brands.filter((b) => b.status === 'active');
  const singles = activeBrands.filter((b) => brandHeads.get(b.id) === 1).length;
  const pending = ws.leaves.filter((l) => l.status === 'pending');
  const pendingRisk = conflicts.filter((c) => c.type === 'PENDING_LEAVE_RISK').length;

  // ---- charts
  const podData = ctx.pods.map((p) => ({ name: p.name.replace(' Operations', ''), value: people.filter((e) => e.podId === p.id).length, color: p.color, id: p.id }));
  const procData = ctx.processes.map((p) => {
    const bps = ctx.bps.filter((b) => b.processId === p.id && b.active);
    const heads = new Set(bps.flatMap((b) => assigneesOf(ctx, b.id).map((e) => e.id))).size;
    return { name: p.code, full: p.name, value: heads, brands: bps.length, color: p.color };
  });
  const dayData = analysis.dates.map((d) => {
    const c = daily.get(d);
    return { name: String(Number(d.slice(8))), date: d, Working: c.WORK, 'Off / rest': c.WO + c.OFF, Leave: c.LEAVE, Holiday: c.HOLIDAY };
  });
  const brandRows = activeBrands
    .map((b) => {
      const agg = coverage.byBrand.get(b.id);
      return { key: b.id, label: b.name, value: agg?.rate ?? 1, color: TONES[healthTone(agg?.rate ?? 1)].hex, gapDays: agg?.gapDays || 0, tag: brandHeads.get(b.id) > 1 ? <Badge className="ml-1">{brandHeads.get(b.id)} people</Badge> : null };
    })
    .sort((a, b) => a.value - b.value || b.gapDays - a.gapDays)
    .slice(0, 8);
  const monthLeaves = ws.leaves.filter((l) => l.status === 'approved' && rangeDates(l.startDate, l.endDate).some((d) => monthOf(d) === month));
  const leaveTypes = [
    { key: 'planned', label: 'Planned leave' },
    { key: 'sick', label: 'Sick leave' },
    { key: 'compoff', label: 'Comp-off' },
    { key: 'unplanned', label: 'Unplanned leave' },
  ].map((t) => ({
    ...t,
    value: monthLeaves.filter((l) => l.type === t.key).reduce((s, l) => s + rangeDates(l.startDate, l.endDate).filter((d) => monthOf(d) === month).length, 0),
  }));
  const maxLeave = Math.max(1, ...leaveTypes.map((t) => t.value));

  // ---- alerts
  const alerts = useMemo(() => {
    const out = [];
    const gapsByBp = new Map();
    for (const c of conflicts) {
      if (c.type !== 'GAP' || c.acknowledged) continue;
      if (!gapsByBp.has(c.bpId)) gapsByBp.set(c.bpId, []);
      gapsByBp.get(c.bpId).push(c);
    }
    for (const [bpId, list] of gapsByBp) {
      const bp = ctx.bpById.get(bpId);
      const crit = list.some((c) => c.severity === 'critical');
      const dates = list.map((c) => c.date).sort();
      out.push({
        key: 'gap' + bpId, tone: crit ? 'bad' : 'warn', icon: crit ? Siren : ShieldAlert,
        title: `${ctx.brandById.get(bp.brandId).name} · ${ctx.procById.get(bp.processId).name}`,
        text: `${crit ? 'No coverage' : 'Understaffed'} on ${list.length} day${list.length > 1 ? 's' : ''} (${dates.length > 2 ? `${fmtDate(dates[0])}–${fmtDate(dates.at(-1))}` : dates.map((d) => fmtDate(d)).join(', ')})`,
        to: `/coverage?focus=${encodeURIComponent(list[0].key)}`, sort: crit ? 0 : 1,
      });
    }
    for (const c of conflicts.filter((c) => (c.type === 'SHIFT_CLASH_STANDING' || c.type === 'OVERLOAD' || c.type === 'SHIFT_CLASH') && !c.acknowledged)) {
      out.push({ key: c.key, tone: 'warn', icon: Clock, title: c.title, text: 'Overlapping responsibilities or incompatible shifts', to: `/coverage?focus=${encodeURIComponent(c.key)}`, sort: 2 });
    }
    if (pending.length) out.push({ key: 'pending', tone: 'pending', icon: CalendarClock, title: `${pending.length} leave request${pending.length > 1 ? 's' : ''} awaiting approval`, text: pendingRisk ? `${pendingRisk} would open coverage gaps if approved` : 'None of them open coverage gaps', to: '/leave', sort: 3 });
    for (const c of conflicts.filter((c) => c.type === 'OVER_ALLOCATED')) out.push({ key: c.key, tone: 'pending', icon: Gauge, title: c.title, text: 'Allocated beyond capacity', to: '/allocation', sort: 4 });
    for (const c of conflicts.filter((c) => c.type === 'UNSTAFFED')) out.push({ key: c.key, tone: 'bad', icon: UserX, title: c.title, text: 'Process has no assigned employee', to: '/allocation', sort: 0 });
    const hols = ws.holidays.filter((h) => monthOf(h.date) === month).sort((a, b) => a.date.localeCompare(b.date));
    for (const h of hols) {
      const affected = ctx.bps.filter((bp) => !h.brandIds.length || h.brandIds.includes(bp.brandId));
      const running = affected.filter((bp) => operates(ctx, bp, h.date)).length;
      out.push({ key: h.id, tone: 'holiday', icon: CalendarHeart, title: `${h.name} · ${fmtDay(h.date)}`, text: `${running} process${running === 1 ? '' : 'es'} keep running, ${affected.length - running} close`, to: '/holidays', sort: 5 });
    }
    return out.sort((a, b) => a.sort - b.sort);
  }, [conflicts, ctx, pending.length, pendingRisk, ws.holidays, month]);

  const podHealth = ctx.pods.map((p) => {
    const agg = coverage.byPod.get(p.id) || { rate: 1, gapDays: 0 };
    return { key: p.id, label: p.name, value: agg.rate, color: TONES[healthTone(agg.rate)].hex, swatch: p.color };
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${greeting()}, ${ws.settings.user.name}.`}
        description={`Here's your workforce and coverage overview for ${monthLabel(month)}.`}
        actions={
          <>
            <Button icon={CalendarDays} onClick={() => navigate('/roster')}>Open roster</Button>
            <Button variant="primary" icon={Wand2} onClick={actions.generate}>{generated ? 'Regenerate roster' : 'Generate roster'}</Button>
          </>
        }
      />

      {/* Roster status strip */}
      <Card className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px]">
          <span className="font-medium text-ink">{monthLabel(month)} roster</span>
          <RosterStatusBadge roster={roster} />
          {generated ? (
            <>
              <span className="text-muted">Version {roster.version}</span>
              <span className="text-muted">Generated {relativeTime(roster.generatedAt)}</span>
              <span className="text-muted">{roster.covers.length} backup covers</span>
              {roster.publishedAt && roster.status === 'published' && <span className="text-muted">Published {relativeTime(roster.publishedAt)}</span>}
            </>
          ) : (
            <span className="text-muted">No roster for this month yet. Generate one to see coverage.</span>
          )}
        </div>
        {generated && (
          <div className="flex items-center gap-2">
            <Button size="sm" icon={ShieldCheck} onClick={actions.validate}>Validate</Button>
            <Button size="sm" variant={roster.status === 'validated' ? 'primary' : 'secondary'} onClick={actions.publish} disabled={roster.status === 'published' && !roster.changesSincePublish}>
              {roster.status === 'published' ? (roster.changesSincePublish ? 'Republish' : 'Published') : 'Publish'}
            </Button>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Total employees" value={people.length} icon={Users} sub={`${leads} pod leads · ${relief} relief`} onClick={() => navigate('/team')} />
        <Stat label="Active brands" value={activeBrands.length} icon={Building2} sub={`${singles} single-resource · ${activeBrands.length - singles} team`} onClick={() => navigate('/brands')} />
        <Stat label="Operational pods" value={ctx.pods.length} icon={Boxes} sub={`${ctx.bps.filter((b) => b.active).length} brand processes`} onClick={() => navigate('/pods')} />
        <Stat label="Coverage rate" value={generated ? pct(coverage.rate, 1) : '—'} icon={ShieldCheck} tone={generated ? healthTone(coverage.rate) : undefined} sub={generated ? `${coverage.met.toLocaleString()} of ${coverage.required.toLocaleString()} seat-days covered` : 'Generate a roster'} onClick={() => navigate('/coverage')} />
        <Stat label="Pending leave" value={pending.length} icon={CalendarClock} tone={pending.length ? 'pending' : undefined} sub={pendingRisk ? `${pendingRisk} would open gaps` : 'No coverage risk'} onClick={() => navigate('/leave')} />
        <Stat label="Critical conflicts" value={summary.critical} icon={Siren} tone={summary.critical ? 'bad' : 'ok'} sub={`${summary.high} high · ${summary.medium} medium`} onClick={() => navigate('/coverage')} />
      </div>

      <div className="grid gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Daily roster utilisation" subtitle="Headcount by status for each day of the month" icon={Activity} action={<ChartLegend items={[{ label: 'Working', color: CHART.ok }, { label: 'Off / rest', color: CHART.off }, { label: 'Leave', color: CHART.warn }, { label: 'Holiday', color: CHART.holiday }]} />} />
          <div className="h-[250px] px-2 pt-3 pb-1">
            {generated ? (
              <ResponsiveContainer>
                <BarChart data={dayData} barCategoryGap={2} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={CHART.grid} />
                  <XAxis dataKey="name" {...axisProps} interval={1} />
                  <YAxis {...axisProps} allowDecimals={false} />
                  <RTooltip cursor={{ fill: 'rgb(255 255 255 / 0.04)' }} content={<ChartTooltip labelFormatter={(l, p) => fmtDay(p?.[0]?.payload?.date)} />} />
                  <Bar dataKey="Working" stackId="a" fill={CHART.ok} stroke={CHART.surface} strokeWidth={1} />
                  <Bar dataKey="Off / rest" stackId="a" fill={CHART.off} stroke={CHART.surface} strokeWidth={1} />
                  <Bar dataKey="Leave" stackId="a" fill={CHART.warn} stroke={CHART.surface} strokeWidth={1} />
                  <Bar dataKey="Holiday" stackId="a" fill={CHART.holiday} stroke={CHART.surface} strokeWidth={1} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState icon={CalendarDays} title="No roster yet" action={<Button variant="primary" icon={Wand2} onClick={actions.generate}>Generate roster</Button>}>Generate the {monthLabel(month)} roster to see daily utilisation.</EmptyState>
            )}
          </div>
        </Card>

        <Card className="flex flex-col">
          <CardHeader title="Operational alerts" subtitle={`${alerts.length} item${alerts.length === 1 ? '' : 's'} need attention`} icon={ShieldAlert} action={<Link to="/coverage" className="text-[12px] text-accent-strong hover:underline">View all</Link>} />
          <ul className="max-h-[262px] min-h-0 flex-1 divide-y divide-line overflow-y-auto">
            {alerts.map((a) => {
              const Icon = a.icon;
              return (
                <li key={a.key}>
                  <button onClick={() => navigate(a.to)} className="group flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-surface-2">
                    <span className={cx('mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-xs', TONES[a.tone].bg)}>
                      <Icon className={cx('size-3.5', TONES[a.tone].text)} strokeWidth={2} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-ink">{a.title}</span>
                      <span className="block truncate text-[12px] text-muted">{a.text}</span>
                    </span>
                    <ChevronRight className="mt-1 size-3.5 shrink-0 text-subtle group-hover:text-ink" />
                  </button>
                </li>
              );
            })}
            {!alerts.length && <EmptyState icon={CheckCircle2} title="All clear">No open alerts for this month.</EmptyState>}
          </ul>
        </Card>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader title="Workforce by pod" subtitle="Active employees" icon={Boxes} />
          <div className="h-[200px] px-2 pt-3">
            <ResponsiveContainer>
              <BarChart data={podData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="name" {...axisProps} />
                <YAxis {...axisProps} allowDecimals={false} />
                <RTooltip cursor={{ fill: 'rgb(255 255 255 / 0.04)' }} content={<ChartTooltip />} />
                <Bar dataKey="value" name="Employees" maxBarSize={30} radius={[4, 4, 0, 0]} onClick={(d) => navigate(`/pods/${d.id}`)} className="cursor-pointer">
                  {podData.map((d) => <Cell key={d.name} fill={d.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Allocation by process" subtitle="People assigned · brands running it" icon={Users} />
          <div className="h-[200px] px-2 pt-3">
            <ResponsiveContainer>
              <BarChart data={procData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="name" {...axisProps} />
                <YAxis {...axisProps} allowDecimals={false} />
                <RTooltip cursor={{ fill: 'rgb(255 255 255 / 0.04)' }} content={<ChartTooltip labelFormatter={(l, p) => p?.[0]?.payload?.full} formatter={(v, p) => `${v} people · ${p.payload.brands} brands`} />} />
                <Bar dataKey="value" name="Assigned" maxBarSize={30} radius={[4, 4, 0, 0]}>
                  {procData.map((d) => <Cell key={d.name} fill={d.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Coverage health by pod" subtitle="Required seat-days covered" icon={ShieldCheck} />
          <div className="p-4">{generated ? <MeterList rows={podHealth} onClick={(r) => navigate(`/pods/${r.key}`)} format={(v) => pct(v, 1)} /> : <p className="text-[12.5px] text-muted">Generate a roster to measure coverage.</p>}</div>
        </Card>

        <Card>
          <CardHeader title="Leave this month" subtitle={`${monthLeaves.length} approved requests · days by type`} icon={CalendarClock} />
          <div className="p-4">
            <MeterList rows={leaveTypes.map((t) => ({ key: t.key, label: t.label, value: t.value, color: CHART.warn }))} max={maxLeave} format={(v) => `${v} day${v === 1 ? '' : 's'}`} onClick={() => navigate('/leave')} />
          </div>
        </Card>
      </div>

      <div className="grid gap-3 xl:grid-cols-3">
        <Card>
          <CardHeader title="Brand coverage" subtitle="Lowest coverage first" icon={Building2} action={<Link to="/brands" className="text-[12px] text-accent-strong hover:underline">All brands</Link>} />
          <div className="p-4">{generated ? <MeterList rows={brandRows} onClick={(r) => navigate(`/brands/${r.key}`)} format={(v) => pct(v, 1)} /> : <p className="text-[12.5px] text-muted">Generate a roster to measure coverage.</p>}</div>
        </Card>

        <Card>
          <CardHeader title="Recent activity" icon={Activity} />
          <ul className="divide-y divide-line">
            {ws.activity.slice(0, 7).map((a) => {
              const Icon = ACTIVITY_ICON[a.type] || Activity;
              return (
                <li key={a.id}>
                  <button onClick={() => a.link && navigate(a.link)} className="flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-surface-2">
                    <Icon className="mt-0.5 size-3.5 shrink-0 text-muted" strokeWidth={2} />
                    <span className="min-w-0 flex-1 text-[12.5px] leading-snug text-ink-2">{a.text}</span>
                    <span className="shrink-0 text-[11px] text-subtle">{relativeTime(a.at)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card className="flex flex-col justify-between overflow-hidden">
          <div className="p-4">
            <div className="mb-3 flex size-8 items-center justify-center rounded-sm border border-accent/30 bg-accent-soft">
              <FlaskConical className="size-4 text-accent-strong" />
            </div>
            <h3 className="text-[14px] font-semibold text-ink">Scenario Lab</h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
              Walk through what happens when a single-resource brand owner becomes unavailable, and when one of three people on a shared process drops out. Each step runs the real engine on this month's roster.
            </p>
          </div>
          <div className="border-t border-line px-4 py-3">
            <Button variant="primary" iconRight={ArrowUpRight} onClick={() => navigate('/scenarios')}>Open Scenario Lab</Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
