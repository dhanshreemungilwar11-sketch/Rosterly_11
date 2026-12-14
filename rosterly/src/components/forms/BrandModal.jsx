import { useState } from 'react';
import { Building2, AlertTriangle } from 'lucide-react';
import { useStore } from '../../store/AppStore.jsx';
import { assigneesOf } from '../../services/context.js';
import { WEEKDAYS } from '../../lib/dates.js';
import { cx } from '../../lib/util.js';
import { Button, Checkbox, Field, Input, Modal, Select, useToast } from '../ui/index.js';

const TIERS = ['Starter', 'Growth', 'Enterprise'];

/** Add or edit a brand and the per-process operating rules that drive coverage. */
export function BrandModal({ brand, onClose }) {
  const { ctx, ws, patch } = useStore();
  const toast = useToast();
  const isNew = !brand;
  const existing = brand ? ws.brandProcesses.filter((b) => b.brandId === brand.id) : [];
  const [form, setForm] = useState({
    name: brand?.name || '',
    code: brand?.code || '',
    podId: brand?.podId || ctx.pods[0].id,
    industry: brand?.industry || '',
    tier: brand?.tier || 'Starter',
    status: brand?.status || 'active',
  });
  const [procs, setProcs] = useState(() =>
    Object.fromEntries(
      ctx.processes.map((p) => {
        const bp = existing.find((b) => b.processId === p.id);
        return [p.id, { enabled: bp ? bp.active : isNew && p.id === 'cs', calendarId: bp?.calendarId || p.defaultCalendarId, shiftId: bp?.shiftId || 'GEN', minStaff: bp?.minStaff ?? 1, load: bp?.load ?? p.defaultLoad, dayMins: bp?.dayMins || {}, id: bp?.id }];
      }),
    ),
  );
  const [errors, setErrors] = useState({});
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setP = (pid, k, v) => setProcs((s) => ({ ...s, [pid]: { ...s[pid], [k]: v } }));

  const disabling = existing.filter((bp) => bp.active && !procs[bp.processId].enabled && assigneesOf(ctx, bp.id).length);

  const save = () => {
    const e = {};
    if (form.name.trim().length < 2) e.name = 'Required';
    const code = form.code.trim().toUpperCase();
    if (!/^[A-Z0-9]{2,5}$/.test(code)) e.code = '2–5 letters or digits';
    else if (ws.brands.some((b) => b.code === code && b.id !== brand?.id)) e.code = 'Code already used';
    if (!Object.values(procs).some((p) => p.enabled)) e.procs = 'Enable at least one process';
    for (const [pid, p] of Object.entries(procs)) if (p.enabled && (p.minStaff < 1 || p.minStaff > 10)) e.procs = `${ctx.procById.get(pid).code}: minimum staff must be 1–10`;
    setErrors(e);
    if (Object.keys(e).length) return;

    const id = brand?.id || `brd-${code.toLowerCase()}-${Date.now().toString(36).slice(-4)}`;
    const rec = { ...(brand || { since: new Date().toISOString().slice(0, 10) }), id, ...form, name: form.name.trim(), code };
    const brands = isNew ? [...ws.brands, rec] : ws.brands.map((b) => (b.id === id ? rec : b));
    const others = ws.brandProcesses.filter((b) => b.brandId !== id);
    const mine = [];
    for (const [pid, p] of Object.entries(procs)) {
      const prev = existing.find((b) => b.processId === pid);
      if (!p.enabled && !prev) continue;
      mine.push({
        ...(prev || { notes: '' }),
        id: prev?.id || `bp-${code.toLowerCase()}-${pid}-${Date.now().toString(36).slice(-3)}`,
        brandId: id,
        processId: pid,
        calendarId: p.calendarId,
        shiftId: p.shiftId,
        minStaff: Number(p.minStaff),
        load: Number(p.load),
        dayMins: Object.fromEntries(Object.entries(p.dayMins).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, Number(v)])),
        active: p.enabled,
      });
    }
    patch({ brands, brandProcesses: [...others, ...mine] }, isNew ? `Added brand ${rec.name}` : `Updated ${rec.name} working rules`, `/brands/${id}`);
    toast({ title: isNew ? 'Brand added' : 'Brand rules updated', description: isNew ? 'Assign employees in Resource Allocation to staff its processes.' : 'Coverage has been recalculated with the new rules.' });
    onClose(id);
  };

  return (
    <Modal
      open
      onClose={() => onClose()}
      title={isNew ? 'Add brand' : `Edit ${brand.name}`}
      description="Brand details and the operating rules for each process"
      size="xl"
      icon={Building2}
      footer={
        <>
          <Button variant="ghost" onClick={() => onClose()}>Cancel</Button>
          <Button variant="primary" onClick={save}>{isNew ? 'Add brand' : 'Save changes'}</Button>
        </>
      }
    >
      <div className="space-y-6">
        <section className="grid gap-4 md:grid-cols-3">
          <Field label="Brand name" required error={errors.name} className="md:col-span-2"><Input value={form.name} onChange={(e) => set('name', e.target.value)} invalid={!!errors.name} autoFocus placeholder="e.g. Lumen Living" /></Field>
          <Field label="Brand code" required error={errors.code}><Input value={form.code} onChange={(e) => set('code', e.target.value.toUpperCase())} invalid={!!errors.code} placeholder="LML" maxLength={5} /></Field>
          <Field label="Operational pod"><Select value={form.podId} onChange={(v) => set('podId', v)} options={ctx.pods.map((p) => ({ value: p.id, label: p.name }))} /></Field>
          <Field label="Industry"><Input value={form.industry} onChange={(e) => set('industry', e.target.value)} placeholder="e.g. Home & living" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tier"><Select value={form.tier} onChange={(v) => set('tier', v)} options={TIERS.map((t) => ({ value: t, label: t }))} /></Field>
            <Field label="Status"><Select value={form.status} onChange={(v) => set('status', v)} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} /></Field>
          </div>
        </section>

        <section>
          <div className="mb-2 flex items-end justify-between">
            <div>
              <h3 className="text-[13px] font-semibold text-ink">Processes & coverage rules</h3>
              <p className="text-[12px] text-muted">Each process has its own calendar. The brand's calendar is separate from employees' weekly offs.</p>
            </div>
            {errors.procs && <span className="text-[12px] text-bad">{errors.procs}</span>}
          </div>
          <div className="overflow-x-auto rounded-sm border border-line">
            <table className="w-full min-w-[860px] text-[12.5px]">
              <thead>
                <tr className="border-b border-line text-left text-[11px] tracking-wide text-subtle uppercase">
                  <th className="px-3 py-2 font-medium">Process</th>
                  <th className="px-2 py-2 font-medium">Operating calendar</th>
                  <th className="px-2 py-2 font-medium">Shift</th>
                  <th className="px-2 py-2 font-medium">Min staff</th>
                  <th className="px-2 py-2 font-medium">Seat load %</th>
                  <th className="px-2 py-2 font-medium">Weekday minimums</th>
                </tr>
              </thead>
              <tbody>
                {ctx.processes.map((p) => {
                  const s = procs[p.id];
                  return (
                    <tr key={p.id} className={cx('border-b border-line/60 last:border-0', !s.enabled && 'opacity-50')}>
                      <td className="px-3 py-2"><Checkbox checked={s.enabled} onChange={(v) => setP(p.id, 'enabled', v)} label={`${p.code} · ${p.name}`} /></td>
                      <td className="px-2 py-2"><Select className="w-52" value={s.calendarId} onChange={(v) => setP(p.id, 'calendarId', v)} disabled={!s.enabled} options={ctx.calendars.map((c) => ({ value: c.id, label: c.name }))} /></td>
                      <td className="px-2 py-2"><Select className="w-36" value={s.shiftId} onChange={(v) => setP(p.id, 'shiftId', v)} disabled={!s.enabled} options={ctx.shifts.map((sh) => ({ value: sh.id, label: `${sh.name} ${sh.start}–${sh.end}` }))} /></td>
                      <td className="px-2 py-2"><Input type="number" min={1} max={10} className="w-16" value={s.minStaff} onChange={(e) => setP(p.id, 'minStaff', e.target.value)} disabled={!s.enabled} /></td>
                      <td className="px-2 py-2"><Input type="number" min={5} max={100} className="w-16" value={s.load} onChange={(e) => setP(p.id, 'load', e.target.value)} disabled={!s.enabled} /></td>
                      <td className="px-2 py-2">
                        <div className="flex gap-1">
                          {WEEKDAYS.map((w, i) => (
                            <input
                              key={w}
                              title={`${w} minimum (blank = default)`}
                              placeholder={w[0]}
                              disabled={!s.enabled}
                              value={s.dayMins[i] ?? ''}
                              onChange={(e) => setP(p.id, 'dayMins', { ...s.dayMins, [i]: e.target.value.replace(/\D/g, '').slice(0, 1) })}
                              className="field h-7 w-7 px-0 text-center text-[11.5px]"
                            />
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {disabling.length > 0 && (
            <div className="mt-2 flex items-start gap-2 rounded-sm border border-warn/30 bg-warn-soft px-3 py-2 text-[12.5px] text-ink-2">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn" />
              Turning off {disabling.map((b) => ctx.procById.get(b.processId).code).join(', ')} stops coverage requirements for it. Existing assignments are kept and come back if you re-enable it.
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
