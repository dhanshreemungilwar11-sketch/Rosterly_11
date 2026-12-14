import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, FlaskConical, RotateCcw, Wand2, UserX, ShieldCheck, Lightbulb, UserPlus, CheckCircle2, Siren, Users, ArrowRight } from 'lucide-react';
import { useStore } from '../store/AppStore.jsx';
import { PageHeader } from '../components/layout/Header.jsx';
import { Avatar, Badge, Button, Card, Segmented, Select, useToast } from '../components/ui/index.js';
import { ResolveGap } from '../components/conflicts/ResolveGap.jsx';
import { CoverageCell } from '../components/roster/cells.jsx';
import { coverageFor } from '../services/coverageValidator.js';
import { dayStatus, STATUS } from '../services/availability.js';
import { rankCoverCandidates } from '../services/resourceAllocator.js';
import { assigneesOf, bpLabel } from '../services/context.js';
import { addCover } from '../services/rosterEngine.js';
import { brandStaffing } from '../services/staffing.js';
import { DEMO_MONTH } from '../data/roster.js';
import { fmtDay, fmtDate, monthLabel, weekdayOf } from '../lib/dates.js';
import { cx } from '../lib/util.js';

function Step({ n, title, done, active, children }) {
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      <span className="absolute top-8 bottom-0 left-[13px] w-px bg-line" />
      <span className={cx('relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full border text-[12px] font-semibold', done ? 'border-ok/50 bg-ok-soft text-ok' : active ? 'border-accent bg-accent-soft text-accent-strong' : 'border-line-strong bg-surface-2 text-subtle')}>
        {done ? <Check className="size-3.5" strokeWidth={3} /> : n}
      </span>
      <div className={cx('min-w-0 flex-1 pt-0.5', !done && !active && 'opacity-55')}>
        <h3 className="text-[13.5px] font-semibold text-ink">{title}</h3>
        <div className="mt-1.5 text-[12.5px] text-ink-2">{children}</div>
      </div>
    </li>
  );
}

function useScenarioBase() {
  const store = useStore();
  const { ws, month, setMonth } = store;
  const roster = ws.rosters[month];
  const generated = roster && roster.status !== 'not_generated';
  return { ...store, roster, generated, setMonth };
}

function GenerateStep({ n }) {
  const { generated, roster, month, generate } = useScenarioBase();
  const toast = useToast();
  return (
    <Step n={n} title={`Generate the ${monthLabel(month)} roster`} done={generated} active={!generated}>
      {generated ? (
        <span>Roster v{roster.version} exists ({roster.covers.length} backup covers). <button className="text-accent-strong hover:underline" onClick={() => { generate(month); toast({ title: 'Roster regenerated' }); }}>Regenerate</button></span>
      ) : (
        <Button variant="primary" size="sm" icon={Wand2} onClick={() => generate(month)}>Generate roster</Button>
      )}
    </Step>
  );
}

// ---------------------------------------------------------------------------- scenario 1
function SingleResourceScenario() {
  const { ctx, ws, month, roster, generated, commit, validate, saveRoster } = useScenarioBase();
  const toast = useToast();
  const singles = useMemo(() => ctx.brands.filter((b) => b.status === 'active' && brandStaffing(ctx, b.id).single), [ctx]);
  const [brandId, setBrandId] = useState(singles.find((b) => b.code === 'URN')?.id || singles[0]?.id);
  const s = brandStaffing(ctx, brandId);
  const owner = s.people[0];
  const workDays = useMemo(() => (generated ? ctx.ws && analysisDates(month).filter((d) => s.bps.every((bp) => coverageFor(ctx, roster, bp, d).operates) && dayStatus(ctx, roster, owner.id, d) === STATUS.WORK) : []), [ctx, roster, owner, s.bps, generated, month]);
  const [date, setDate] = useState(null);
  // Once the owner is marked unavailable, that day stays the scenario day.
  const existing = ws.leaves.find((l) => l.id.startsWith(`scn1-${owner?.id}-`));
  const day = existing?.startDate || (date && workDays.includes(date) ? date : workDays.find((d) => d >= `${month}-18`) || workDays[0]);
  const leaveId = `scn1-${owner?.id}-${day}`;
  const leave = existing;
  const [validated, setValidated] = useState(null);
  const covs = s.bps.map((bp) => ({ bp, cov: coverageFor(ctx, roster, bp, day) }));
  const gaps = covs.filter((c) => c.cov.gap > 0);
  const unavailable = !!leave;
  const resolved = unavailable && gaps.length === 0;

  const markUnavailable = () => {
    const l = { id: leaveId, employeeId: owner.id, type: 'sick', startDate: day, endDate: day, status: 'approved', reason: 'Scenario Lab: sudden illness', requestedAt: day, decidedAt: day, decidedBy: 'Operations Manager', note: '' };
    commit((w) => ({ ...w, leaves: [...w.leaves, l] }), { type: 'upsert', collection: 'leaves', item: l }, { type: 'leave', text: `${owner.name} marked unavailable on ${fmtDate(day)} (Scenario Lab)`, link: '/scenarios' });
    setValidated(null);
  };
  const runValidation = () => {
    const res = validate(month);
    setValidated({ at: Date.now(), conflicts: res.analysis.conflicts.filter((c) => c.type === 'GAP' && c.brandId === brandId && c.date === day) });
  };
  const assignBest = () => {
    let r = roster;
    const names = [];
    for (const { bp } of gaps) {
      const best = rankCoverCandidates(ctx, r, bp.id, day).find((c) => c.eligible);
      if (best) {
        r = addCover(r, { date: day, employeeId: best.employee.id, bpId: bp.id, note: 'scenario' });
        names.push(`${best.employee.name.split(' ')[0]} → ${ctx.procById.get(bp.processId).code}`);
      }
    }
    if (names.length) {
      saveRoster(month, r, `Backups assigned for ${ctx.brandById.get(brandId).name} on ${fmtDate(day)}: ${names.join(', ')}`);
      toast({ title: 'Best backups assigned', description: names.join(' · ') });
    } else toast({ type: 'warning', title: 'No eligible backup', description: 'Try moving a weekly off or a cross-pod backup in the panel below.' });
  };
  const reset = () => {
    commit(
      (w) => ({
        ...w,
        leaves: w.leaves.filter((l) => !l.id.startsWith('scn1-')),
        rosters: { ...w.rosters, [month]: { ...w.rosters[month], covers: w.rosters[month].covers.filter((c) => !(c.source === 'manual' && c.date === day && s.bps.some((bp) => bp.id === c.bpId))) } },
      }),
      { type: 'bulk' },
      { type: 'roster', text: 'Scenario Lab reset (single-resource scenario)', link: '/scenarios' },
    );
    setValidated(null);
  };

  if (!owner) return <p className="text-muted">No single-resource brand found.</p>;

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <Card className="p-5">
        <div className="mb-5 flex flex-wrap items-end gap-3">
          <label className="text-[12px] text-muted">Brand<Select className="mt-1 w-56" value={brandId} onChange={(v) => { setBrandId(v); setValidated(null); }} options={singles.map((b) => ({ value: b.id, label: `${b.name} (${brandStaffing(ctx, b.id).people[0]?.name.split(' ')[0]})` }))} /></label>
          <label className="text-[12px] text-muted">Required working day<Select className="mt-1 w-48" value={day || ''} onChange={(v) => { setDate(v); setValidated(null); }} disabled={!generated || unavailable} options={[...new Set([...(day ? [day] : []), ...workDays])].sort().map((d) => ({ value: d, label: fmtDay(d) }))} /></label>
          <Button className="ml-auto" size="sm" variant="ghost" icon={RotateCcw} onClick={reset} disabled={!unavailable}>Reset scenario</Button>
        </div>
        <ol>
          <GenerateStep n={1} />
          <Step n={2} title={`${ctx.brandById.get(brandId).name} has one dedicated employee`} done={generated} active={generated && !unavailable}>
            <div className="flex items-center gap-2"><Avatar name={owner.name} size={22} /><span><span className="text-ink">{owner.name}</span> covers all {s.bps.length} processes on {day ? fmtDay(day) : '—'}:</span></div>
            {day && (
              <div className="mt-2 flex flex-wrap gap-2">
                {covs.map(({ bp, cov }) => (
                  <div key={bp.id} className="w-24 rounded-sm border border-line p-1.5 text-center">
                    <div className="mb-1 text-[11px] font-medium" style={{ color: ctx.procById.get(bp.processId).color }}>{ctx.procById.get(bp.processId).code}</div>
                    <CoverageCell cov={cov} />
                  </div>
                ))}
              </div>
            )}
          </Step>
          <Step n={3} title={`Mark ${owner.name.split(' ')[0]} unavailable on ${day ? fmtDay(day) : 'a required day'}`} done={unavailable} active={generated && !unavailable}>
            {unavailable ? <span>Approved sick leave recorded. The roster now shows {owner.name.split(' ')[0]} as on leave.</span> : <Button size="sm" variant="primary" icon={UserX} disabled={!generated || !day} onClick={markUnavailable}>Mark unavailable (sick leave)</Button>}
          </Step>
          <Step n={4} title="Run validation" done={!!validated} active={unavailable && !validated}>
            {validated ? (
              <span>Validated. {validated.conflicts.length ? <span className="text-bad">{validated.conflicts.length} critical gap{validated.conflicts.length > 1 ? 's' : ''} for {ctx.brandById.get(brandId).name}.</span> : 'No gaps were found.'}</span>
            ) : (
              <Button size="sm" variant="primary" icon={ShieldCheck} disabled={!unavailable} onClick={runValidation}>Validate roster</Button>
            )}
          </Step>
          <Step n={5} title="See the coverage gap and why it happened" done={!!validated && validated.conflicts.length > 0} active={!!validated && !resolved}>
            {validated?.conflicts.length ? (
              <ul className="space-y-1.5">
                {validated.conflicts.map((c) => (
                  <li key={c.key} className="flex gap-2"><Siren className="mt-0.5 size-3.5 shrink-0 text-bad" /><span><span className="text-ink">{ctx.procById.get(c.processId).name}: {c.available}/{c.required}.</span> {c.summary}</span></li>
                ))}
              </ul>
            ) : <span className="text-muted">Appears after validation.</span>}
          </Step>
          <Step n={6} title="Get backup suggestions and assign" done={resolved && !!validated} active={!!validated && !resolved}>
            {validated && !resolved ? (
              <div className="space-y-2">
                <p>The engine ranks trained, working colleagues by pod, brand familiarity and spare capacity. Assign the top match for every gap in one click, or pick someone in the panel on the right.</p>
                <Button size="sm" variant="primary" icon={UserPlus} onClick={assignBest}>Assign best backups</Button>
              </div>
            ) : resolved && validated ? <span>Backups assigned.</span> : <span className="text-muted">Available once the gap is found.</span>}
          </Step>
          <Step n={7} title="Recalculate coverage" done={resolved && !!validated} active={false}>
            {unavailable ? (
              resolved ? (
                <span className="flex items-center gap-1.5 text-ok"><CheckCircle2 className="size-4" />All {s.bps.length} processes covered again on {fmtDay(day)} — the conflict is resolved.</span>
              ) : (
                <span className="text-warn">{gaps.length} process{gaps.length > 1 ? 'es' : ''} still uncovered.</span>
              )
            ) : <span className="text-muted">Live result shows here.</span>}
          </Step>
        </ol>
      </Card>
      <Card className="h-fit p-4">
        <div className="label mb-3">Live coverage · {day ? fmtDay(day) : ''}</div>
        {unavailable && gaps.length > 0 ? (
          <ResolveGap bpId={gaps[0].bp.id} date={day} compact conflict={validated?.conflicts.find((c) => c.bpId === gaps[0].bp.id)} />
        ) : (
          <div className="space-y-2">
            {covs.map(({ bp, cov }) => (
              <div key={bp.id} className="flex items-center justify-between rounded-sm border border-line px-3 py-2 text-[12.5px]">
                <span className="text-ink-2">{ctx.procById.get(bp.processId).name}</span>
                <span className="flex items-center gap-2">
                  <span className="text-muted">{[...cov.workers.map((id) => ctx.empById.get(id).name.split(' ')[0]), ...cov.covers.map((c) => `${ctx.empById.get(c.employeeId).name.split(' ')[0]} (backup)`)].join(', ')}</span>
                  <Badge tone={cov.gap ? 'bad' : 'ok'}>{cov.available}/{cov.required}</Badge>
                </span>
              </div>
            ))}
            <p className="pt-1 text-[12px] text-muted">{unavailable ? 'Covered by backups — nothing silently left empty.' : `Follow the steps to take ${owner.name.split(' ')[0]} out and watch coverage react.`}</p>
          </div>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------- scenario 2
function TeamScenario() {
  const { ctx, ws, month, roster, generated, commit, validate } = useScenarioBase();
  const navigate = useNavigate();
  const shared = useMemo(() => ctx.bps.filter((bp) => bp.active && assigneesOf(ctx, bp.id).length >= 2), [ctx]);
  const [bpId, setBpId] = useState(shared.find((b) => b.id === 'bp-ftf-cs')?.id || shared[0]?.id);
  const bp = ctx.bpById.get(bpId);
  const team = assigneesOf(ctx, bpId);
  const day = useMemo(() => (generated ? analysisDates(month).find((d) => coverageFor(ctx, roster, bp, d).operates && weekdayOf(d) !== 0 && team.every((e) => dayStatus(ctx, roster, e.id, d) === STATUS.WORK) && !ws.leaves.some((l) => l.id.startsWith('scn2-') && l.startDate === d)) : null), [ctx, roster, bp, team, generated, month, ws.leaves]);
  const scenarioLeaves = ws.leaves.filter((l) => l.id.startsWith(`scn2-${bpId}`));
  const scnDay = scenarioLeaves[0]?.startDate || day;
  const out = scenarioLeaves.map((l) => l.employeeId);
  const cov = scnDay ? coverageFor(ctx, roster, bp, scnDay) : null;
  const [validated, setValidated] = useState(false);
  const next = team.find((e) => !out.includes(e.id));

  const takeOut = (emp) => {
    const l = { id: `scn2-${bpId}-${emp.id}`, employeeId: emp.id, type: 'unplanned', startDate: scnDay, endDate: scnDay, status: 'approved', reason: 'Scenario Lab: unavailable', requestedAt: scnDay, decidedAt: scnDay, decidedBy: 'Operations Manager', note: '' };
    commit((w) => ({ ...w, leaves: [...w.leaves, l] }), { type: 'upsert', collection: 'leaves', item: l }, { type: 'leave', text: `${emp.name} marked unavailable on ${fmtDate(scnDay)} (Scenario Lab)`, link: '/scenarios' });
    setValidated(false);
  };
  const reset = () => {
    commit((w) => ({ ...w, leaves: w.leaves.filter((l) => !l.id.startsWith('scn2-')), rosters: { ...w.rosters, [month]: { ...w.rosters[month], covers: w.rosters[month].covers.filter((c) => !(c.source === 'manual' && c.date === scnDay && c.bpId === bpId)) } } }), { type: 'bulk' }, { type: 'roster', text: 'Scenario Lab reset (team scenario)', link: '/scenarios' });
    setValidated(false);
  };

  if (!bp) return null;
  const brand = ctx.brandById.get(bp.brandId);
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <Card className="p-5">
        <div className="mb-5 flex flex-wrap items-end gap-3">
          <label className="text-[12px] text-muted">Shared process<Select className="mt-1 w-72" value={bpId} onChange={(v) => { reset(); setBpId(v); }} options={shared.map((b) => ({ value: b.id, label: `${bpLabel(ctx, b)} (${assigneesOf(ctx, b.id).length} people, min ${b.minStaff})` }))} /></label>
          <Button className="ml-auto" size="sm" variant="ghost" icon={RotateCcw} onClick={reset} disabled={!out.length}>Reset scenario</Button>
        </div>
        <ol>
          <GenerateStep n={1} />
          <Step n={2} title={`${team.length} employees share ${brand.name} ${ctx.procById.get(bp.processId).name}`} done={generated} active={generated && !out.length}>
            <div className="flex flex-wrap items-center gap-2">
              {team.map((e) => <span key={e.id} className={cx('flex items-center gap-1.5 rounded-sm border py-1 pr-2 pl-1 text-[12px]', out.includes(e.id) ? 'border-warn/30 text-warn line-through' : 'border-line text-ink-2')}><Avatar name={e.name} size={18} />{e.name}</span>)}
            </div>
            <p className="mt-2 text-muted">Minimum {bp.dayMins?.[weekdayOf(scnDay || `${month}-04`)] ?? bp.minStaff} on {scnDay ? fmtDay(scnDay) : 'the chosen day'} — all {team.length} are rostered to work.</p>
          </Step>
          <Step n={3} title={`Take ${next?.name.split(' ')[0] || 'one person'} out on ${scnDay ? fmtDay(scnDay) : '—'}`} done={out.length > 0} active={generated && !out.length}>
            {out.length ? <span>{out.map((id) => ctx.empById.get(id).name).join(' and ')} marked unavailable.</span> : <Button size="sm" variant="primary" icon={UserX} disabled={!scnDay} onClick={() => takeOut(team[1] || team[0])}>Mark {(team[1] || team[0]).name.split(' ')[0]} unavailable</Button>}
          </Step>
          <Step n={4} title="Validate: can the rest of the team hold coverage?" done={validated} active={out.length > 0 && !validated}>
            {validated ? (
              cov.gap === 0 ? (
                <span className="flex items-start gap-1.5 text-ok"><CheckCircle2 className="mt-0.5 size-4 shrink-0" />Yes. {cov.workers.map((id) => ctx.empById.get(id).name.split(' ')[0]).join(' and ')} still give {cov.available} of {cov.required} required. No gap, nothing to do.</span>
              ) : (
                <span className="flex items-start gap-1.5 text-warn"><Siren className="mt-0.5 size-4 shrink-0" />No — only {cov.available} of {cov.required} available. A backup is needed (panel on the right).</span>
              )
            ) : <Button size="sm" variant="primary" icon={ShieldCheck} disabled={!out.length} onClick={() => { validate(month); setValidated(true); }}>Validate roster</Button>}
          </Step>
          <Step n={5} title="Push it further" done={out.length > 1} active={validated && out.length === 1 && cov.gap === 0}>
            {out.length === 1 && next && cov.gap === 0 ? (
              <div className="space-y-2">
                <p>What if a second person drops out the same day?</p>
                <Button size="sm" icon={UserX} onClick={() => takeOut(next)}>Also mark {next.name.split(' ')[0]} unavailable</Button>
              </div>
            ) : out.length > 1 ? (
              <span>{cov.gap ? 'Now the process falls below its minimum — resolve it with a backup on the right.' : 'Covered again after the backup was assigned.'}</span>
            ) : <span className="text-muted">Optional.</span>}
          </Step>
        </ol>
      </Card>
      <Card className="h-fit p-4">
        <div className="label mb-3">Live coverage · {scnDay ? fmtDay(scnDay) : ''}</div>
        {cov && cov.gap > 0 ? (
          <ResolveGap bpId={bpId} date={scnDay} compact />
        ) : cov ? (
          <div className="space-y-3 text-[12.5px]">
            <div className="flex items-center justify-between rounded-sm border border-line px-3 py-2.5"><span className="text-ink-2">{bpLabel(ctx, bp)}</span><Badge tone="ok">{cov.available}/{cov.required}</Badge></div>
            <div className="space-y-1">
              {team.map((e) => (
                <div key={e.id} className="flex items-center gap-2"><Avatar name={e.name} size={20} /><span className="flex-1 text-ink-2">{e.name}</span><Badge tone={out.includes(e.id) ? 'warn' : 'ok'}>{out.includes(e.id) ? 'Unavailable' : 'Working'}</Badge></div>
              ))}
            </div>
            <Button size="sm" variant="ghost" iconRight={ArrowRight} onClick={() => navigate(`/roster?view=brand&brand=${bp.brandId}&date=${scnDay}`)}>Open in roster</Button>
          </div>
        ) : <p className="text-muted">Generate a roster first.</p>}
      </Card>
    </div>
  );
}

function analysisDates(month) {
  const [y, m] = month.split('-').map(Number);
  const n = new Date(y, m, 0).getDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

export default function Scenarios() {
  const { month, setMonth } = useStore();
  const [tab, setTab] = useState('single');
  return (
    <div className="space-y-4">
      <PageHeader
        title="Scenario Lab"
        description="Live, step-by-step demonstrations of how the roster reacts to a change. Every step writes to the real roster — reset when you're done."
        actions={month !== DEMO_MONTH && <Button onClick={() => setMonth(DEMO_MONTH)}>Switch to {monthLabel(DEMO_MONTH)}</Button>}
      />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'single', label: 'Single-resource brand owner unavailable', icon: UserX },
          { value: 'team', label: 'One of a team unavailable', icon: Users },
        ]}
      />
      <div className="flex items-start gap-2 rounded-sm border border-line bg-surface px-3 py-2.5 text-[12.5px] text-muted">
        <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-warn" />
        {tab === 'single'
          ? 'When one person owns every process of a brand, any absence on a required day leaves the whole brand uncovered. The engine flags it as critical, explains it, and proposes eligible backups.'
          : 'When several people share a process, the engine checks whether the remaining team still meets the minimum for that day before raising anything.'}
      </div>
      {tab === 'single' ? <SingleResourceScenario /> : <TeamScenario />}
    </div>
  );
}
