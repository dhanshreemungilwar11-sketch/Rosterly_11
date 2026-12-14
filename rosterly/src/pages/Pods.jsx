import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Pencil, Boxes, Crown } from 'lucide-react';
import { useStore, newId } from '../store/AppStore.jsx';
import { PageHeader } from '../components/layout/Header.jsx';
import { Avatar, Badge, Button, Card, Field, Input, Modal, Select, Progress, useToast } from '../components/ui/index.js';
import { assigneesOf } from '../services/context.js';
import { cx, pct, healthTone, TONES } from '../lib/util.js';

const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#9887ef'];

export function PodModal({ pod, onClose }) {
  const { ctx, ws, patch } = useStore();
  const toast = useToast();
  const isNew = !pod;
  const [f, setF] = useState({ name: pod?.name || '', code: pod?.code || '', leadId: pod?.leadId || '', focus: pod?.focus || '' });
  const [err, setErr] = useState({});
  const candidates = ctx.activeEmployees.filter((e) => isNew || e.podId === pod.id || e.role === 'Pod Lead' || e.role === 'Senior Associate');
  const save = () => {
    const e = {};
    if (f.name.trim().length < 3) e.name = 'Required';
    if (!/^[A-Z]{2,4}$/.test(f.code.trim().toUpperCase())) e.code = '2–4 letters';
    if (!f.leadId) e.leadId = 'Choose a pod lead';
    setErr(e);
    if (Object.keys(e).length) return;
    const id = pod?.id || newId('pod');
    const rec = { ...(pod || { color: SERIES[ws.pods.length % SERIES.length] }), id, name: f.name.trim(), code: f.code.trim().toUpperCase(), leadId: f.leadId, focus: f.focus };
    const pods = isNew ? [...ws.pods, rec] : ws.pods.map((p) => (p.id === id ? rec : p));
    // The lead belongs to the pod and carries the pod-lead role.
    const employees = ws.employees.map((emp) => {
      if (emp.id === f.leadId) return { ...emp, podId: id, role: 'Pod Lead', baseLoad: emp.baseLoad || 45 };
      if (pod && emp.id === pod.leadId && emp.id !== f.leadId) return { ...emp, role: 'Senior Associate', baseLoad: 0 };
      return emp;
    });
    patch({ pods, employees }, `${isNew ? 'Created pod' : 'Updated pod'} ${rec.name} (lead: ${ctx.empById.get(f.leadId)?.name})`, `/pods/${id}`);
    toast({ title: isNew ? 'Pod created' : 'Pod updated' });
    onClose(id);
  };
  return (
    <Modal open onClose={() => onClose()} title={isNew ? 'Create pod' : `Edit ${pod.name}`} icon={Boxes} footer={<><Button variant="ghost" onClick={() => onClose()}>Cancel</Button><Button variant="primary" onClick={save}>{isNew ? 'Create pod' : 'Save'}</Button></>}>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Pod name" required error={err.name} className="md:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} invalid={!!err.name} placeholder="e.g. Sigma Operations" autoFocus /></Field>
        <Field label="Code" required error={err.code}><Input value={f.code} maxLength={4} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} invalid={!!err.code} /></Field>
        <Field label="Pod lead" required error={err.leadId} className="md:col-span-3" hint="The lead moves into this pod and becomes its first backup.">
          <Select value={f.leadId} onChange={(v) => setF({ ...f, leadId: v })} placeholder="Select an employee" invalid={!!err.leadId} options={candidates.map((e) => ({ value: e.id, label: `${e.name} · ${e.role} · ${ctx.podById.get(e.podId)?.name}` }))} />
        </Field>
        <Field label="Focus" className="md:col-span-3"><Input value={f.focus} onChange={(e) => setF({ ...f, focus: e.target.value })} placeholder="e.g. Beauty and fashion brands" /></Field>
      </div>
    </Modal>
  );
}

export default function Pods() {
  const { ctx, analysis, ws, month } = useStore();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(null);
  const covers = ws.rosters[month]?.covers || [];

  return (
    <div>
      <PageHeader title="Pods & Teams" description="Operational pods, their leads and the brands they run. Backups are drawn from the same pod first." actions={<Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Create pod</Button>} />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {ctx.pods.map((p) => {
          const lead = ctx.empById.get(p.leadId);
          const members = ctx.activeEmployees.filter((e) => e.podId === p.id);
          const brands = ctx.brands.filter((b) => b.podId === p.id && b.status === 'active');
          const bps = ctx.bps.filter((bp) => bp.active && brands.some((b) => b.id === bp.brandId));
          const procs = [...new Set(bps.map((bp) => bp.processId))];
          const agg = analysis.coverage.byPod.get(p.id) || { rate: 1, gapDays: 0 };
          const tone = healthTone(agg.rate);
          const podCovers = covers.filter((c) => ctx.empById.get(c.employeeId)?.podId === p.id).length;
          const singles = brands.filter((b) => new Set((ctx.bpsByBrand.get(b.id) || []).flatMap((bp) => assigneesOf(ctx, bp.id).map((e) => e.id))).size === 1).length;
          return (
            <Card key={p.id} className="flex cursor-pointer flex-col transition-colors hover:border-line-strong" onClick={() => navigate(`/pods/${p.id}`)}>
              <div className="flex items-start justify-between p-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="size-2.5 rounded-[3px]" style={{ background: p.color }} />
                    <h3 className="text-[15px] font-semibold text-ink">{p.name}</h3>
                  </div>
                  <p className="mt-0.5 text-[12px] text-muted">{p.focus}</p>
                </div>
                <Button size="icon-sm" variant="ghost" icon={Pencil} aria-label="Edit pod" onClick={(e) => { e.stopPropagation(); setEditing(p); }} />
              </div>
              <div className="flex items-center gap-2.5 px-4 pb-3">
                <Avatar name={lead?.name} size={30} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[13px] font-medium text-ink">{lead?.name}<Crown className="size-3 text-warn" /></div>
                  <div className="text-[11.5px] text-muted">Pod lead</div>
                </div>
                <div className="ml-auto flex -space-x-1.5">{members.filter((m) => m.id !== p.leadId).slice(0, 5).map((m) => <Avatar key={m.id} name={m.name} size={22} ring />)}</div>
              </div>
              <div className="grid grid-cols-4 border-y border-line text-center">
                {[['Employees', members.length], ['Brands', brands.length], ['Processes', procs.length], ['Covers', podCovers]].map(([l, v]) => (
                  <div key={l} className="border-r border-line py-2.5 last:border-0">
                    <div className="num text-[16px] font-semibold text-ink">{v}</div>
                    <div className="text-[11px] text-muted">{l}</div>
                  </div>
                ))}
              </div>
              <div className="mt-auto space-y-2 p-4">
                <div className="flex flex-wrap gap-1">{brands.map((b) => <Badge key={b.id} title={b.name}>{b.code}</Badge>)}</div>
                <div className="flex items-center gap-2 pt-1">
                  <Progress value={agg.rate} tone={tone} className="flex-1" height={5} />
                  <span className={cx('num text-[12px] font-medium', TONES[tone].text)}>{pct(agg.rate, 1)}</span>
                </div>
                <div className="text-[11.5px] text-muted">{singles} single-resource brand{singles === 1 ? '' : 's'} · {agg.gapDays ? `${agg.gapDays} gap days` : 'no gaps'} this month</div>
              </div>
            </Card>
          );
        })}
      </div>
      {editing && <PodModal pod={editing === 'new' ? null : editing} onClose={(id) => { const wasNew = editing === 'new'; setEditing(null); if (id && wasNew) navigate(`/pods/${id}`); }} />}
    </div>
  );
}
