import { useMemo, useState } from 'react';
import { UserRound, AlertTriangle } from 'lucide-react';
import { useStore, newId } from '../../store/AppStore.jsx';
import { assigneesOf, bpLabel } from '../../services/context.js';
import { Button, Field, Input, Modal, MultiSelect, Select, WeekdayPicker, useToast } from '../ui/index.js';

const ROLES = ['Associate', 'Senior Associate', 'Relief Associate', 'Pod Lead'];

export function EmployeeModal({ employee, onClose }) {
  const { ctx, ws, patch } = useStore();
  const toast = useToast();
  const isNew = !employee;
  const nextCode = `EMP-${String(Math.max(0, ...ws.employees.map((e) => Number(e.code.slice(4)) || 0)) + 1).padStart(3, '0')}`;
  const [form, setForm] = useState(() => ({
    name: employee?.name || '',
    email: employee?.email || '',
    code: employee?.code || nextCode,
    role: employee?.role || 'Associate',
    podId: employee?.podId || ctx.pods[0].id,
    skills: employee?.skills || ['cs'],
    preferredOffDays: employee?.preferredOffDays || [0],
    availability: employee?.availability || 'ALL_DAYS',
    weeklyOffs: employee?.weeklyOffs ?? '',
    baseLoad: employee?.baseLoad ?? 0,
    location: employee?.location || 'Pune',
    joinDate: employee?.joinDate || new Date().toISOString().slice(0, 10),
  }));
  const currentBps = (ctx.assignmentsByEmp.get(employee?.id) || []).map((a) => a.bpId);
  const [bpIds, setBpIds] = useState(currentBps);
  const [brandIds, setBrandIds] = useState(() => [...new Set(currentBps.map((id) => ctx.bpById.get(id)?.brandId).filter(Boolean))]);
  const [errors, setErrors] = useState({});
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const bpOptions = ctx.bps
    .filter((bp) => bp.active && (!brandIds.length || brandIds.includes(bp.brandId)))
    .map((bp) => ({ value: bp.id, label: bpLabel(ctx, bp), hint: `${assigneesOf(ctx, bp.id).length} assigned` }));

  // Processes that would be left with nobody if this employee's assignment is removed.
  const orphaned = useMemo(
    () => currentBps.filter((id) => !bpIds.includes(id) && assigneesOf(ctx, id).filter((e) => e.id !== employee?.id).length === 0).map((id) => bpLabel(ctx, ctx.bpById.get(id))),
    [currentBps, bpIds, ctx, employee],
  );
  const untrained = bpIds.filter((id) => !form.skills.includes(ctx.bpById.get(id)?.processId)).map((id) => ctx.procById.get(ctx.bpById.get(id).processId).code);

  const save = () => {
    const e = {};
    if (form.name.trim().length < 3) e.name = 'Enter the full name';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) e.email = 'Enter a valid email';
    else if (ws.employees.some((x) => x.email.toLowerCase() === form.email.toLowerCase() && x.id !== employee?.id)) e.email = 'This email is already used';
    if (!form.code.trim()) e.code = 'Required';
    else if (ws.employees.some((x) => x.code === form.code.trim() && x.id !== employee?.id)) e.code = 'ID already exists';
    if (!form.skills.length) e.skills = 'Pick at least one trained process';
    setErrors(e);
    if (Object.keys(e).length) return;

    const id = employee?.id || newId('emp');
    const rec = {
      ...(employee || { status: 'active', phone: '' }),
      id,
      name: form.name.trim(),
      email: form.email.trim(),
      code: form.code.trim(),
      role: form.role,
      podId: form.podId,
      skills: [...new Set([...form.skills, ...bpIds.map((b) => ctx.bpById.get(b).processId)])],
      preferredOffDays: form.preferredOffDays,
      availability: form.availability,
      weeklyOffs: form.weeklyOffs === '' ? null : Number(form.weeklyOffs),
      baseLoad: Number(form.baseLoad) || 0,
      location: form.location,
      joinDate: form.joinDate,
    };
    const employees = isNew ? [...ws.employees, rec] : ws.employees.map((x) => (x.id === id ? rec : x));
    const kept = ws.assignments.filter((a) => a.employeeId !== id || bpIds.includes(a.bpId));
    const added = bpIds.filter((b) => !kept.some((a) => a.employeeId === id && a.bpId === b)).map((b) => ({ id: newId('asg'), employeeId: id, bpId: b }));
    let pods = ws.pods;
    if (form.role === 'Pod Lead' && ctx.podById.get(form.podId)?.leadId !== id) {
      pods = ws.pods.map((p) => (p.id === form.podId ? { ...p, leadId: id } : p));
    }
    patch({ employees, assignments: [...kept, ...added], pods }, isNew ? `Added employee ${rec.name}` : `Updated ${rec.name}'s profile and assignments`, `/team/${id}`);
    toast({ title: isNew ? 'Employee added' : 'Employee updated', description: orphaned.length ? `Warning: ${orphaned.join(', ')} now has no one assigned.` : 'Coverage has been recalculated.', type: orphaned.length ? 'warning' : 'success' });
    onClose(id);
  };

  const lead = ctx.empById.get(ctx.podById.get(form.podId)?.leadId);

  return (
    <Modal
      open
      onClose={() => onClose()}
      title={isNew ? 'Add employee' : `Edit ${employee.name}`}
      description="Profile, pod, assignments and scheduling preferences"
      size="lg"
      icon={UserRound}
      footer={
        <>
          <Button variant="ghost" onClick={() => onClose()}>Cancel</Button>
          <Button variant="primary" onClick={save}>{isNew ? 'Add employee' : 'Save changes'}</Button>
        </>
      }
    >
      <div className="space-y-6">
        <section className="grid gap-4 md:grid-cols-2">
          <Field label="Full name" required error={errors.name}><Input value={form.name} onChange={(e) => set('name', e.target.value)} invalid={!!errors.name} placeholder="e.g. Priya Shah" autoFocus /></Field>
          <Field label="Email" required error={errors.email}><Input value={form.email} onChange={(e) => set('email', e.target.value)} invalid={!!errors.email} placeholder="name@orbitcx.io" /></Field>
          <Field label="Employee ID" required error={errors.code}><Input value={form.code} onChange={(e) => set('code', e.target.value)} invalid={!!errors.code} /></Field>
          <Field label="Role"><Select value={form.role} onChange={(v) => { set('role', v); if (v === 'Pod Lead' && !form.baseLoad) set('baseLoad', 45); }} options={ROLES.map((r) => ({ value: r, label: r }))} /></Field>
          <Field label="Operational pod" hint={form.role === 'Pod Lead' ? 'Saving makes this person the pod lead.' : undefined}><Select value={form.podId} onChange={(v) => set('podId', v)} options={ctx.pods.map((p) => ({ value: p.id, label: p.name }))} /></Field>
          <Field label="Pod lead"><Input value={form.role === 'Pod Lead' ? `${form.name || 'This employee'} (on save)` : lead?.name || '—'} disabled /></Field>
        </section>

        <section className="space-y-4">
          <h3 className="label">Assignments</h3>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Brand assignment" hint="Filters the process list. Pick several for cross-brand work.">
              <MultiSelect value={brandIds} onChange={setBrandIds} placeholder="All brands" options={ctx.brands.map((b) => ({ value: b.id, label: b.name, hint: ctx.podById.get(b.podId)?.name.replace(' Operations', '') }))} />
            </Field>
            <Field label="Process assignment" hint="Each item is one brand's process this person covers.">
              <MultiSelect value={bpIds} onChange={setBpIds} placeholder="No assignments (relief / lead)" options={bpOptions} />
            </Field>
          </div>
          <Field label="Trained processes" error={errors.skills} hint="Used to decide who can back up whom.">
            <MultiSelect value={form.skills} onChange={(v) => set('skills', v)} invalid={!!errors.skills} options={ctx.processes.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))} />
          </Field>
          {(orphaned.length > 0 || untrained.length > 0) && (
            <div className="flex items-start gap-2 rounded-sm border border-warn/30 bg-warn-soft px-3 py-2 text-[12.5px] text-ink-2">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn" />
              <div>
                {orphaned.length > 0 && <div>Removing these leaves nobody assigned: <span className="text-ink">{orphaned.join(', ')}</span>. Every operating day becomes a critical gap.</div>}
                {untrained.length > 0 && <div>Not yet trained on {[...new Set(untrained)].join(', ')} — it will be added to trained processes on save.</div>}
              </div>
            </div>
          )}
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <Field label="Weekly-off preference" hint="Up to two days. Coverage takes priority over preference.">
            <WeekdayPicker value={form.preferredOffDays} onChange={(v) => set('preferredOffDays', v)} max={2} />
          </Field>
          <Field label="Working availability" hint="Days this person can be rostered at all.">
            <Select value={form.availability} onChange={(v) => set('availability', v)} options={ctx.calendars.map((c) => ({ value: c.id, label: c.days.length === 7 ? 'Any day' : c.short }))} />
          </Field>
          <Field label="Weekly offs per week">
            <Select value={String(form.weeklyOffs)} onChange={(v) => set('weeklyOffs', v)} options={[{ value: '', label: `Company default (${ctx.settings.weeklyOffsPerWeek})` }, { value: '1', label: '1 day' }, { value: '2', label: '2 days' }]} />
          </Field>
          <Field label="Base load (%)" hint="Non-queue duties, e.g. 45% for pod leads.">
            <Input type="number" min={0} max={100} value={form.baseLoad} onChange={(e) => set('baseLoad', e.target.value)} />
          </Field>
          <Field label="Location"><Input value={form.location} onChange={(e) => set('location', e.target.value)} /></Field>
          <Field label="Joining date"><Input type="date" value={form.joinDate} onChange={(e) => set('joinDate', e.target.value)} /></Field>
        </section>
      </div>
    </Modal>
  );
}
