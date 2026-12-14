import { useMemo, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { CalendarDays, Table2, Wand2, ShieldCheck, Download, Send, Building2, Boxes, Workflow, UserRound, LayoutGrid, Siren, CalendarX2 } from 'lucide-react';
import { useStore } from '../store/AppStore.jsx';
import { PageHeader, MonthSelector } from '../components/layout/Header.jsx';
import { Button, Card, Segmented, Select, SearchInput, EmptyState, Badge, Avatar, Tooltip } from '../components/ui/index.js';
import { Legend } from '../components/roster/Legend.jsx';
import { StatusCell, CoverageCell, statusLabel } from '../components/roster/cells.jsx';
import { CellEditor } from '../components/roster/CellEditor.jsx';
import { DayPanel } from '../components/roster/DayPanel.jsx';
import { RosterStatusBadge } from '../components/roster/RosterStatus.jsx';
import { useRosterActions } from '../hooks/useRosterActions.jsx';
import { assigneesOf, employeeBrandIds, employeeProcessIds, bpShort } from '../services/context.js';
import { dayInfo, STATUS } from '../services/availability.js';
import { WEEKDAYS, weekdayOf, monthLabel, fmtDay } from '../lib/dates.js';
import { cx, downloadCSV, pct } from '../lib/util.js';

const VIEWS = [
  { value: 'company', label: 'Company', icon: LayoutGrid },
  { value: 'pod', label: 'Pod', icon: Boxes },
  { value: 'brand', label: 'Brand', icon: Building2 },
  { value: 'process', label: 'Process', icon: Workflow },
  { value: 'employee', label: 'Employee', icon: UserRound },
];

const STATUS_FILTERS = [
  { value: 'all', label: 'All rows' },
  { value: 'issues', label: 'Causing gaps' },
  { value: 'leave', label: 'Leave or pending' },
  { value: 'covers', label: 'Covering others' },
  { value: 'edited', label: 'Manually edited' },
];

export default function RosterCalendar() {
  const { ctx, ws, analysis, month } = useStore();
  const actions = useRosterActions();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState(null);
  const view = params.get('view') || 'company';
  const mode = params.get('mode') || 'table';
  const podF = params.get('pod') || '';
  const brandF = params.get('brand') || '';
  const procF = params.get('process') || '';
  const empF = params.get('emp') || '';
  const statusF = params.get('status') || 'all';
  const selectedDate = params.get('date');
  const [q, setQ] = useState('');

  const set = (patch) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  const roster = ws.rosters[month];
  const generated = roster && roster.status !== 'not_generated';
  const { dates, grid, coverage, conflicts } = analysis;

  // Resolve the primary entity for scoped views.
  const pod = view === 'pod' ? podF || ctx.pods[0].id : podF;
  const brand = view === 'brand' ? brandF || ctx.brands[0].id : brandF;
  const proc = view === 'process' ? procF || ctx.processes[0].id : procF;
  const empSel = view === 'employee' ? empF || ctx.activeEmployees[0].id : empF;

  const gapCauses = useMemo(() => {
    const s = new Set();
    for (const c of conflicts) if (c.type === 'GAP' && !c.acknowledged) for (const id of c.causes || []) s.add(id + '|' + c.date);
    return s;
  }, [conflicts]);
  const coverSet = useMemo(() => new Set((roster?.covers || []).map((c) => c.employeeId + '|' + c.date)), [roster]);

  // ---- scope: which brand-processes and which employees are in view
  const scope = useMemo(() => {
    let bps = ctx.bps.filter((b) => b.active && ctx.brandById.get(b.brandId)?.status === 'active');
    if (pod) bps = bps.filter((b) => ctx.brandById.get(b.brandId).podId === pod);
    if (brand) bps = bps.filter((b) => b.brandId === brand);
    if (proc) bps = bps.filter((b) => b.processId === proc);

    let emps = ctx.activeEmployees;
    if (view === 'company' || view === 'pod') {
      if (pod) emps = emps.filter((e) => e.podId === pod);
      if (brand) emps = emps.filter((e) => employeeBrandIds(ctx, e.id).includes(brand));
      if (proc) emps = emps.filter((e) => employeeProcessIds(ctx, e.id).includes(proc));
    } else {
      const ids = new Set(bps.flatMap((b) => assigneesOf(ctx, b.id).map((e) => e.id)));
      for (const c of roster?.covers || []) if (bps.some((b) => b.id === c.bpId)) ids.add(c.employeeId);
      emps = emps.filter((e) => ids.has(e.id));
    }
    if (q) emps = emps.filter((e) => e.name.toLowerCase().includes(q.toLowerCase()));
    if (statusF !== 'all') {
      emps = emps.filter((e) =>
        dates.some((d) => {
          if (statusF === 'issues') return gapCauses.has(e.id + '|' + d);
          if (statusF === 'leave') return [STATUS.LEAVE, STATUS.COMPOFF].includes(grid.get(e.id).get(d)) || ctx.pendingLeave.get(e.id)?.has(d);
          if (statusF === 'covers') return coverSet.has(e.id + '|' + d);
          if (statusF === 'edited') return !!roster?.overrides?.[e.id]?.[d];
          return true;
        }),
      );
    }
    return { bps, emps };
  }, [ctx, pod, brand, proc, view, q, statusF, dates, grid, gapCauses, coverSet, roster]);

  const exportCSV = () => {
    const rows = scope.emps.map((e) => {
      const row = {
        Employee: e.name,
        Code: e.code,
        Pod: ctx.podById.get(e.podId)?.name,
        Brands: employeeBrandIds(ctx, e.id).map((b) => ctx.brandById.get(b).code).join(' '),
        Processes: employeeProcessIds(ctx, e.id).map((p) => ctx.procById.get(p).code).join(' '),
      };
      for (const d of dates) {
        const s = grid.get(e.id).get(d);
        const cov = (roster?.covers || []).filter((c) => c.employeeId === e.id && c.date === d);
        row[d] = s === 'WORK' ? (cov.length ? `W+${cov.map((c) => bpShort(ctx, ctx.bpById.get(c.bpId))).join('/')}` : 'W') : s;
      }
      const st = analysis.empStats.get(e.id);
      row['Working days'] = st?.work;
      row['Off days'] = st?.wo;
      row['Leave days'] = st?.leave;
      return row;
    });
    downloadCSV(`rosterly-${month}-${view}.csv`, rows);
  };

  const entitySelect =
    view === 'pod' ? <Select className="w-48" value={pod} onChange={(v) => set({ pod: v })} options={ctx.pods.map((p) => ({ value: p.id, label: p.name }))} />
    : view === 'brand' ? <Select className="w-52" value={brand} onChange={(v) => set({ brand: v })} options={ctx.brands.map((b) => ({ value: b.id, label: b.name }))} />
    : view === 'process' ? <Select className="w-56" value={proc} onChange={(v) => set({ process: v })} options={ctx.processes.map((p) => ({ value: p.id, label: p.name }))} />
    : view === 'employee' ? <Select className="w-52" value={empSel} onChange={(v) => set({ emp: v })} options={ctx.activeEmployees.map((e) => ({ value: e.id, label: e.name }))} />
    : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Roster Calendar"
        description="Plan, inspect and edit the monthly roster. Click any cell to change it — the coverage impact is shown before anything is applied."
        actions={
          <>
            <MonthSelector />
            <Button icon={Wand2} variant={generated ? 'secondary' : 'primary'} onClick={actions.generate}>{generated ? 'Regenerate' : 'Generate roster'}</Button>
            <Button icon={ShieldCheck} onClick={actions.validate} disabled={!generated}>Validate</Button>
            <Button icon={Download} onClick={exportCSV} disabled={!generated}>Export</Button>
            <Button icon={Send} variant={roster?.status === 'validated' ? 'primary' : 'secondary'} onClick={actions.publish} disabled={!generated || (roster.status === 'published' && !roster.changesSincePublish)}>
              {roster?.status === 'published' ? (roster.changesSincePublish ? 'Republish' : 'Published') : 'Publish'}
            </Button>
          </>
        }
      />

      <Card className="p-3">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented value={view} onChange={(v) => set({ view: v === 'company' ? '' : v, date: '' })} options={VIEWS} />
            {entitySelect}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {view !== 'employee' && (
              <>
                {view !== 'pod' && <Select className="w-40" value={podF} onChange={(v) => set({ pod: v })} placeholder="All pods" options={ctx.pods.map((p) => ({ value: p.id, label: p.name }))} />}
                {view !== 'brand' && <Select className="w-40" value={brandF} onChange={(v) => set({ brand: v })} placeholder="All brands" options={ctx.brands.filter((b) => !pod || b.podId === pod).map((b) => ({ value: b.id, label: b.name }))} />}
                {view !== 'process' && <Select className="w-40" value={procF} onChange={(v) => set({ process: v })} placeholder="All processes" options={ctx.processes.map((p) => ({ value: p.id, label: p.name }))} />}
                <Select className="w-40" value={statusF === 'all' ? '' : statusF} onChange={(v) => set({ status: v })} placeholder="All rows" options={STATUS_FILTERS.slice(1)} />
                <SearchInput className="w-44" value={q} onChange={setQ} placeholder="Find employee" />
                <Segmented value={mode} onChange={(v) => set({ mode: v === 'table' ? '' : v })} options={[{ value: 'table', label: 'Table', icon: Table2 }, { value: 'calendar', label: 'Calendar', icon: CalendarDays }]} />
              </>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <Legend />
          <div className="flex items-center gap-3 text-[12px] text-muted">
            <RosterStatusBadge roster={roster} />
            {generated && <span>v{roster.version}</span>}
            {generated && <span>Coverage <span className="num font-medium text-ink">{pct(coverage.rate, 1)}</span></span>}
          </div>
        </div>
      </Card>

      {!generated ? (
        <Card>
          <EmptyState icon={CalendarX2} title={`No roster for ${monthLabel(month)}`} action={<Button variant="primary" icon={Wand2} onClick={actions.generate}>Generate roster</Button>}>
            The engine will assign weekly offs around every brand's operating calendar, approved leave and holidays, then fill gaps with in-pod backups and flag anything it can't solve.
          </EmptyState>
        </Card>
      ) : view === 'employee' ? (
        <EmployeeMonth empId={empSel} onEdit={(d) => setEditing({ empId: empSel, date: d })} />
      ) : mode === 'calendar' ? (
        <MonthGrid scope={scope} onSelect={(d) => set({ date: d })} />
      ) : (
        <Matrix scope={scope} view={view} gapCauses={gapCauses} coverSet={coverSet} onEdit={(empId, d) => setEditing({ empId, date: d })} onSelectDate={(d) => set({ date: d })} />
      )}

      {selectedDate && generated && (
        <DayPanel date={selectedDate} bpIds={scope.bps.map((b) => b.id)} employeeIds={scope.emps.map((e) => e.id)} onClose={() => set({ date: '' })} onEditCell={(empId, d) => setEditing({ empId, date: d })} />
      )}
      {editing && <CellEditor empId={editing.empId} date={editing.date} onClose={() => setEditing(null)} />}
    </div>
  );
}

// ------------------------------------------------------------------ table (matrix) mode
function Matrix({ scope, view, gapCauses, coverSet, onEdit, onSelectDate }) {
  const { ctx, analysis, ws, month } = useStore();
  const { dates, grid, coverage, daily } = analysis;
  const roster = ws.rosters[month];
  const showBpRows = view !== 'company';
  const groups = useMemo(() => {
    if (view !== 'company') return [{ key: 'all', label: null, emps: scope.emps }];
    return ctx.pods.map((p) => ({ key: p.id, label: p.name, lead: ctx.empById.get(p.leadId)?.name, color: p.color, emps: scope.emps.filter((e) => e.podId === p.id) })).filter((g) => g.emps.length);
  }, [view, scope.emps, ctx]);

  const dayGaps = (d) => scope.bps.reduce((n, bp) => n + (coverage.cells.get(bp.id + '|' + d).gap > 0 ? 1 : 0), 0);
  const cols = `minmax(220px,240px) repeat(${dates.length}, minmax(26px,1fr)) 64px`;

  return (
    <Card className="overflow-hidden">
      <div className="overflow-auto" style={{ maxHeight: 'calc(100vh - 290px)', minHeight: 320 }}>
        <div className="min-w-max">
          {/* header */}
          <div className="sticky top-0 z-20 grid border-b border-line bg-surface" style={{ gridTemplateColumns: cols }}>
            <div className="sticky left-0 z-10 flex items-end bg-surface px-3 pb-1.5 text-[11px] font-medium tracking-wide text-subtle uppercase">Employee · {scope.emps.length}</div>
            {dates.map((d) => {
              const wd = weekdayOf(d);
              const hol = ctx.holidaysByDate.get(d)?.[0];
              const gaps = dayGaps(d);
              return (
                <button key={d} onClick={() => onSelectDate(d)} className={cx('group flex flex-col items-center px-0.5 pt-1.5 pb-1 hover:bg-surface-2', wd === 0 && 'bg-surface-2/50')} title={`${fmtDay(d)}${hol ? ` · ${hol.name}` : ''}${gaps ? ` · ${gaps} gap(s)` : ''}`}>
                  <span className={cx('text-[10px]', wd === 0 ? 'text-warn/80' : 'text-subtle')}>{WEEKDAYS[wd][0]}</span>
                  <span className={cx('num text-[12px] font-medium', hol ? 'text-holiday' : 'text-ink-2 group-hover:text-ink')}>{Number(d.slice(8))}</span>
                  <span className={cx('mt-0.5 h-1 w-3 rounded-full', gaps ? 'bg-bad' : 'bg-transparent')} />
                </button>
              );
            })}
            <div className="flex items-end justify-center pb-1.5 text-[11px] font-medium text-subtle uppercase">Days</div>
          </div>

          {/* coverage rows */}
          {showBpRows && scope.bps.length > 0 && (
            <div className="border-b border-line bg-surface-2/30">
              <div className="sticky left-0 px-3 pt-2 pb-1 text-[11px] font-medium tracking-wide text-subtle uppercase">Coverage · available / required</div>
              {scope.bps.map((bp) => {
                const agg = coverage.byBp.get(bp.id);
                return (
                  <div key={bp.id} className="grid items-center py-0.5" style={{ gridTemplateColumns: cols }}>
                    <div className="sticky left-0 z-10 flex min-w-0 items-center gap-2 bg-[#111723] px-3">
                      <span className="size-2 shrink-0 rounded-[2px]" style={{ background: ctx.procById.get(bp.processId).color }} />
                      <Link to={`/brands/${bp.brandId}`} className="truncate text-[12px] text-ink-2 hover:text-ink">
                        {ctx.brandById.get(bp.brandId).name} · {ctx.procById.get(bp.processId).code}
                      </Link>
                      <span className="ml-auto shrink-0 text-[10.5px] text-subtle">{ctx.calById.get(bp.calendarId)?.short}</span>
                    </div>
                    {dates.map((d) => (
                      <div key={d} className="px-[1.5px]">
                        <CoverageCell cov={coverage.cells.get(bp.id + '|' + d)} onClick={() => onSelectDate(d)} />
                      </div>
                    ))}
                    <div className={cx('num text-center text-[11.5px]', agg.gapDays ? 'text-bad' : 'text-ok')}>{agg.gapDays ? `${agg.gapDays} gap` : 'OK'}</div>
                  </div>
                );
              })}
            </div>
          )}

          {!showBpRows && (
            <div className="grid items-center border-b border-line bg-surface-2/30 py-1" style={{ gridTemplateColumns: cols }}>
              <div className="sticky left-0 z-10 bg-[#111723] px-3 text-[11.5px] text-muted">Processes with a gap</div>
              {dates.map((d) => {
                const g = dayGaps(d);
                return (
                  <button key={d} onClick={() => onSelectDate(d)} className={cx('num mx-[1.5px] flex h-6 items-center justify-center rounded-[4px] font-mono text-[10px]', g ? 'bg-bad/25 font-semibold text-[#ff98a0]' : 'text-ok/70')}>
                    {g || '✓'}
                  </button>
                );
              })}
              <div />
            </div>
          )}

          {/* employee rows */}
          {groups.map((g) => (
            <div key={g.key}>
              {g.label && (
                <div className="sticky left-0 flex items-center gap-2 border-b border-line bg-surface px-3 py-1.5 text-[11.5px]">
                  <span className="size-2 rounded-[2px]" style={{ background: g.color }} />
                  <span className="font-medium text-ink-2">{g.label}</span>
                  <span className="text-subtle">Lead: {g.lead} · {g.emps.length}</span>
                </div>
              )}
              {g.emps.map((e) => {
                const row = grid.get(e.id);
                const st = analysis.empStats.get(e.id);
                const brands = employeeBrandIds(ctx, e.id).map((b) => ctx.brandById.get(b).code);
                const procs = employeeProcessIds(ctx, e.id).map((p) => ctx.procById.get(p).code);
                return (
                  <div key={e.id} className="grid items-center border-b border-line/60 py-[3px] hover:bg-surface-2/40" style={{ gridTemplateColumns: cols }}>
                    <div className="sticky left-0 z-10 flex min-w-0 items-center gap-2 bg-surface px-3">
                      <Avatar name={e.name} size={22} />
                      <div className="min-w-0">
                        <Link to={`/team/${e.id}`} className="block truncate text-[12.5px] font-medium text-ink hover:text-accent-strong">{e.name}</Link>
                        <div className="truncate text-[10.5px] text-subtle">{brands.length ? `${brands.join(', ')} · ${procs.join(' ')}` : e.role}</div>
                      </div>
                    </div>
                    {dates.map((d) => {
                      const s = row.get(d);
                      const pending = !!ctx.pendingLeave.get(e.id)?.get(d);
                      const cover = coverSet.has(e.id + '|' + d);
                      const override = !!roster?.overrides?.[e.id]?.[d];
                      const gap = gapCauses.has(e.id + '|' + d);
                      return (
                        <div key={d} className="px-[1.5px]">
                          <StatusCell
                            status={s}
                            pending={pending}
                            cover={cover}
                            override={override}
                            gapCause={gap}
                            onClick={() => onEdit(e.id, d)}
                            title={`${e.name} · ${fmtDay(d)}: ${statusLabel(s)}${cover ? ' + backup cover' : ''}${pending ? ' · pending leave request' : ''}${gap ? ' · causes a coverage gap' : ''}${override ? ' · manual change' : ''}`}
                          />
                        </div>
                      );
                    })}
                    <Tooltip content={`${st.work} working · ${st.wo} off · ${st.leave} leave${st.covers ? ` · ${st.covers} covers` : ''}`} side="left">
                      <div className="num w-16 text-center text-[11.5px] text-muted">
                        <span className="text-ink-2">{st.work}</span>/{st.wo}
                        {st.leave ? <span className="text-warn">/{st.leave}</span> : ''}
                      </div>
                    </Tooltip>
                  </div>
                );
              })}
            </div>
          ))}
          {!scope.emps.length && <EmptyState title="No employees match these filters" className="py-10">Clear a filter to see more rows.</EmptyState>}
          <div className="grid border-t border-line bg-surface-2/30 py-1" style={{ gridTemplateColumns: cols }}>
            <div className="sticky left-0 z-10 bg-[#111723] px-3 text-[11.5px] text-muted">Working (all staff)</div>
            {dates.map((d) => (
              <div key={d} className="num text-center text-[10.5px] text-subtle">{daily.get(d).WORK}</div>
            ))}
            <div />
          </div>
        </div>
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ calendar mode
function MonthGrid({ scope, onSelect }) {
  const { ctx, analysis } = useStore();
  const { dates, grid, coverage } = analysis;
  const lead = (weekdayOf(dates[0]) + 6) % 7; // Monday-first
  const empIds = scope.emps.map((e) => e.id);

  return (
    <Card className="overflow-hidden">
      <div className="grid grid-cols-7 border-b border-line bg-surface-2/40">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="px-3 py-2 text-[11.5px] font-medium text-subtle">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {Array.from({ length: lead }).map((_, i) => <div key={'b' + i} className="min-h-[118px] border-r border-b border-line bg-canvas/40" />)}
        {dates.map((d) => {
          const counts = { WORK: 0, WO: 0, LEAVE: 0, HOLIDAY: 0 };
          let pending = 0;
          for (const id of empIds) {
            const s = grid.get(id).get(d);
            if (s === 'WORK') counts.WORK++;
            else if (s === 'WO' || s === 'OFF') counts.WO++;
            else if (s === 'LEAVE' || s === 'COMPOFF') counts.LEAVE++;
            else if (s === 'HOLIDAY') counts.HOLIDAY++;
            if (ctx.pendingLeave.get(id)?.has(d)) pending++;
          }
          let required = 0, met = 0, gaps = 0, critical = 0, running = 0;
          for (const bp of scope.bps) {
            const c = coverage.cells.get(bp.id + '|' + d);
            if (!c.operates) continue;
            running++;
            required += c.required;
            met += c.met;
            if (c.gap) gaps++;
            if (c.gap && !c.available) critical++;
          }
          const hol = ctx.holidaysByDate.get(d)?.[0];
          const rate = required ? met / required : 1;
          return (
            <button key={d} onClick={() => onSelect(d)} className={cx('group flex min-h-[118px] flex-col gap-1.5 border-r border-b border-line p-2 text-left transition-colors hover:bg-surface-2', gaps && 'bg-bad/[0.04]')}>
              <div className="flex items-center justify-between">
                <span className={cx('num text-[13px] font-semibold', hol ? 'text-holiday' : 'text-ink')}>{Number(d.slice(8))}</span>
                {gaps > 0 ? (
                  <Badge tone={critical ? 'bad' : 'warn'}>
                    <Siren className="size-3" />
                    {gaps}
                  </Badge>
                ) : running > 0 ? (
                  <span className="text-[10.5px] text-ok">covered</span>
                ) : null}
              </div>
              {hol && <span className="truncate text-[11px] text-holiday">{hol.name}</span>}
              <div className="mt-auto space-y-1 text-[11px]">
                <div className="flex items-center justify-between text-muted"><span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-ok" />Working</span><span className="num text-ink">{counts.WORK}</span></div>
                <div className="flex items-center justify-between text-muted"><span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-off" />Off</span><span className="num text-ink-2">{counts.WO}</span></div>
                {counts.LEAVE > 0 && <div className="flex items-center justify-between text-muted"><span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-warn" />Leave</span><span className="num text-warn">{counts.LEAVE}</span></div>}
                {pending > 0 && <div className="flex items-center justify-between text-muted"><span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-pending" />Pending</span><span className="num text-pending">{pending}</span></div>}
              </div>
              {running > 0 && (
                <div className="h-1 overflow-hidden rounded-full bg-surface-3">
                  <div className={cx('h-full rounded-full', rate >= 1 ? 'bg-ok' : rate > 0.9 ? 'bg-warn' : 'bg-bad')} style={{ width: `${rate * 100}%` }} />
                </div>
              )}
            </button>
          );
        })}
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ employee view
function EmployeeMonth({ empId, onEdit }) {
  const { ctx, ws, analysis, month } = useStore();
  const roster = ws.rosters[month];
  const emp = ctx.empById.get(empId);
  const { dates } = analysis;
  const lead = (weekdayOf(dates[0]) + 6) % 7;
  const st = analysis.empStats.get(empId);
  const empConflicts = analysis.conflicts.filter((c) => c.employeeIds?.includes(empId));
  const prefs = (emp.preferredOffDays || []).map((d) => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]).join(', ');
  const tone = { WORK: 'border-ok/25 bg-ok/[0.06]', WO: 'border-line-strong bg-[#1a2130]', OFF: 'border-dashed border-line-strong', HOLIDAY: 'border-holiday/30 bg-holiday-soft', LEAVE: 'border-warn/30 bg-warn-soft', COMPOFF: 'border-warn/30 bg-warn-soft', UNAVAILABLE: 'border-line', INACTIVE: 'border-line' };

  return (
    <div className="grid gap-3 xl:grid-cols-[1fr_300px]">
      <Card className="overflow-hidden">
        <div className="grid grid-cols-7 border-b border-line bg-surface-2/40">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="px-3 py-2 text-[11.5px] font-medium text-subtle">{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1.5 p-1.5">
          {Array.from({ length: lead }).map((_, i) => <div key={'b' + i} />)}
          {dates.map((d) => {
            const info = dayInfo(ctx, roster, empId, d);
            return (
              <button key={d} onClick={() => onEdit(d)} className={cx('flex min-h-[96px] flex-col gap-1 rounded-sm border p-2 text-left transition-colors hover:border-ink-2', tone[info.status], info.pending && 'ring-1 ring-pending')}>
                <div className="flex items-center justify-between">
                  <span className="num text-[12.5px] font-semibold text-ink">{Number(d.slice(8))}</span>
                  {info.override && <span className="text-[10px] text-muted">edited</span>}
                </div>
                <span className="text-[11px] font-medium text-ink-2">{statusLabel(info.status)}</span>
                {info.leave && <span className="truncate text-[10.5px] text-warn">{info.leave.reason}</span>}
                {info.pending && <span className="truncate text-[10.5px] text-pending">Pending: {info.pending.type}</span>}
                <div className="mt-auto flex flex-wrap gap-1">
                  {info.duties.map((bp) => (
                    <span key={bp.id} className="rounded-[3px] px-1 text-[9.5px] font-medium" style={{ background: ctx.procById.get(bp.processId).color + '26', color: ctx.procById.get(bp.processId).color }}>
                      {bpShort(ctx, bp)}
                    </span>
                  ))}
                  {info.covers.map((c) => (
                    <span key={c.id} className="rounded-[3px] bg-accent-soft px-1 text-[9.5px] font-medium text-accent-strong">+{bpShort(ctx, ctx.bpById.get(c.bpId))}</span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </Card>
      <div className="space-y-3">
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <Avatar name={emp.name} size={36} />
            <div className="min-w-0">
              <Link to={`/team/${emp.id}`} className="block truncate text-[14px] font-semibold text-ink hover:text-accent-strong">{emp.name}</Link>
              <div className="text-[12px] text-muted">{emp.role} · {ctx.podById.get(emp.podId)?.name}</div>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[['Working', st.work], ['Off', st.wo], ['Leave', st.leave], ['Covers', st.covers], ['Holiday worked', st.holidayWorked], ['Avg load', `${st.avgLoad}%`]].map(([l, v]) => (
              <div key={l} className="rounded-sm border border-line bg-surface-2/50 py-2">
                <div className="num text-[15px] font-semibold text-ink">{v}</div>
                <div className="text-[10.5px] text-muted">{l}</div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[12px] text-muted">Preferred off: <span className="text-ink-2">{prefs || 'none'}</span></p>
        </Card>
        <Card className="p-4">
          <div className="label mb-2">Issues this month</div>
          {empConflicts.length ? (
            <ul className="space-y-2">
              {empConflicts.map((c) => (
                <li key={c.key} className="text-[12.5px]">
                  <Badge tone={c.severity === 'critical' ? 'bad' : c.severity === 'high' ? 'warn' : c.severity === 'medium' ? 'pending' : 'neutral'}>{c.severity}</Badge>
                  <span className="ml-2 text-ink-2">{c.title.split(' · ')[0]}</span>
                  {c.date && <span className="text-muted"> · {fmtDay(c.date)}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12.5px] text-muted">No issues involve this employee.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
