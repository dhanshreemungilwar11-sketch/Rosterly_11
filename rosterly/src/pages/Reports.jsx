import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { Download, Gauge, ShieldCheck, CalendarClock, Siren, Repeat, CalendarHeart, Users, Building2, Workflow, Boxes, Activity, CalendarRange } from 'lucide-react';
import { useStore } from '../store/AppStore.jsx';
import { PageHeader } from '../components/layout/Header.jsx';
import { Badge, Button, Card, CardHeader, DataTable, Select, Stat } from '../components/ui/index.js';
import { ChartTooltip, ChartLegend, axisProps, CHART, SERIES } from '../components/charts/ChartKit.jsx';
import { STATUS, workedHoliday } from '../services/availability.js';
import { dailyLoad } from '../services/resourceAllocator.js';
import { assigneesOf } from '../services/context.js';
import { monthLabel, monthWeeks, WEEKDAYS, weekdayOf, fmtDate, rangeDates } from '../lib/dates.js';
import { cx, pct, downloadCSV, healthTone, TONES, SEVERITY } from '../lib/util.js';
import { CONFLICT_TYPES } from '../services/conflictDetector.js';

const LEAVE_TYPES = [
  { key: 'planned', label: 'Planned' },
  { key: 'sick', label: 'Sick' },
  { key: 'compoff', label: 'Comp-off' },
  { key: 'unplanned', label: 'Unplanned' },
];

function ExportBtn({ onClick }) {
  return <Button size="xs" variant="ghost" icon={Download} onClick={onClick}>CSV</Button>;
}

export default function Reports() {
  const { ctx, ws, analysis, month } = useStore();
  const [week, setWeek] = useState('');
  const [pod, setPod] = useState('');
  const roster = ws.rosters[month];
  const weeks = monthWeeks(month);
  const dates = week === '' ? analysis.dates : weeks[Number(week)];
  const dateSet = new Set(dates);
  const emps = ctx.activeEmployees.filter((e) => !pod || e.podId === pod);
  const bps = ctx.bps.filter((bp) => bp.active && (!pod || ctx.brandById.get(bp.brandId).podId === pod));
  const conflicts = analysis.conflicts.filter((c) => (!c.date || dateSet.has(c.date)) && (!pod || (c.brandId ? ctx.brandById.get(c.brandId)?.podId === pod : c.employeeIds?.some((id) => ctx.empById.get(id)?.podId === pod))));

  const data = useMemo(() => {
    const empRows = emps.map((e) => {
      let work = 0, off = 0, leave = 0, holiday = 0, loadSum = 0, peak = 0, streak = 0, maxStreak = 0, holWorked = 0;
      for (const d of dates) {
        const s = analysis.grid.get(e.id).get(d);
        if (s === STATUS.WORK) {
          work++;
          const l = roster ? dailyLoad(ctx, roster, e.id, d) : 0;
          loadSum += l;
          peak = Math.max(peak, l);
          streak++;
          maxStreak = Math.max(maxStreak, streak);
          if (roster && workedHoliday(ctx, roster, e.id, d)) holWorked++;
        } else {
          streak = 0;
          if (s === STATUS.WO || s === STATUS.OFF) off++;
          else if (s === STATUS.LEAVE || s === STATUS.COMPOFF) leave++;
          else if (s === STATUS.HOLIDAY) holiday++;
        }
      }
      const available = dates.length - leave - holiday;
      const covers = (roster?.covers || []).filter((c) => c.employeeId === e.id && dateSet.has(c.date)).length;
      return { e, work, off, leave, holiday, available, util: available ? work / available : 0, avgLoad: work ? Math.round(loadSum / work) : 0, peak, maxStreak, covers, holWorked };
    });

    const covOf = (list) => {
      let req = 0, met = 0, gapDays = 0;
      for (const bp of list) for (const d of dates) {
        const c = analysis.coverage.cells.get(bp.id + '|' + d);
        if (!c?.operates) continue;
        req += c.required;
        met += c.met;
        if (c.gap) gapDays++;
      }
      return { req, met, rate: req ? met / req : 1, gapDays };
    };
    const brandRows = ctx.brands.filter((b) => b.status === 'active' && (!pod || b.podId === pod)).map((b) => ({ b, ...covOf(bps.filter((bp) => bp.brandId === b.id)) })).sort((a, b) => a.rate - b.rate);
    const procRows = ctx.processes.map((p) => {
      const list = bps.filter((bp) => bp.processId === p.id);
      return { p, seats: list.reduce((s, bp) => s + bp.minStaff, 0), assigned: new Set(list.flatMap((bp) => assigneesOf(ctx, bp.id).map((x) => x.id))).size, trained: emps.filter((e) => e.skills.includes(p.id)).length, ...covOf(list) };
    });
    const podRows = ctx.pods.filter((p) => !pod || p.id === pod).map((p) => {
      const members = empRows.filter((r) => r.e.podId === p.id);
      const podBps = ctx.bps.filter((bp) => bp.active && ctx.brandById.get(bp.brandId).podId === p.id);
      const received = (roster?.covers || []).filter((c) => dateSet.has(c.date) && podBps.some((bp) => bp.id === c.bpId) && ctx.empById.get(c.employeeId)?.podId !== p.id).length;
      return {
        p, ...covOf(podBps), people: members.length,
        covers: members.reduce((s, r) => s + r.covers, 0), received,
        avgLoad: Math.round(members.reduce((s, r) => s + r.avgLoad, 0) / Math.max(1, members.length)),
        leave: members.reduce((s, r) => s + r.leave, 0),
        issues: conflicts.filter((c) => !c.acknowledged && (c.brandId ? ctx.brandById.get(c.brandId)?.podId === p.id : c.employeeIds?.some((id) => ctx.empById.get(id)?.podId === p.id))).length,
      };
    });
    const woByDay = WEEKDAYS.map((w, i) => ({ name: w, value: 0, idx: i }));
    for (const r of empRows) for (const d of dates) if (analysis.grid.get(r.e.id).get(d) === STATUS.WO) woByDay[weekdayOf(d)].value++;
    const order = [1, 2, 3, 4, 5, 6, 0];
    const leaveByPod = ctx.pods.filter((p) => !pod || p.id === pod).map((p) => {
      const row = { name: p.name.replace(' Operations', '') };
      for (const t of LEAVE_TYPES) row[t.label] = 0;
      for (const l of ws.leaves) {
        if (l.status !== 'approved' || ctx.empById.get(l.employeeId)?.podId !== p.id) continue;
        row[LEAVE_TYPES.find((t) => t.key === l.type).label] += rangeDates(l.startDate, l.endDate).filter((d) => dateSet.has(d)).length;
      }
      return row;
    });
    return { empRows, brandRows, procRows, podRows, woByDay: order.map((i) => woByDay[i]), leaveByPod, total: covOf(bps) };
  }, [emps, dates, analysis, roster, ctx, bps, pod, ws.leaves, conflicts, dateSet]);

  const { empRows, brandRows, procRows, podRows, woByDay, leaveByPod, total } = data;
  const avgUtil = empRows.reduce((s, r) => s + r.util, 0) / Math.max(1, empRows.length);
  const leaveDays = empRows.reduce((s, r) => s + r.leave, 0);
  const openConf = conflicts.filter((c) => !c.acknowledged);
  const utilData = [...empRows].sort((a, b) => b.avgLoad - a.avgLoad).map((r) => ({ name: r.e.name.split(' ')[0], full: r.e.name, value: r.avgLoad, util: r.util, color: ctx.podById.get(r.e.podId).color }));
  const label = week === '' ? monthLabel(month) : `${fmtDate(dates[0])} – ${fmtDate(dates.at(-1))}`;
  const confByType = Object.entries(CONFLICT_TYPES).map(([k, l]) => ({ k, l, ...Object.fromEntries(['critical', 'high', 'medium', 'low'].map((s) => [s, openConf.filter((c) => c.type === k && c.severity === s).length])) })).filter((r) => r.critical + r.high + r.medium + r.low > 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports & Analytics"
        description={`Utilisation, coverage, leave and workload for ${label}.`}
        actions={
          <>
            <Select className="w-52" value={week} onChange={setWeek} placeholder="Whole month" options={weeks.map((w, i) => ({ value: String(i), label: `Week ${i + 1} · ${fmtDate(w[0])}–${fmtDate(w.at(-1))}` }))} />
            <Select className="w-44" value={pod} onChange={setPod} placeholder="All pods" options={ctx.pods.map((p) => ({ value: p.id, label: p.name }))} />
            <Button icon={Download} onClick={() => downloadCSV(`rosterly-utilisation-${month}.csv`, empRows.map((r) => ({ Employee: r.e.name, Pod: ctx.podById.get(r.e.podId).name, 'Working days': r.work, 'Off days': r.off, 'Leave days': r.leave, 'Utilisation %': Math.round(r.util * 100), 'Avg load %': r.avgLoad, 'Peak load %': r.peak, 'Max consecutive days': r.maxStreak, Covers: r.covers, 'Holidays worked': r.holWorked })))}>Export all</Button>
          </>
        }
      />
      {!roster || roster.status === 'not_generated' ? <Card className="p-4 text-[12.5px] text-muted">No roster for {monthLabel(month)} — figures below reflect requirements only. Generate a roster for full analytics.</Card> : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Avg utilisation" value={pct(avgUtil)} icon={Gauge} sub="Working days ÷ available days" />
        <Stat label="Coverage" value={pct(total.rate, 1)} icon={ShieldCheck} tone={healthTone(total.rate)} sub={`${total.gapDays} process-day gaps`} />
        <Stat label="Leave days" value={leaveDays} icon={CalendarClock} sub={`${empRows.filter((r) => r.leave).length} people`} />
        <Stat label="Unresolved conflicts" value={openConf.length} icon={Siren} tone={openConf.some((c) => c.severity === 'critical') ? 'bad' : undefined} sub={`${openConf.filter((c) => c.kind === 'constraint').length} mandatory`} />
        <Stat label="Backup covers" value={empRows.reduce((s, r) => s + r.covers, 0)} icon={Repeat} sub="Temporary cover assignments" />
        <Stat label="Holiday shifts worked" value={empRows.reduce((s, r) => s + r.holWorked, 0)} icon={CalendarHeart} sub="Comp-off liability" />
      </div>

      <Card>
        <CardHeader title="Employee utilisation" subtitle="Average daily load on working days (100% = a full day of queue work)" icon={Users} action={<ChartLegend items={ctx.pods.map((p) => ({ label: p.name.replace(' Operations', ''), color: p.color }))} />} />
        <div className="h-[260px] px-2 pt-3">
          <ResponsiveContainer>
            <BarChart data={utilData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis dataKey="name" {...axisProps} interval={0} angle={-40} textAnchor="end" height={52} tick={{ fill: CHART.text, fontSize: 10.5 }} />
              <YAxis {...axisProps} unit="%" />
              <RTooltip cursor={{ fill: 'rgb(255 255 255 / 0.04)' }} content={<ChartTooltip labelFormatter={(l, p) => p?.[0]?.payload?.full} formatter={(v, p) => `${v}% load · ${Math.round(p.payload.util * 100)}% utilised`} />} />
              <Bar dataKey="value" name="Avg load" maxBarSize={18} radius={[4, 4, 0, 0]}>
                {utilData.map((d) => <Cell key={d.full} fill={d.color} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <div className="grid gap-3 xl:grid-cols-2">
        <Card>
          <CardHeader title="Brand-wise coverage" subtitle="Required seat-days covered, lowest first" icon={Building2} action={<ExportBtn onClick={() => downloadCSV(`rosterly-brand-coverage-${month}.csv`, brandRows.map((r) => ({ Brand: r.b.name, Pod: ctx.podById.get(r.b.podId).name, 'Required seat-days': r.req, Covered: r.met, 'Coverage %': (r.rate * 100).toFixed(1), 'Gap days': r.gapDays })))} />} />
          <div className="h-[280px] px-2 pt-3">
            <ResponsiveContainer>
              <BarChart data={brandRows.map((r) => ({ name: r.b.code, full: r.b.name, value: Math.round(r.rate * 1000) / 10, color: TONES[healthTone(r.rate)].hex }))} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="name" {...axisProps} interval={0} tick={{ fill: CHART.text, fontSize: 10.5 }} />
                <YAxis {...axisProps} domain={[80, 100]} unit="%" allowDataOverflow />
                <RTooltip cursor={{ fill: 'rgb(255 255 255 / 0.04)' }} content={<ChartTooltip labelFormatter={(l, p) => p?.[0]?.payload?.full} formatter={(v) => `${v}%`} />} />
                <Bar dataKey="value" name="Coverage" maxBarSize={22} radius={[4, 4, 0, 0]}>
                  {brandRows.map((r) => <Cell key={r.b.id} fill={TONES[healthTone(r.rate)].hex} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="px-4 pb-3 text-[11.5px] text-muted">Axis starts at 80% to show differences; colour: green fully covered, amber ≥95%, red below.</p>
        </Card>

        <Card>
          <CardHeader title="Process-wise staffing" subtitle="Seats required per day vs people assigned vs people trained" icon={Workflow} action={<ExportBtn onClick={() => downloadCSV(`rosterly-process-staffing-${month}.csv`, procRows.map((r) => ({ Process: r.p.name, 'Seats/day': r.seats, Assigned: r.assigned, Trained: r.trained, 'Coverage %': (r.rate * 100).toFixed(1), 'Gap days': r.gapDays })))} />} />
          <div className="px-4 pt-3"><ChartLegend items={[{ label: 'Seats / day', color: SERIES[0] }, { label: 'Assigned', color: SERIES[1] }, { label: 'Trained', color: SERIES[2] }]} /></div>
          <div className="h-[256px] px-2 pt-2">
            <ResponsiveContainer>
              <BarChart data={procRows.map((r) => ({ name: r.p.code, full: r.p.name, 'Seats / day': r.seats, Assigned: r.assigned, Trained: r.trained }))} barGap={2} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="name" {...axisProps} />
                <YAxis {...axisProps} allowDecimals={false} />
                <RTooltip cursor={{ fill: 'rgb(255 255 255 / 0.04)' }} content={<ChartTooltip labelFormatter={(l, p) => p?.[0]?.payload?.full} />} />
                <Bar dataKey="Seats / day" fill={SERIES[0]} maxBarSize={16} radius={[4, 4, 0, 0]} />
                <Bar dataKey="Assigned" fill={SERIES[1]} maxBarSize={16} radius={[4, 4, 0, 0]} />
                <Bar dataKey="Trained" fill={SERIES[2]} maxBarSize={16} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Leave statistics" subtitle="Approved leave days by pod and type" icon={CalendarClock} action={<ChartLegend items={LEAVE_TYPES.map((t, i) => ({ label: t.label, color: SERIES[i] }))} />} />
          <div className="h-[240px] px-2 pt-3">
            <ResponsiveContainer>
              <BarChart data={leaveByPod} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="name" {...axisProps} />
                <YAxis {...axisProps} allowDecimals={false} />
                <RTooltip cursor={{ fill: 'rgb(255 255 255 / 0.04)' }} content={<ChartTooltip formatter={(v) => `${v} day${v === 1 ? '' : 's'}`} />} />
                {LEAVE_TYPES.map((t, i) => <Bar key={t.key} dataKey={t.label} stackId="l" fill={SERIES[i]} stroke={CHART.surface} strokeWidth={1} maxBarSize={36} radius={i === LEAVE_TYPES.length - 1 ? [4, 4, 0, 0] : 0} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Weekly-off distribution" subtitle="Weekly offs by weekday — a flat profile means offs are spread fairly" icon={CalendarRange} />
          <div className="h-[240px] px-2 pt-3">
            <ResponsiveContainer>
              <BarChart data={woByDay} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="name" {...axisProps} />
                <YAxis {...axisProps} allowDecimals={false} />
                <RTooltip cursor={{ fill: 'rgb(255 255 255 / 0.04)' }} content={<ChartTooltip />} />
                <Bar dataKey="value" name="Weekly offs" fill={SERIES[0]} maxBarSize={30} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Pod performance" icon={Boxes} action={<ExportBtn onClick={() => downloadCSV(`rosterly-pods-${month}.csv`, podRows.map((r) => ({ Pod: r.p.name, People: r.people, 'Coverage %': (r.rate * 100).toFixed(1), 'Gap days': r.gapDays, 'Covers given': r.covers, 'Covers received cross-pod': r.received, 'Avg load %': r.avgLoad, 'Leave days': r.leave, 'Open issues': r.issues })))} />} />
        <DataTable
          rows={podRows}
          rowKey={(r) => r.p.id}
          columns={[
            { key: 'p', header: 'Pod', sort: (r) => r.p.name, render: (r) => <span className="flex items-center gap-2 font-medium text-ink"><span className="size-2 rounded-[2px]" style={{ background: r.p.color }} />{r.p.name}</span> },
            { key: 'people', header: 'People', align: 'right', render: (r) => <span className="num">{r.people}</span> },
            { key: 'rate', header: 'Coverage', align: 'right', sort: (r) => r.rate, render: (r) => <span className={cx('num font-medium', TONES[healthTone(r.rate)].text)}>{pct(r.rate, 1)}</span> },
            { key: 'gap', header: 'Gap days', align: 'right', sort: (r) => r.gapDays, render: (r) => <span className={cx('num', r.gapDays ? 'text-bad' : 'text-muted')}>{r.gapDays}</span> },
            { key: 'covers', header: 'Covers given', align: 'right', sort: (r) => r.covers, render: (r) => <span className="num">{r.covers}</span> },
            { key: 'recv', header: 'Cross-pod help', align: 'right', render: (r) => <span className="num text-muted">{r.received}</span> },
            { key: 'load', header: 'Avg load', align: 'right', sort: (r) => r.avgLoad, render: (r) => <span className="num">{r.avgLoad}%</span> },
            { key: 'leave', header: 'Leave days', align: 'right', render: (r) => <span className="num">{r.leave}</span> },
            { key: 'issues', header: 'Open issues', align: 'right', sort: (r) => r.issues, render: (r) => <span className={cx('num', r.issues ? 'text-warn' : 'text-muted')}>{r.issues}</span> },
          ]}
        />
      </Card>

      <div className="grid gap-3 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Workload & overtime indicators" subtitle="Who carries the most — covers, streaks, peak days and holidays worked" icon={Activity} action={<ExportBtn onClick={() => downloadCSV(`rosterly-workload-${month}.csv`, empRows.map((r) => ({ Employee: r.e.name, 'Working days': r.work, 'Max consecutive': r.maxStreak, 'Peak load %': r.peak, Covers: r.covers, 'Holidays worked': r.holWorked })))} />} />
          <DataTable
            rows={empRows}
            rowKey={(r) => r.e.id}
            pageSize={8}
            dense
            initialSort={{ key: 'peak', dir: 'desc' }}
            columns={[
              { key: 'n', header: 'Employee', sort: (r) => r.e.name, render: (r) => <span className="font-medium text-ink">{r.e.name}</span> },
              { key: 'work', header: 'Days worked', align: 'right', sort: (r) => r.work, render: (r) => <span className="num">{r.work}</span> },
              { key: 'streak', header: 'Max streak', align: 'right', sort: (r) => r.maxStreak, render: (r) => <span className={cx('num', r.maxStreak > ctx.settings.maxConsecutiveDays ? 'font-medium text-warn' : '')}>{r.maxStreak}</span> },
              { key: 'peak', header: 'Peak load', align: 'right', sort: (r) => r.peak, render: (r) => <span className={cx('num', r.peak > 100 ? 'font-medium text-warn' : '')}>{r.peak}%</span> },
              { key: 'covers', header: 'Covers', align: 'right', sort: (r) => r.covers, render: (r) => <span className="num text-accent-strong">{r.covers}</span> },
              { key: 'hol', header: 'Holidays worked', align: 'right', sort: (r) => r.holWorked, render: (r) => <span className="num">{r.holWorked}</span> },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Unresolved conflicts" subtitle="Open issues by type and severity" icon={Siren} action={<ExportBtn onClick={() => downloadCSV(`rosterly-open-conflicts-${month}.csv`, openConf.map((c) => ({ Severity: SEVERITY[c.severity].label, Type: CONFLICT_TYPES[c.type], Title: c.title, Date: c.date || '', Explanation: c.summary })))} />} />
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="border-b border-line text-[11px] tracking-wide text-subtle uppercase">
                <th className="px-4 py-2 text-left font-medium">Type</th>
                {['critical', 'high', 'medium', 'low'].map((s) => <th key={s} className="px-2 py-2 text-right font-medium">{SEVERITY[s].label}</th>)}
              </tr>
            </thead>
            <tbody>
              {confByType.map((r) => (
                <tr key={r.k} className="border-b border-line/60 last:border-0">
                  <td className="px-4 py-2 text-ink-2">{r.l}</td>
                  {['critical', 'high', 'medium', 'low'].map((s) => <td key={s} className={cx('num px-2 py-2 text-right', r[s] ? TONES[SEVERITY[s].tone].text : 'text-subtle')}>{r[s] || '·'}</td>)}
                </tr>
              ))}
              {!confByType.length && <tr><td colSpan={5} className="px-4 py-6 text-center text-muted">No open conflicts in this range.</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
