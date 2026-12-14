import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Pencil, Workflow, Settings2, Users } from 'lucide-react';
import { useStore } from '../store/AppStore.jsx';
import { PageHeader } from '../components/layout/Header.jsx';
import { Avatar, Badge, Button, Card, CardHeader, Field, Input, Modal, Select, Textarea, useToast } from '../components/ui/index.js';
import { assigneesOf } from '../services/context.js';
import { WEEKDAYS, monthLabel } from '../lib/dates.js';
import { cx, pct, healthTone, TONES } from '../lib/util.js';

const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#9887ef'];

function ProcessModal({ process, onClose }) {
  const { ctx, ws, upsert } = useStore();
  const toast = useToast();
  const isNew = !process;
  const [f, setF] = useState({
    name: process?.name || '', code: process?.code || '', description: process?.description || '',
    defaultCalendarId: process?.defaultCalendarId || 'MON_SAT', defaultLoad: process?.defaultLoad ?? 25, status: process?.status || 'active',
  });
  const [err, setErr] = useState({});
  const save = () => {
    const e = {};
    if (f.name.trim().length < 3) e.name = 'Required';
    const code = f.code.trim().toUpperCase();
    if (!/^[A-Z]{2,4}$/.test(code)) e.code = '2–4 letters';
    else if (ws.processes.some((p) => p.code === code && p.id !== process?.id)) e.code = 'Code already used';
    setErr(e);
    if (Object.keys(e).length) return;
    const id = process?.id || code.toLowerCase();
    upsert('processes', { ...(process || {}), id, ...f, code, name: f.name.trim(), defaultLoad: Number(f.defaultLoad), color: process?.color || SERIES[ws.processes.length % SERIES.length] }, `${isNew ? 'Added' : 'Updated'} process ${f.name.trim()}`, '/processes');
    toast({ title: isNew ? 'Process added' : 'Process updated', description: isNew ? 'Enable it for a brand from the brand’s rules.' : undefined });
    onClose(id);
  };
  return (
    <Modal open onClose={() => onClose()} title={isNew ? 'Add process' : `Edit ${process.name}`} icon={Workflow} footer={<><Button variant="ghost" onClick={() => onClose()}>Cancel</Button><Button variant="primary" onClick={save}>{isNew ? 'Add process' : 'Save'}</Button></>}>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Process name" required error={err.name} className="md:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} invalid={!!err.name} autoFocus /></Field>
        <Field label="Code" required error={err.code}><Input value={f.code} maxLength={4} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} invalid={!!err.code} /></Field>
        <Field label="Description" className="md:col-span-3"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Default calendar" hint="Used when enabling it for a brand"><Select value={f.defaultCalendarId} onChange={(v) => setF({ ...f, defaultCalendarId: v })} options={ctx.calendars.map((c) => ({ value: c.id, label: c.name }))} /></Field>
        <Field label="Default seat load %"><Input type="number" value={f.defaultLoad} onChange={(e) => setF({ ...f, defaultLoad: e.target.value })} /></Field>
        <Field label="Status"><Select value={f.status} onChange={(v) => setF({ ...f, status: v })} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} /></Field>
      </div>
    </Modal>
  );
}

/** Edit the rules of one brand's instance of a process. */
export function BrandProcessModal({ bp, onClose }) {
  const { ctx, upsert } = useStore();
  const toast = useToast();
  const [f, setF] = useState({ calendarId: bp.calendarId, shiftId: bp.shiftId, minStaff: bp.minStaff, load: bp.load, dayMins: { ...(bp.dayMins || {}) }, notes: bp.notes || '' });
  const brand = ctx.brandById.get(bp.brandId);
  const proc = ctx.procById.get(bp.processId);
  const save = () => {
    const minStaff = Math.max(1, Math.min(10, Number(f.minStaff) || 1));
    const dayMins = Object.fromEntries(Object.entries(f.dayMins).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, Number(v)]));
    upsert('brandProcesses', { ...bp, ...f, minStaff, load: Number(f.load), dayMins }, `${brand.name} ${proc.name}: rules updated (${ctx.calById.get(f.calendarId).short}, min ${minStaff})`, `/brands/${brand.id}`);
    toast({ title: 'Rules updated', description: 'Coverage recalculated for every month.' });
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={`${brand.name} · ${proc.name}`} description="Process-specific coverage rules" icon={Settings2} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save rules</Button></>}>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Operating calendar"><Select value={f.calendarId} onChange={(v) => setF({ ...f, calendarId: v })} options={ctx.calendars.map((c) => ({ value: c.id, label: c.name }))} /></Field>
        <Field label="Shift"><Select value={f.shiftId} onChange={(v) => setF({ ...f, shiftId: v })} options={ctx.shifts.map((s) => ({ value: s.id, label: `${s.name} ${s.start}–${s.end}` }))} /></Field>
        <Field label="Minimum staff" hint="Required on every operating day"><Input type="number" min={1} max={10} value={f.minStaff} onChange={(e) => setF({ ...f, minStaff: e.target.value })} /></Field>
        <Field label="Seat load %" hint="Share of a person's day per seat"><Input type="number" min={5} max={100} value={f.load} onChange={(e) => setF({ ...f, load: e.target.value })} /></Field>
        <Field label="Minimum on specific weekdays" hint="Leave blank to use the default" className="md:col-span-2">
          <div className="flex gap-1.5">
            {WEEKDAYS.map((w, i) => (
              <label key={w} className="flex flex-col items-center gap-1 text-[11px] text-muted">
                {w}
                <input value={f.dayMins[i] ?? ''} placeholder="–" onChange={(e) => setF({ ...f, dayMins: { ...f.dayMins, [i]: e.target.value.replace(/\D/g, '').slice(0, 1) } })} className="field h-8 w-10 px-0 text-center" />
              </label>
            ))}
          </div>
        </Field>
        <Field label="Notes" className="md:col-span-2"><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="e.g. Client SLA requires weekend cover" /></Field>
      </div>
    </Modal>
  );
}

export default function Processes() {
  const { ctx, analysis, month } = useStore();
  const navigate = useNavigate();
  const [sel, setSel] = useState(ctx.processes[0]?.id);
  const [editing, setEditing] = useState(null);
  const [editingBp, setEditingBp] = useState(null);

  const stats = useMemo(
    () =>
      ctx.processes.map((p) => {
        const bps = ctx.bps.filter((b) => b.processId === p.id && b.active);
        const people = [...new Set(bps.flatMap((b) => assigneesOf(ctx, b.id).map((e) => e.id)))];
        const trained = ctx.activeEmployees.filter((e) => e.skills?.includes(p.id)).length;
        const agg = analysis.coverage.byProcess.get(p.id) || { rate: 1, gapDays: 0 };
        return { p, bps, people, trained, agg, seats: bps.reduce((s, b) => s + b.minStaff, 0) };
      }),
    [ctx, analysis],
  );
  const cur = stats.find((s) => s.p.id === sel) || stats[0];

  return (
    <div className="space-y-4">
      <PageHeader title="Processes" description="Operational processes and their brand-specific requirements. The same process can run on different calendars and minimums for different brands." actions={<Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Add process</Button>} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        {stats.map(({ p, bps, people, agg, trained }) => (
          <button key={p.id} onClick={() => setSel(p.id)} className={cx('card p-4 text-left transition-colors', sel === p.id ? 'border-accent/60 bg-surface-2' : 'hover:border-line-strong')}>
            <div className="flex items-center justify-between">
              <span className="rounded-[4px] px-1.5 py-0.5 font-mono text-[11px] font-semibold" style={{ background: p.color + '22', color: p.color }}>{p.code}</span>
              {p.status !== 'active' ? <Badge tone="off">Inactive</Badge> : agg.gapDays > 0 ? <Badge tone="bad">{agg.gapDays} gaps</Badge> : <Badge tone="ok">Covered</Badge>}
            </div>
            <div className="mt-2.5 text-[13.5px] font-semibold text-ink">{p.name}</div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-muted">
              <div><div className="num text-[15px] font-semibold text-ink">{bps.length}</div>brands</div>
              <div><div className="num text-[15px] font-semibold text-ink">{people.length}</div>assigned</div>
              <div><div className="num text-[15px] font-semibold text-ink">{trained}</div>trained</div>
            </div>
          </button>
        ))}
      </div>

      {cur && (
        <div className="grid gap-3 xl:grid-cols-[1fr_320px]">
          <Card className="min-w-0">
            <CardHeader
              title={cur.p.name}
              subtitle={cur.p.description}
              icon={Workflow}
              action={<Button size="sm" icon={Pencil} onClick={() => setEditing(cur.p)}>Edit process</Button>}
            />
            <div className="flex flex-wrap gap-x-6 gap-y-2 border-b border-line px-4 py-3 text-[12.5px]">
              <span className="text-muted">Default calendar <span className="text-ink">{ctx.calById.get(cur.p.defaultCalendarId)?.name}</span></span>
              <span className="text-muted">Default seat load <span className="num text-ink">{cur.p.defaultLoad}%</span></span>
              <span className="text-muted">Seats required per day <span className="num text-ink">{cur.seats}</span></span>
              <span className="text-muted">Coverage {monthLabel(month)} <span className={cx('num font-medium', TONES[healthTone(cur.agg.rate)].text)}>{pct(cur.agg.rate, 1)}</span></span>
              <Badge tone={cur.p.status === 'active' ? 'ok' : 'off'} dot>{cur.p.status === 'active' ? 'Operational' : 'Inactive'}</Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-[12.5px]">
                <thead>
                  <tr className="border-b border-line text-left text-[11px] tracking-wide text-subtle uppercase">
                    {['Brand', 'Operating calendar', 'Shift', 'Min staffing', 'Assigned', 'Gap days', ''].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {cur.bps.map((bp) => {
                    const as = assigneesOf(ctx, bp.id);
                    const agg = analysis.coverage.byBp.get(bp.id);
                    return (
                      <tr key={bp.id} className="border-b border-line/60 last:border-0 hover:bg-surface-2/50">
                        <td className="px-4 py-2.5"><button onClick={() => navigate(`/brands/${bp.brandId}`)} className="font-medium text-ink hover:text-accent-strong">{ctx.brandById.get(bp.brandId).name}</button><div className="text-[11.5px] text-muted">{ctx.podById.get(ctx.brandById.get(bp.brandId).podId).name}</div></td>
                        <td className="px-4 py-2.5 text-ink-2">{ctx.calById.get(bp.calendarId)?.name}</td>
                        <td className="px-4 py-2.5 text-ink-2">{ctx.shiftById.get(bp.shiftId)?.name}</td>
                        <td className="px-4 py-2.5 text-ink-2">{bp.minStaff}{Object.entries(bp.dayMins || {}).map(([d, v]) => <span key={d} className="ml-1.5 text-[11.5px] text-warn">{WEEKDAYS[d]} {v}</span>)}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <div className="flex -space-x-1.5">{as.map((e) => <Avatar key={e.id} name={e.name} size={20} ring />)}</div>
                            <span className={cx('text-[12px]', as.length <= bp.minStaff ? 'text-warn' : 'text-muted')}>{as.length ? as.map((e) => e.name.split(' ')[0]).join(', ') : <span className="text-bad">Nobody</span>}</span>
                          </div>
                        </td>
                        <td className={cx('num px-4 py-2.5', agg?.gapDays ? 'text-bad' : 'text-ok')}>{agg?.gapDays || 0}</td>
                        <td className="px-4 py-2.5 text-right"><Button size="xs" variant="ghost" icon={Settings2} onClick={() => setEditingBp(bp)}>Rules</Button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!cur.bps.length && <p className="px-4 py-6 text-center text-[12.5px] text-muted">No brand runs this process yet. Enable it from a brand’s rules.</p>}
            </div>
          </Card>
          <Card>
            <CardHeader title="People" subtitle="Assigned and trained backups" icon={Users} />
            <div className="p-4">
              <div className="label mb-2">Assigned · {cur.people.length}</div>
              <div className="mb-4 flex flex-wrap gap-1.5">
                {cur.people.map((id) => <button key={id} onClick={() => navigate(`/team/${id}`)} className="flex items-center gap-1.5 rounded-sm border border-line bg-surface-2 py-1 pr-2 pl-1 text-[12px] text-ink-2 hover:text-ink"><Avatar name={ctx.empById.get(id).name} size={18} />{ctx.empById.get(id).name}</button>)}
              </div>
              <div className="label mb-2">Trained backups (not assigned)</div>
              <div className="flex flex-wrap gap-1.5">
                {ctx.activeEmployees.filter((e) => e.skills?.includes(cur.p.id) && !cur.people.includes(e.id)).map((e) => (
                  <button key={e.id} onClick={() => navigate(`/team/${e.id}`)} className="flex items-center gap-1.5 rounded-sm border border-line py-1 pr-2 pl-1 text-[12px] text-muted hover:text-ink"><Avatar name={e.name} size={18} />{e.name}</button>
                ))}
              </div>
            </div>
          </Card>
        </div>
      )}
      {editing && <ProcessModal process={editing === 'new' ? null : editing} onClose={(id) => { setEditing(null); if (id) setSel(id); }} />}
      {editingBp && <BrandProcessModal bp={editingBp} onClose={() => setEditingBp(null)} />}
    </div>
  );
}
