import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserPlus, MoreHorizontal, Eye, Pencil, UserX, UserCheck, Download, Users } from 'lucide-react';
import { useStore } from '../store/AppStore.jsx';
import { PageHeader } from '../components/layout/Header.jsx';
import { Avatar, Badge, Button, Card, DataTable, Menu, SearchInput, Select, EmptyState, Tooltip } from '../components/ui/index.js';
import { EmployeeModal } from '../components/forms/EmployeeModal.jsx';
import { useEmployeeActions } from '../hooks/useEmployeeActions.jsx';
import { employeeBrandIds, employeeProcessIds } from '../services/context.js';
import { standingAllocation } from '../services/resourceAllocator.js';
import { WEEKDAYS } from '../lib/dates.js';
import { cx, downloadCSV } from '../lib/util.js';

export default function Team() {
  const { ctx, analysis } = useStore();
  const navigate = useNavigate();
  const { toggleActive } = useEmployeeActions();
  const [q, setQ] = useState('');
  const [pod, setPod] = useState('');
  const [brand, setBrand] = useState('');
  const [proc, setProc] = useState('');
  const [status, setStatus] = useState('active');
  const [editing, setEditing] = useState(null); // null | 'new' | employee

  const rows = useMemo(() => {
    return ctx.employees
      .filter((e) => (status ? e.status === status : true))
      .filter((e) => !pod || e.podId === pod)
      .filter((e) => !brand || employeeBrandIds(ctx, e.id).includes(brand))
      .filter((e) => !proc || employeeProcessIds(ctx, e.id).includes(proc))
      .filter((e) => !q || `${e.name} ${e.email} ${e.code}`.toLowerCase().includes(q.toLowerCase()))
      .map((e) => ({
        ...e,
        brands: employeeBrandIds(ctx, e.id),
        procs: employeeProcessIds(ctx, e.id),
        alloc: standingAllocation(ctx, e.id),
        lead: ctx.empById.get(ctx.podById.get(e.podId)?.leadId),
        issues: analysis.conflicts.filter((c) => c.employeeIds?.includes(e.id) && c.kind === 'constraint' && !c.acknowledged).length,
        onLeaveDays: analysis.empStats.get(e.id)?.leave || 0,
      }));
  }, [ctx, analysis, q, pod, brand, proc, status]);

  const columns = [
    {
      key: 'name', header: 'Employee', sort: (r) => r.name,
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <Avatar name={r.name} size={28} />
          <div className="min-w-0">
            <div className="truncate font-medium text-ink">{r.name}</div>
            <div className="truncate text-[11.5px] text-muted">{r.email}</div>
          </div>
        </div>
      ),
    },
    { key: 'code', header: 'ID', sort: (r) => r.code, render: (r) => <span className="font-mono text-[12px] text-ink-2">{r.code}</span> },
    {
      key: 'pod', header: 'Pod', sort: (r) => ctx.podById.get(r.podId)?.name,
      render: (r) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-ink-2"><span className="size-2 rounded-[2px]" style={{ background: ctx.podById.get(r.podId)?.color }} />{ctx.podById.get(r.podId)?.name.replace(' Operations', '')}</div>
          <div className="truncate text-[11.5px] text-subtle">{r.role === 'Pod Lead' ? 'Pod lead' : `Lead: ${r.lead?.name || '—'}`}</div>
        </div>
      ),
    },
    {
      key: 'brands', header: 'Brands', sort: (r) => r.brands.length,
      render: (r) => r.brands.length ? (
        <div className="flex max-w-[200px] flex-wrap gap-1">{r.brands.map((b) => <Badge key={b} title={ctx.brandById.get(b).name}>{ctx.brandById.get(b).code}</Badge>)}</div>
      ) : <span className="text-[12px] text-subtle">{r.role === 'Pod Lead' ? 'Supervises pod' : 'Relief pool'}</span>,
    },
    {
      key: 'procs', header: 'Processes',
      render: (r) => (
        <div className="flex max-w-[180px] flex-wrap gap-1">
          {r.procs.map((p) => <span key={p} className="rounded-[3px] px-1.5 text-[11px] font-medium leading-5" style={{ background: ctx.procById.get(p).color + '22', color: ctx.procById.get(p).color }}>{ctx.procById.get(p).code}</span>)}
          {!r.procs.length && <span className="text-[12px] text-subtle">Backup for {r.skills.map((s) => ctx.procById.get(s)?.code).join(', ')}</span>}
        </div>
      ),
    },
    {
      key: 'alloc', header: 'Allocation', align: 'right', sort: (r) => r.alloc,
      render: (r) => <span className={cx('num', r.alloc > 100 ? 'font-medium text-bad' : r.alloc >= 90 ? 'text-ink' : 'text-muted')}>{r.alloc}%</span>,
    },
    { key: 'pref', header: 'Weekly-off pref.', render: (r) => <span className="text-ink-2">{(r.preferredOffDays || []).map((d) => WEEKDAYS[d]).join(', ') || '—'}</span> },
    {
      key: 'avail', header: 'Availability',
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-ink-2">{ctx.calById.get(r.availability)?.days.length === 7 ? 'Any day' : ctx.calById.get(r.availability)?.short}</span>
          {r.onLeaveDays > 0 && <Badge tone="warn">{r.onLeaveDays}d leave</Badge>}
        </div>
      ),
    },
    {
      key: 'status', header: 'Status', sort: (r) => r.status,
      render: (r) => (
        <div className="flex items-center gap-1">
          <Badge tone={r.status === 'active' ? 'ok' : 'off'} dot>{r.status === 'active' ? 'Active' : 'Inactive'}</Badge>
          {r.issues > 0 && <Tooltip content={`${r.issues} open scheduling issue(s) this month`}><Badge tone="bad">{r.issues}</Badge></Tooltip>}
        </div>
      ),
    },
    {
      key: 'actions', header: '', width: 44,
      render: (r) => (
        <div onClick={(e) => e.stopPropagation()}>
          <Menu
            trigger={<Button variant="ghost" size="icon-sm" icon={MoreHorizontal} aria-label="Employee actions" />}
            items={[
              { label: 'View profile', icon: Eye, onClick: () => navigate(`/team/${r.id}`) },
              { label: 'Edit employee', icon: Pencil, onClick: () => setEditing(ctx.empById.get(r.id)) },
              { divider: true },
              r.status === 'active'
                ? { label: 'Deactivate', icon: UserX, danger: true, onClick: () => toggleActive(ctx.empById.get(r.id)) }
                : { label: 'Reactivate', icon: UserCheck, onClick: () => toggleActive(ctx.empById.get(r.id)) },
            ]}
          />
        </div>
      ),
    },
  ];

  const exportCSV = () =>
    downloadCSV('rosterly-team.csv', rows, [
      { key: 'code', label: 'Employee ID' }, { key: 'name', label: 'Name' }, { key: 'email', label: 'Email' }, { key: 'role', label: 'Role' },
      { key: (r) => ctx.podById.get(r.podId)?.name, label: 'Pod' }, { key: (r) => r.lead?.name, label: 'Pod lead' },
      { key: (r) => r.brands.map((b) => ctx.brandById.get(b).name).join('; '), label: 'Brands' },
      { key: (r) => r.procs.map((p) => ctx.procById.get(p).code).join('; '), label: 'Processes' },
      { key: 'alloc', label: 'Allocation %' }, { key: (r) => (r.preferredOffDays || []).map((d) => WEEKDAYS[d]).join('; '), label: 'Preferred off' }, { key: 'status', label: 'Status' },
    ]);

  const filtered = q || pod || brand || proc || status !== 'active';

  return (
    <div>
      <PageHeader
        title="Team Management"
        description={`${ctx.activeEmployees.length} active employees across ${ctx.pods.length} pods. Assignments here drive coverage and backup eligibility.`}
        actions={
          <>
            <Button icon={Download} onClick={exportCSV}>Export</Button>
            <Button variant="primary" icon={UserPlus} onClick={() => setEditing('new')}>Add employee</Button>
          </>
        }
      />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <SearchInput className="w-full sm:w-64" value={q} onChange={setQ} placeholder="Search name, email or ID" />
          <Select className="w-40" value={pod} onChange={setPod} placeholder="All pods" options={ctx.pods.map((p) => ({ value: p.id, label: p.name }))} />
          <Select className="w-44" value={brand} onChange={setBrand} placeholder="All brands" options={ctx.brands.map((b) => ({ value: b.id, label: b.name }))} />
          <Select className="w-44" value={proc} onChange={setProc} placeholder="All processes" options={ctx.processes.map((p) => ({ value: p.id, label: p.name }))} />
          <Select className="w-36" value={status} onChange={setStatus} placeholder="Any status" options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
          <span className="ml-auto text-[12px] text-muted">{rows.length} of {ctx.employees.length}</span>
        </div>
        <DataTable
          columns={columns}
          rows={rows}
          pageSize={15}
          onRowClick={(r) => navigate(`/team/${r.id}`)}
          initialSort={{ key: 'code', dir: 'asc' }}
          empty={
            <EmptyState icon={Users} title={filtered ? 'No employees match' : 'No employees yet'} action={filtered ? <Button onClick={() => { setQ(''); setPod(''); setBrand(''); setProc(''); setStatus('active'); }}>Clear filters</Button> : <Button variant="primary" icon={UserPlus} onClick={() => setEditing('new')}>Add employee</Button>}>
              {filtered ? 'Try a different search or clear the filters.' : 'Add your first employee to start rostering.'}
            </EmptyState>
          }
        />
      </Card>
      {editing && <EmployeeModal employee={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
