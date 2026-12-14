import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Network, AlertTriangle, Trash2, Gauge, Undo2 } from 'lucide-react';
import { useStore, newId } from '../store/AppStore.jsx';
import { PageHeader } from '../components/layout/Header.jsx';
import { Avatar, Badge, Button, Card, CardHeader, Checkbox, Field, Input, Modal, Segmented, Select, SearchInput, useConfirm, useToast } from '../components/ui/index.js';
import { assigneesOf, bpLabel } from '../services/context.js';
import { allocationOf, standingAllocation } from '../services/resourceAllocator.js';
import { cx } from '../lib/util.js';

export default function Allocation() {
  const { ctx, ws, patch, getWs } = useStore();
  const confirm = useConfirm();
  const toast = useToast();
  const [mode, setMode] = useState('bp');
  const [pod, setPod] = useState(ctx.pods[0].id);
  const [empPod, setEmpPod] = useState('');
  const [q, setQ] = useState('');
  const [editCell, setEditCell] = useState(null); // {empId, bpId} | {empId, brandId}

  const brands = ctx.brands.filter((b) => b.status === 'active' && (!pod || b.podId === pod));
  const columns = mode === 'bp' ? brands.flatMap((b) => (ctx.bpsByBrand.get(b.id) || []).filter((bp) => bp.active)) : brands;
  const emps = ctx.activeEmployees.filter((e) => (!empPod || e.podId === empPod) && (!q || e.name.toLowerCase().includes(q.toLowerCase())));
  const sortedEmps = useMemo(() => [...emps].sort((a, b) => Number(b.podId === pod) - Number(a.podId === pod) || a.code.localeCompare(b.code)), [emps, pod]);
  const overloaded = ctx.activeEmployees.map((e) => ({ e, a: standingAllocation(ctx, e.id) })).filter((x) => x.a > 100).sort((a, b) => b.a - a.a);
  const spare = ctx.activeEmployees.map((e) => ({ e, a: standingAllocation(ctx, e.id) })).filter((x) => x.a <= 60).sort((a, b) => a.a - b.a);

  const isAssigned = (empId, bpId) => ctx.assignments.some((a) => a.employeeId === empId && a.bpId === bpId);

  const setAssignments = (empId, addBpIds, removeBpIds, label) => {
    const w = getWs();
    const prev = w.assignments;
    const emp = ctx.empById.get(empId);
    const procIds = addBpIds.map((id) => ctx.bpById.get(id).processId);
    const employees = procIds.some((p) => !emp.skills.includes(p)) ? w.employees.map((e) => (e.id === empId ? { ...e, skills: [...new Set([...e.skills, ...procIds])] } : e)) : w.employees;
    const next = [...prev.filter((a) => !(a.employeeId === empId && removeBpIds.includes(a.bpId))), ...addBpIds.filter((id) => !isAssigned(empId, id)).map((id) => ({ id: newId('asg'), employeeId: empId, bpId: id }))];
    patch({ assignments: next, employees }, label, '/allocation');
    toast({
      title: label,
      description: `${emp.name} is now at ${standingAllocationAfter(ctx, empId, next)}% allocation.`,
      action: { label: 'Undo', onClick: () => patch({ assignments: prev, employees: w.employees }, `Undid: ${label}`, '/allocation') },
    });
  };

  const toggleBp = async (empId, bpId) => {
    const emp = ctx.empById.get(empId);
    const bp = ctx.bpById.get(bpId);
    if (isAssigned(empId, bpId)) {
      setEditCell({ empId, bpId });
      return;
    }
    if (!emp.skills.includes(bp.processId)) {
      const ok = await confirm({ title: `${emp.name} isn't trained on ${ctx.procById.get(bp.processId).code}`, message: 'Assigning will also mark them as trained on this process. Continue?', confirmLabel: 'Assign anyway' });
      if (!ok) return;
    }
    setAssignments(empId, [bpId], [], `${emp.name} assigned to ${bpLabel(ctx, bp)}`);
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Resource Allocation" description="Who is allocated to which brand and process. Click an empty cell to assign, an assigned cell to change the allocation or remove it." />

      <div className="grid gap-3 xl:grid-cols-[1fr_300px]">
        <Card className="min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
            <Segmented value={mode} onChange={setMode} options={[{ value: 'bp', label: 'Brand × process' }, { value: 'brand', label: 'Brands' }]} />
            <Select className="w-56" value={pod} onChange={setPod} placeholder="All pods' brands" options={ctx.pods.map((p) => ({ value: p.id, label: `${p.name} brands` }))} />
            <Select className="w-40" value={empPod} onChange={setEmpPod} placeholder="All employees" options={ctx.pods.map((p) => ({ value: p.id, label: `${p.name.replace(' Operations', '')} staff` }))} />
            <SearchInput className="w-44" value={q} onChange={setQ} placeholder="Find employee" />
            <div className="ml-auto flex items-center gap-3 text-[11.5px] text-muted">
              <span className="flex items-center gap-1.5"><span className="size-3 rounded-[3px] bg-accent" />Assigned</span>
              <span className="flex items-center gap-1.5"><span className="size-3 rounded-[3px] border border-dashed border-accent/50" />Trained backup</span>
            </div>
          </div>
          <div className="overflow-auto" style={{ maxHeight: 'calc(100vh - 260px)' }}>
            <table className="border-separate border-spacing-0 text-[12px]">
              <thead className="sticky top-0 z-20 bg-surface">
                {mode === 'bp' && (
                  <tr>
                    <th className="sticky left-0 z-30 bg-surface" />
                    {brands.map((b) => {
                      const n = (ctx.bpsByBrand.get(b.id) || []).filter((bp) => bp.active).length;
                      return <th key={b.id} colSpan={n} className="border-b border-l border-line px-1 pt-2 pb-1 text-center text-[11px] font-medium whitespace-nowrap text-ink-2"><Link to={`/brands/${b.id}`} className="hover:text-ink">{b.name}</Link></th>;
                    })}
                    <th className="bg-surface" />
                  </tr>
                )}
                <tr>
                  <th className="sticky left-0 z-30 min-w-[210px] border-b border-line bg-surface px-3 py-2 text-left text-[11px] font-medium tracking-wide text-subtle uppercase">Employee</th>
                  {columns.map((c, i) => {
                    if (mode === 'bp') {
                      const n = assigneesOf(ctx, c.id).length;
                      const first = i === 0 || columns[i - 1].brandId !== c.brandId;
                      return (
                        <th key={c.id} className={cx('border-b border-line px-0.5 py-1.5 text-center', first && 'border-l')} title={`${bpLabel(ctx, c)} · ${n} assigned, min ${c.minStaff}`}>
                          <div className="text-[10.5px] font-semibold" style={{ color: ctx.procById.get(c.processId).color }}>{ctx.procById.get(c.processId).code}</div>
                          <div className={cx('num text-[10px]', n === 0 ? 'text-bad' : n <= c.minStaff ? 'text-warn' : 'text-ok')}>{n}/{c.minStaff}</div>
                        </th>
                      );
                    }
                    return <th key={c.id} className="border-b border-l border-line px-1 py-2 text-center text-[11px] font-medium whitespace-nowrap text-ink-2" title={c.name}>{c.code}</th>;
                  })}
                  <th className="sticky right-0 z-30 min-w-[130px] border-b border-l border-line bg-surface px-3 py-2 text-left text-[11px] font-medium tracking-wide text-subtle uppercase">Allocation</th>
                </tr>
              </thead>
              <tbody>
                {sortedEmps.map((e) => {
                  const alloc = standingAllocation(ctx, e.id);
                  return (
                    <tr key={e.id} className="group">
                      <td className="sticky left-0 z-10 border-b border-line/60 bg-surface px-3 py-1.5 group-hover:bg-surface-2">
                        <div className="flex items-center gap-2">
                          <Avatar name={e.name} size={22} />
                          <div className="min-w-0">
                            <Link to={`/team/${e.id}`} className="block truncate text-[12.5px] font-medium text-ink hover:text-accent-strong">{e.name}</Link>
                            <div className="truncate text-[10.5px] text-subtle">{ctx.podById.get(e.podId).name.replace(' Operations', '')} · {e.role}</div>
                          </div>
                        </div>
                      </td>
                      {columns.map((c, i) => {
                        if (mode === 'bp') {
                          const assigned = isAssigned(e.id, c.id);
                          const trained = e.skills.includes(c.processId);
                          const a = assigned && ctx.assignments.find((x) => x.employeeId === e.id && x.bpId === c.id);
                          const first = i === 0 || columns[i - 1].brandId !== c.brandId;
                          return (
                            <td key={c.id} className={cx('border-b border-line/60 p-[3px] group-hover:bg-surface-2/50', first && 'border-l border-l-line')}>
                              <button
                                onClick={() => toggleBp(e.id, c.id)}
                                title={assigned ? `${e.name} · ${bpLabel(ctx, c)} · ${allocationOf(ctx, a)}%` : trained ? `Assign ${e.name} to ${bpLabel(ctx, c)} (trained)` : `Assign ${e.name} (not yet trained)`}
                                className={cx('num flex h-7 w-9 items-center justify-center rounded-[4px] text-[10px] font-medium transition-colors', assigned ? 'bg-accent text-white hover:bg-accent-strong' : trained ? 'border border-dashed border-accent/40 text-transparent hover:bg-accent-soft hover:text-accent-strong' : 'text-transparent hover:bg-surface-3 hover:text-muted')}
                              >
                                {assigned ? allocationOf(ctx, a) : '+'}
                              </button>
                            </td>
                          );
                        }
                        const bpsHere = (ctx.bpsByBrand.get(c.id) || []).filter((bp) => bp.active && isAssigned(e.id, bp.id));
                        return (
                          <td key={c.id} className="border-b border-l border-line/60 p-[3px] group-hover:bg-surface-2/50">
                            <button onClick={() => setEditCell({ empId: e.id, brandId: c.id })} className={cx('flex h-7 min-w-12 items-center justify-center gap-0.5 rounded-[4px] px-1 text-[10px] font-semibold', bpsHere.length ? 'bg-accent-soft text-accent-strong hover:bg-accent/25' : 'text-transparent hover:bg-surface-3 hover:text-muted')}>
                              {bpsHere.length ? bpsHere.map((bp) => ctx.procById.get(bp.processId).code).join(' ') : '+'}
                            </button>
                          </td>
                        );
                      })}
                      <td className="sticky right-0 z-10 border-b border-l border-line/60 bg-surface px-3 py-1.5 group-hover:bg-surface-2">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3"><div className={cx('h-full rounded-full', alloc > 100 ? 'bg-bad' : alloc >= 90 ? 'bg-warn' : 'bg-accent')} style={{ width: `${Math.min(100, alloc)}%` }} /></div>
                          <span className={cx('num w-9 text-right text-[11.5px] font-medium', alloc > 100 ? 'text-bad' : 'text-ink-2')}>{alloc}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-3">
          <Card>
            <CardHeader title="Over capacity" subtitle="Standing allocation above 100%" icon={AlertTriangle} />
            <ul className="divide-y divide-line">
              {overloaded.map(({ e, a }) => (
                <li key={e.id} className="flex items-center gap-2 px-4 py-2.5 text-[12.5px]">
                  <Avatar name={e.name} size={22} />
                  <Link to={`/team/${e.id}`} className="flex-1 truncate text-ink hover:text-accent-strong">{e.name}</Link>
                  <Badge tone="bad">{a}%</Badge>
                </li>
              ))}
              {!overloaded.length && <li className="px-4 py-4 text-[12.5px] text-muted">Nobody is allocated beyond capacity.</li>}
            </ul>
            {overloaded.length > 0 && <p className="border-t border-line px-4 py-2.5 text-[11.5px] text-muted">Over-allocated people can't absorb backup cover and burn out first. Move an assignment to someone with spare capacity.</p>}
          </Card>
          <Card>
            <CardHeader title="Spare capacity" subtitle="60% or less — natural backups" icon={Gauge} />
            <ul className="max-h-[320px] divide-y divide-line overflow-y-auto">
              {spare.map(({ e, a }) => (
                <li key={e.id} className="flex items-center gap-2 px-4 py-2 text-[12.5px]">
                  <Avatar name={e.name} size={22} />
                  <div className="min-w-0 flex-1">
                    <Link to={`/team/${e.id}`} className="block truncate text-ink hover:text-accent-strong">{e.name}</Link>
                    <div className="truncate text-[11px] text-subtle">{ctx.podById.get(e.podId).name.replace(' Operations', '')} · trained {e.skills.map((s) => ctx.procById.get(s)?.code).join(', ')}</div>
                  </div>
                  <span className="num text-muted">{a}%</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      {editCell?.bpId && <AssignmentModal empId={editCell.empId} bpId={editCell.bpId} onClose={() => setEditCell(null)} onRemove={() => { const emp = ctx.empById.get(editCell.empId); setAssignments(editCell.empId, [], [editCell.bpId], `${emp.name} removed from ${bpLabel(ctx, ctx.bpById.get(editCell.bpId))}`); setEditCell(null); }} />}
      {editCell?.brandId && <BrandAssignModal empId={editCell.empId} brandId={editCell.brandId} onClose={() => setEditCell(null)} onSave={(add, remove) => { const emp = ctx.empById.get(editCell.empId); setAssignments(editCell.empId, add, remove, `${emp.name}'s ${ctx.brandById.get(editCell.brandId).name} assignments updated`); setEditCell(null); }} />}
    </div>
  );
}

function standingAllocationAfter(ctx, empId, assignments) {
  const emp = ctx.empById.get(empId);
  return Math.round((emp.baseLoad || 0) + assignments.filter((a) => a.employeeId === empId).reduce((s, a) => s + (typeof a.allocation === 'number' ? a.allocation : ctx.bpById.get(a.bpId)?.load || 0), 0));
}

function AssignmentModal({ empId, bpId, onClose, onRemove }) {
  const { ctx, upsert } = useStore();
  const toast = useToast();
  const a = ctx.assignments.find((x) => x.employeeId === empId && x.bpId === bpId);
  const bp = ctx.bpById.get(bpId);
  const emp = ctx.empById.get(empId);
  const [alloc, setAlloc] = useState(allocationOf(ctx, a));
  const others = assigneesOf(ctx, bpId).filter((e) => e.id !== empId);
  const lastOne = others.length === 0;
  const total = standingAllocation(ctx, empId) - allocationOf(ctx, a) + Number(alloc || 0);
  return (
    <Modal
      open
      onClose={onClose}
      title={`${emp.name} · ${bpLabel(ctx, bp)}`}
      icon={Network}
      size="sm"
      footer={
        <>
          <Button variant="danger-ghost" icon={Trash2} onClick={onRemove} className="mr-auto">Remove</Button>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => { upsert('assignments', { ...a, allocation: Number(alloc) }, `${emp.name}: ${bpLabel(ctx, bp)} allocation set to ${alloc}%`, '/allocation'); toast({ title: 'Allocation updated' }); onClose(); }}>Save</Button>
        </>
      }
    >
      <div className="space-y-4 text-[12.5px]">
        <Field label="Allocation %" hint={`Seat load for this process is ${bp.load}%. Total for ${emp.name.split(' ')[0]} would be ${total}%.`}>
          <Input type="number" min={5} max={100} value={alloc} onChange={(e) => setAlloc(e.target.value)} invalid={total > 100} />
        </Field>
        {total > 100 && <p className="flex items-center gap-1.5 text-warn"><AlertTriangle className="size-3.5" />Above 100% — this person will be flagged as over-allocated.</p>}
        {lastOne ? (
          <p className="rounded-sm border border-bad/30 bg-bad-soft px-3 py-2 text-ink-2">{emp.name} is the only person on this process. Removing them leaves every operating day uncovered.</p>
        ) : (
          <p className="text-muted">Also on this process: {others.map((o) => o.name).join(', ')}.</p>
        )}
      </div>
    </Modal>
  );
}

function BrandAssignModal({ empId, brandId, onClose, onSave }) {
  const { ctx } = useStore();
  const emp = ctx.empById.get(empId);
  const brand = ctx.brandById.get(brandId);
  const bps = (ctx.bpsByBrand.get(brandId) || []).filter((bp) => bp.active);
  const initial = bps.filter((bp) => ctx.assignments.some((a) => a.employeeId === empId && a.bpId === bp.id)).map((bp) => bp.id);
  const [sel, setSel] = useState(initial);
  const add = sel.filter((id) => !initial.includes(id));
  const remove = initial.filter((id) => !sel.includes(id));
  return (
    <Modal open onClose={onClose} title={`${emp.name} · ${brand.name}`} description="Choose the processes this employee handles for the brand" icon={Network} size="sm" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!add.length && !remove.length} onClick={() => onSave(add, remove)}>Save</Button></>}>
      <div className="space-y-2.5">
        {bps.map((bp) => {
          const others = assigneesOf(ctx, bp.id).filter((e) => e.id !== empId);
          return (
            <Checkbox
              key={bp.id}
              checked={sel.includes(bp.id)}
              onChange={(v) => setSel((s) => (v ? [...s, bp.id] : s.filter((x) => x !== bp.id)))}
              label={`${ctx.procById.get(bp.processId).name} (${bp.load}%)`}
              description={`${others.length ? `Also: ${others.map((o) => o.name.split(' ')[0]).join(', ')}` : 'Nobody else assigned'}${!emp.skills.includes(bp.processId) ? ' · not yet trained' : ''}`}
            />
          );
        })}
        {remove.some((id) => assigneesOf(ctx, id).length === 1) && <p className="flex items-center gap-1.5 pt-1 text-[12px] text-warn"><Undo2 className="size-3.5" />Unticking a process nobody else handles leaves it uncovered.</p>}
      </div>
    </Modal>
  );
}
