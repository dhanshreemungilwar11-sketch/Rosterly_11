import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck, ShieldAlert, Building2, Workflow, Users, ListChecks, Wand2, Download, CalendarDays, ArrowRight, Undo2, CheckCircle2, Trash2, MessageSquareText, UserX } from 'lucide-react';
import { useStore } from '../store/AppStore.jsx';
import { PageHeader } from '../components/layout/Header.jsx';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, KindBadge, Modal, SearchInput, Segmented, Select, SeverityBadge, Stat, Textarea, useConfirm, useToast } from '../components/ui/index.js';
import { ResolveGap } from '../components/conflicts/ResolveGap.jsx';
import { useRosterActions } from '../hooks/useRosterActions.jsx';
import { CONFLICT_TYPES } from '../services/conflictDetector.js';
import { repairRoster, removeCover } from '../services/rosterEngine.js';
import { fmtDate, fmtDay, monthLabel } from '../lib/dates.js';
import { cx, pct, healthTone, downloadCSV, SEVERITY } from '../lib/util.js';

export default function Coverage() {
  const { ctx, ws, analysis, month, saveRoster } = useStore();
  const actions = useRosterActions();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [sev, setSev] = useState('all');
  const [type, setType] = useState('');
  const [kind, setKind] = useState('');
  const [brand, setBrand] = useState(params.get('brand') || '');
  const [state, setState] = useState('open');
  const [q, setQ] = useState('');
  const focus = params.get('focus');
  const roster = ws.rosters[month];
  const generated = roster && roster.status !== 'not_generated';
  const { conflicts, coverage, summary } = analysis;

  const list = useMemo(
    () =>
      conflicts
        .filter((c) => (state === 'open' ? !c.acknowledged : state === 'ack' ? c.acknowledged : true))
        .filter((c) => sev === 'all' || c.severity === sev)
        .filter((c) => !type || c.type === type)
        .filter((c) => !kind || c.kind === kind)
        .filter((c) => !brand || c.brandId === brand)
        .filter((c) => !q || `${c.title} ${c.summary}`.toLowerCase().includes(q.toLowerCase())),
    [conflicts, state, sev, type, kind, brand, q],
  );

  const selected = conflicts.find((c) => c.key === focus) || null;
  const [isXL, setIsXL] = useState(() => window.matchMedia('(min-width: 1280px)').matches);
  useEffect(() => {
    const m = window.matchMedia('(min-width: 1280px)');
    const h = () => setIsXL(m.matches);
    m.addEventListener('change', h);
    return () => m.removeEventListener('change', h);
  }, []);
  useEffect(() => {
    if (!focus && isXL && list.length) setParams((p) => { const n = new URLSearchParams(p); n.set('focus', list[0].key); return n; }, { replace: true });
  }, [focus, isXL, list, setParams]);
  const select = (key) => setParams((p) => { const n = new URLSearchParams(p); if (key) n.set('focus', key); else n.delete('focus'); return n; }, { replace: true });

  const activeBrands = ctx.brands.filter((b) => b.status === 'active');
  const adequate = activeBrands.filter((b) => (coverage.byBrand.get(b.id)?.gapDays || 0) === 0).length;
  const bpWithGaps = ctx.bps.filter((bp) => (coverage.byBp.get(bp.id)?.gapDays || 0) > 0).length;
  const empWithConflicts = new Set(conflicts.filter((c) => !c.acknowledged && c.kind === 'constraint').flatMap((c) => (c.type === 'GAP' ? c.causes || [] : c.employeeIds || []))).size;

  // Root causes: who is absent behind each gap.
  const rootCauses = useMemo(() => {
    const m = new Map();
    for (const c of conflicts) {
      if (c.type !== 'GAP' || c.acknowledged) continue;
      for (const id of c.causes || []) {
        if (!m.has(id)) m.set(id, { id, gaps: [], brands: new Set(), dates: new Set() });
        const r = m.get(id);
        r.gaps.push(c);
        r.brands.add(c.brandId);
        r.dates.add(c.date);
      }
    }
    return [...m.values()].sort((a, b) => b.gaps.length - a.gaps.length);
  }, [conflicts]);

  const autoRepair = async () => {
    const ok = await confirm({
      title: 'Auto-fill gaps with backups?',
      message: `Every open gap in ${monthLabel(month)} is offered to eligible backups in the same pod (trained, working that day, within load and shift limits). Weekly offs are not changed. Cross-pod backups stay a manual decision.`,
      confirmLabel: 'Fill gaps',
    });
    if (!ok) return;
    const res = repairRoster(ctx, roster, analysis.dates);
    saveRoster(month, res.roster, `Auto-repair: ${res.added.length} backup covers added, ${res.removed.length} redundant covers removed`);
    toast({ type: res.added.length ? 'success' : 'info', title: res.added.length ? `${res.added.length} gap${res.added.length > 1 ? 's' : ''} filled` : 'Nothing more to fill automatically', description: res.added.length ? undefined : 'Remaining gaps need a cross-pod backup, a moved weekly off or a manager decision.' });
  };

  const exportCSV = () =>
    downloadCSV(`rosterly-conflicts-${month}.csv`, list, [
      { key: (c) => SEVERITY[c.severity].label, label: 'Severity' }, { key: 'kind', label: 'Kind' }, { key: (c) => CONFLICT_TYPES[c.type], label: 'Type' }, { key: 'title', label: 'Title' },
      { key: (c) => c.date || '', label: 'Date' }, { key: (c) => (c.brandId ? ctx.brandById.get(c.brandId)?.name : ''), label: 'Brand' }, { key: (c) => (c.processId ? ctx.procById.get(c.processId)?.name : ''), label: 'Process' },
      { key: (c) => c.required ?? '', label: 'Required' }, { key: (c) => c.available ?? '', label: 'Available' }, { key: 'summary', label: 'Explanation' }, { key: 'suggestion', label: 'Suggested resolution' }, { key: (c) => (c.acknowledged ? c.acknowledged.note : ''), label: 'Acknowledged' },
    ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Coverage & Conflicts"
        description="Every gap, clash and rule break in the month, with an explanation and a way to resolve it. Mandatory constraints are never traded away for preferences."
        actions={
          <>
            <Button icon={Download} onClick={exportCSV} disabled={!conflicts.length}>Export</Button>
            <Button icon={Wand2} onClick={autoRepair} disabled={!generated}>Auto-fill gaps</Button>
            <Button variant="primary" icon={ShieldCheck} onClick={actions.validate} disabled={!generated}>Validate roster</Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Overall coverage" value={generated ? pct(coverage.rate, 1) : '—'} icon={ShieldCheck} tone={generated ? healthTone(coverage.rate) : undefined} sub={`${coverage.required - coverage.met} uncovered seat-days`} />
        <Stat label="Brands fully covered" value={`${adequate}/${activeBrands.length}`} icon={Building2} tone={adequate === activeBrands.length ? 'ok' : undefined} sub={`${activeBrands.length - adequate} with insufficient coverage`} />
        <Stat label="Processes with gaps" value={bpWithGaps} icon={Workflow} tone={bpWithGaps ? 'warn' : 'ok'} sub={`of ${ctx.bps.filter((b) => b.active).length} brand processes`} />
        <Stat label="Employees involved" value={empWithConflicts} icon={Users} sub="Causing gaps or breaking a rule" />
        <Stat label="Critical" value={summary.critical} icon={ShieldAlert} tone={summary.critical ? 'bad' : 'ok'} sub={`${summary.high} high`} onClick={() => setSev('critical')} />
        <Stat label="Unresolved issues" value={summary.open} icon={ListChecks} sub={`${summary.constraints} mandatory · ${summary.preferences} preference${summary.acknowledged ? ` · ${summary.acknowledged} acknowledged` : ''}`} onClick={() => { setSev('all'); setState('open'); }} />
      </div>

      {!generated && (
        <Card><EmptyState icon={CalendarDays} title={`No roster for ${monthLabel(month)}`} action={<Button variant="primary" icon={Wand2} onClick={actions.generate}>Generate roster</Button>}>Assignment-level issues are still shown below. Generate a roster to validate daily coverage.</EmptyState></Card>
      )}

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Card className="flex min-w-0 flex-col">
          <div className="space-y-2 border-b border-line p-3">
            <Segmented
              value={sev}
              onChange={setSev}
              size="sm"
              options={[
                { value: 'all', label: 'All', count: conflicts.filter((c) => (state === 'open' ? !c.acknowledged : true)).length },
                { value: 'critical', label: 'Critical', count: summary.critical },
                { value: 'high', label: 'High', count: summary.high },
                { value: 'medium', label: 'Medium', count: summary.medium },
                { value: 'low', label: 'Low', count: summary.low },
              ]}
            />
            <div className="flex flex-wrap gap-2">
              <SearchInput className="w-full sm:w-44" value={q} onChange={setQ} placeholder="Search issues" />
              <Select className="w-40" value={type} onChange={setType} placeholder="All types" options={Object.entries(CONFLICT_TYPES).map(([value, label]) => ({ value, label }))} />
              <Select className="w-36" value={kind} onChange={setKind} placeholder="Any kind" options={[{ value: 'constraint', label: 'Mandatory' }, { value: 'preference', label: 'Preference' }, { value: 'advisory', label: 'Advisory' }]} />
              <Select className="w-40" value={brand} onChange={setBrand} placeholder="All brands" options={ctx.brands.map((b) => ({ value: b.id, label: b.name }))} />
              <Select className="w-36" value={state} onChange={setState} options={[{ value: 'open', label: 'Open' }, { value: 'ack', label: 'Acknowledged' }, { value: 'all', label: 'Open + ack.' }]} />
            </div>
          </div>
          <ul className="max-h-[calc(100vh-330px)] min-h-[300px] divide-y divide-line overflow-y-auto">
            {list.map((c) => (
              <li key={c.key}>
                <button onClick={() => select(c.key)} className={cx('w-full px-4 py-3 text-left transition-colors', focus === c.key ? 'bg-surface-3' : 'hover:bg-surface-2')}>
                  <div className="flex items-center gap-1.5">
                    <SeverityBadge severity={c.severity} />
                    <KindBadge kind={c.kind} />
                    {c.acknowledged && <Badge tone="neutral">Acknowledged</Badge>}
                    <span className="ml-auto text-[11.5px] text-muted">{c.date ? fmtDay(c.date) : c.dates ? `${c.dates.length} days` : 'All month'}</span>
                  </div>
                  <div className="mt-1.5 text-[13px] font-medium text-ink">{c.title}</div>
                  <div className="mt-0.5 line-clamp-2 text-[12px] text-muted">{c.summary}</div>
                  {c.required != null && (
                    <div className="mt-1.5 flex gap-3 text-[11.5px]">
                      <span className="text-muted">Required <span className="num text-ink">{c.required}</span></span>
                      <span className="text-muted">Available <span className={cx('num', c.available === 0 ? 'text-bad' : 'text-warn')}>{c.available}</span></span>
                    </div>
                  )}
                </button>
              </li>
            ))}
            {!list.length && <EmptyState icon={CheckCircle2} title={conflicts.length ? 'Nothing matches these filters' : 'No conflicts'}>{conflicts.length ? 'Try clearing a filter.' : 'Every requirement is met for this month.'}</EmptyState>}
          </ul>
        </Card>

        <div className="hidden min-w-0 xl:block">
          <div className="sticky top-[72px]">
            <Card className="max-h-[calc(100vh-90px)] overflow-y-auto">
              {selected ? <ConflictDetail c={selected} /> : <EmptyState icon={ShieldCheck} title="Select an issue">Pick an issue on the left to see why it happened and how to resolve it.</EmptyState>}
            </Card>
          </div>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader title="Impact by employee" subtitle="Whose absence is behind the open gaps" icon={UserX} />
          <ul className="divide-y divide-line">
            {rootCauses.map((r) => {
              const emp = ctx.empById.get(r.id);
              return (
                <li key={r.id} className="flex items-center gap-3 px-4 py-2.5">
                  <Avatar name={emp?.name} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium text-ink">{emp?.name}</div>
                    <div className="truncate text-[11.5px] text-muted">{r.gaps.length} gap{r.gaps.length > 1 ? 's' : ''} across {r.brands.size} brand{r.brands.size > 1 ? 's' : ''} · {[...r.dates].sort().map((d) => fmtDate(d)).join(', ')}</div>
                  </div>
                  <Button size="xs" onClick={() => select(r.gaps[0].key)}>Resolve</Button>
                </li>
              );
            })}
            {!rootCauses.length && <li className="px-4 py-6 text-center text-[12.5px] text-muted">No open gap is caused by an absence.</li>}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Brand coverage" subtitle="Adequate vs insufficient" icon={Building2} />
          <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-4">
            {activeBrands.map((b) => {
              const a = coverage.byBrand.get(b.id) || { rate: 1, gapDays: 0 };
              const tone = healthTone(a.rate);
              return (
                <button key={b.id} onClick={() => setBrand(b.id)} className="bg-surface px-3 py-2.5 text-left hover:bg-surface-2">
                  <div className="truncate text-[12px] text-ink-2">{b.name}</div>
                  <div className={cx('num text-[13px] font-semibold', tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : 'text-bad')}>{pct(a.rate, 1)}</div>
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      {selected && !isXL && (
        <Modal open onClose={() => select(null)} title={CONFLICT_TYPES[selected.type]} size="lg">
          <ConflictDetail c={selected} bare />
        </Modal>
      )}
    </div>
  );
}

function ConflictDetail({ c, bare }) {
  const { ctx, ws, month, acknowledge, saveRoster } = useStore();
  const navigate = useNavigate();
  const toast = useToast();
  const [note, setNote] = useState('');
  const roster = ws.rosters[month];
  const brand = c.brandId && ctx.brandById.get(c.brandId);
  const proc = c.processId && ctx.procById.get(c.processId);
  const emps = (c.employeeIds || []).map((id) => ctx.empById.get(id)).filter(Boolean);
  const unack = () => {
    const next = { ...roster, acknowledged: { ...roster.acknowledged } };
    delete next.acknowledged[c.key];
    saveRoster(month, next, `Reopened: ${c.title}`, { keepStatus: true });
  };

  const header = (
    <div className={cx(!bare && 'border-b border-line px-5 py-4')}>
      <div className="flex flex-wrap items-center gap-1.5">
        <SeverityBadge severity={c.severity} />
        <KindBadge kind={c.kind} />
        <Badge>{CONFLICT_TYPES[c.type]}</Badge>
      </div>
      <h2 className="mt-2 text-[16px] font-semibold text-ink">{c.title}</h2>
      <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[12.5px] sm:grid-cols-3">
        {brand && <div><span className="text-muted">Brand </span><span className="text-ink">{brand.name}</span></div>}
        {proc && <div><span className="text-muted">Process </span><span className="text-ink">{proc.name}</span></div>}
        {c.date && <div><span className="text-muted">Date </span><span className="text-ink">{fmtDay(c.date)}</span></div>}
        {c.required != null && <div><span className="text-muted">Required </span><span className="num text-ink">{c.required}</span></div>}
        {c.available != null && <div><span className="text-muted">Available </span><span className={cx('num', c.available ? 'text-warn' : 'text-bad')}>{c.available}</span></div>}
        {emps.length > 0 && <div className="col-span-2 sm:col-span-3"><span className="text-muted">Affected employee{emps.length > 1 ? 's' : ''} </span><span className="text-ink">{emps.map((e) => e.name).join(', ')}</span></div>}
      </div>
    </div>
  );

  const viewRoster = () => {
    if (c.brandId) navigate(`/roster?view=brand&brand=${c.brandId}${c.date ? `&date=${c.date}` : ''}`);
    else if (emps.length === 1) navigate(`/roster?view=employee&emp=${emps[0].id}`);
    else navigate(`/roster${c.date ? `?date=${c.date}` : ''}`);
  };

  return (
    <div>
      {header}
      <div className={cx('space-y-5', !bare && 'px-5 py-4', bare && 'mt-4')}>
        {c.type === 'GAP' ? (
          <ResolveGap bpId={c.bpId} date={c.date} conflict={c} />
        ) : (
          <>
            <div>
              <div className="label mb-1.5">Why this happened</div>
              <p className="text-[13px] leading-relaxed text-ink-2">{c.summary}</p>
            </div>
            <div className="rounded-sm border border-accent/25 bg-accent-soft px-3 py-2.5">
              <div className="label mb-1 text-accent-strong">Suggested resolution</div>
              <p className="text-[13px] text-ink">{c.suggestion}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {c.type === 'INVALID_COVER' && (
                <Button variant="primary" icon={Trash2} onClick={() => { saveRoster(month, removeCover(roster, c.coverId), `Removed unavailable backup ${emps[0]?.name} (${fmtDate(c.date)})`); toast({ title: 'Cover removed', description: 'If a gap opened, it now appears in the list to resolve.' }); }}>Remove cover</Button>
              )}
              {c.type === 'PENDING_LEAVE_RISK' && <Button variant="primary" iconRight={ArrowRight} onClick={() => navigate('/leave?tab=pending')}>Review leave request</Button>}
              {(c.type === 'SHIFT_CLASH_STANDING' || c.type === 'OVER_ALLOCATED' || c.type === 'UNSTAFFED' || c.type === 'INACTIVE_ASSIGNED') && <Button variant="primary" iconRight={ArrowRight} onClick={() => navigate('/allocation')}>Open resource allocation</Button>}
              {emps.length === 1 && <Button onClick={() => navigate(`/team/${emps[0].id}`)}>View {emps[0].name.split(' ')[0]}'s profile</Button>}
            </div>
            {roster && c.kind !== 'advisory' && (
              c.acknowledged ? (
                <div className="flex items-start justify-between gap-3 rounded-sm border border-line bg-surface-2/50 px-3 py-2.5 text-[12.5px]">
                  <span className="text-ink-2"><span className="text-muted">Acknowledged:</span> “{c.acknowledged.note}”</span>
                  <Button size="xs" variant="ghost" icon={Undo2} onClick={unack}>Reopen</Button>
                </div>
              ) : (
                <div>
                  <div className="label mb-1.5 flex items-center gap-1.5"><MessageSquareText className="size-3.5" />Acknowledge</div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Textarea className="min-h-[38px] flex-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder={c.kind === 'preference' ? 'e.g. Discussed with the employee' : 'Reason this is accepted for now'} />
                    <Button disabled={note.trim().length < 4} onClick={() => { acknowledge(month, c.key, note.trim()); setNote(''); toast({ type: 'info', title: 'Issue acknowledged' }); }}>Acknowledge</Button>
                  </div>
                </div>
              )
            )}
          </>
        )}
        {c.type === 'GAP' && c.acknowledged && <Button size="sm" variant="ghost" icon={Undo2} onClick={unack}>Reopen this gap</Button>}
        <div className="border-t border-line pt-3">
          <Button variant="ghost" icon={CalendarDays} onClick={viewRoster}>View affected roster</Button>
        </div>
      </div>
    </div>
  );
}
