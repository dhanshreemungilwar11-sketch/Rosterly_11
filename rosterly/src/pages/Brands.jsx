import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, LayoutGrid, Table2, MoreHorizontal, Eye, Pencil, Power, Building2, Download } from 'lucide-react';
import { useStore } from '../store/AppStore.jsx';
import { PageHeader } from '../components/layout/Header.jsx';
import { Avatar, Badge, Button, Card, DataTable, EmptyState, Menu, SearchInput, Segmented, Select, useConfirm, useToast, Progress } from '../components/ui/index.js';
import { BrandModal } from '../components/forms/BrandModal.jsx';
import { brandStaffing } from '../services/staffing.js';
import { cx, healthTone, pct, downloadCSV, TONES } from '../lib/util.js';

export default function Brands() {
  const { ctx, analysis, upsert } = useStore();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [layout, setLayout] = useState('grid');
  const [q, setQ] = useState('');
  const [pod, setPod] = useState('');
  const [staffing, setStaffing] = useState('');
  const [health, setHealth] = useState('');
  const [editing, setEditing] = useState(null);

  const rows = useMemo(
    () =>
      ctx.brands
        .map((b) => {
          const s = brandStaffing(ctx, b.id);
          const cov = analysis.coverage.byBrand.get(b.id) || { rate: 1, gapDays: 0 };
          return { ...b, staffing: s, cov };
        })
        .filter((b) => !q || `${b.name} ${b.code} ${b.industry}`.toLowerCase().includes(q.toLowerCase()))
        .filter((b) => !pod || b.podId === pod)
        .filter((b) => !staffing || (staffing === 'single' ? b.staffing.single : !b.staffing.single))
        .filter((b) => !health || (health === 'gaps' ? b.cov.gapDays > 0 : b.cov.gapDays === 0)),
    [ctx, analysis, q, pod, staffing, health],
  );

  const toggle = async (b) => {
    const deactivating = b.status === 'active';
    const ok = await confirm({
      title: deactivating ? `Deactivate ${b.name}?` : `Reactivate ${b.name}?`,
      message: deactivating ? 'Its processes stop requiring coverage and are removed from rosters. Assignments are kept so you can reactivate later.' : 'Its processes will require coverage again.',
      confirmLabel: deactivating ? 'Deactivate' : 'Reactivate',
      danger: deactivating,
    });
    if (!ok) return;
    upsert('brands', { id: b.id, status: deactivating ? 'inactive' : 'active' }, `${deactivating ? 'Deactivated' : 'Reactivated'} brand ${b.name}`, `/brands/${b.id}`);
    toast({ title: `${b.name} ${deactivating ? 'deactivated' : 'reactivated'}` });
  };

  const menu = (b) => (
    <Menu
      trigger={<Button variant="ghost" size="icon-sm" icon={MoreHorizontal} aria-label="Brand actions" />}
      items={[
        { label: 'View details', icon: Eye, onClick: () => navigate(`/brands/${b.id}`) },
        { label: 'Edit brand & rules', icon: Pencil, onClick: () => setEditing(ctx.brandById.get(b.id)) },
        { divider: true },
        { label: b.status === 'active' ? 'Deactivate' : 'Reactivate', icon: Power, danger: b.status === 'active', onClick: () => toggle(b) },
      ]}
    />
  );

  const exportCSV = () =>
    downloadCSV('rosterly-brands.csv', rows, [
      { key: 'code', label: 'Code' }, { key: 'name', label: 'Brand' }, { key: (r) => ctx.podById.get(r.podId)?.name, label: 'Pod' }, { key: 'industry', label: 'Industry' },
      { key: (r) => r.staffing.people.length, label: 'Employees' }, { key: (r) => r.staffing.label, label: 'Staffing' },
      { key: (r) => r.staffing.bps.map((bp) => `${ctx.procById.get(bp.processId).code} (${ctx.calById.get(bp.calendarId)?.short}, min ${bp.minStaff})`).join('; '), label: 'Processes' },
      { key: (r) => (r.cov.rate * 100).toFixed(1), label: 'Coverage %' }, { key: (r) => r.cov.gapDays, label: 'Gap days' }, { key: 'status', label: 'Status' },
    ]);

  return (
    <div>
      <PageHeader
        title="Brands & Clients"
        description={`${ctx.brands.filter((b) => b.status === 'active').length} active brands. Each process has its own operating calendar, shift and minimum staffing.`}
        actions={
          <>
            <Button icon={Download} onClick={exportCSV}>Export</Button>
            <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Add brand</Button>
          </>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput className="w-full sm:w-60" value={q} onChange={setQ} placeholder="Search brands" />
        <Select className="w-40" value={pod} onChange={setPod} placeholder="All pods" options={ctx.pods.map((p) => ({ value: p.id, label: p.name }))} />
        <Select className="w-44" value={staffing} onChange={setStaffing} placeholder="Any staffing" options={[{ value: 'single', label: 'Single-resource' }, { value: 'team', label: 'Team (2–3)' }]} />
        <Select className="w-40" value={health} onChange={setHealth} placeholder="Any coverage" options={[{ value: 'gaps', label: 'Has gaps' }, { value: 'ok', label: 'Fully covered' }]} />
        <span className="text-[12px] text-muted">{rows.length} brands</span>
        <Segmented className="ml-auto" value={layout} onChange={setLayout} options={[{ value: 'grid', label: 'Cards', icon: LayoutGrid }, { value: 'table', label: 'Table', icon: Table2 }]} />
      </div>

      {!rows.length ? (
        <Card><EmptyState icon={Building2} title="No brands match" action={<Button onClick={() => { setQ(''); setPod(''); setStaffing(''); setHealth(''); }}>Clear filters</Button>}>Try another search or filter.</EmptyState></Card>
      ) : layout === 'grid' ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {rows.map((b) => {
            const tone = healthTone(b.cov.rate);
            const p = ctx.podById.get(b.podId);
            return (
              <Card key={b.id} className={cx('group flex cursor-pointer flex-col transition-colors hover:border-line-strong', b.status !== 'active' && 'opacity-60')} onClick={() => navigate(`/brands/${b.id}`)}>
                <div className="flex items-start justify-between gap-2 p-4 pb-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-sm border border-line-strong bg-surface-2 font-mono text-[11px] font-semibold text-ink-2">{b.code}</div>
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-semibold text-ink">{b.name}</div>
                      <div className="flex items-center gap-1.5 truncate text-[12px] text-muted"><span className="size-2 rounded-[2px]" style={{ background: p.color }} />{p.name.replace(' Operations', '')} · {b.industry}</div>
                    </div>
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>{menu(b)}</div>
                </div>
                <div className="space-y-1.5 px-4 pb-3">
                  {b.staffing.bps.map((bp) => (
                    <div key={bp.id} className="flex items-center gap-2 text-[12px]">
                      <span className="w-9 shrink-0 font-medium" style={{ color: ctx.procById.get(bp.processId).color }}>{ctx.procById.get(bp.processId).code}</span>
                      <span className="flex-1 truncate text-ink-2">{ctx.calById.get(bp.calendarId)?.short}</span>
                      <span className="text-subtle">min {bp.minStaff}{Object.keys(bp.dayMins || {}).length ? '*' : ''}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-auto border-t border-line px-4 py-3">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="flex items-center -space-x-1.5">
                      {b.staffing.people.slice(0, 4).map((e) => <Avatar key={e.id} name={e.name} size={22} ring />)}
                      <span className="pl-3 text-[12px] text-muted">{b.staffing.single ? b.staffing.people[0].name : `${b.staffing.people.length} people`}</span>
                    </div>
                    <Badge tone={b.staffing.single ? 'neutral' : 'accent'}>{b.staffing.single ? 'Single-resource' : 'Team'}</Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <Progress value={b.cov.rate} tone={tone} className="flex-1" height={5} />
                    <span className={cx('num text-[12px] font-medium', TONES[tone].text)}>{pct(b.cov.rate, 1)}</span>
                  </div>
                  <div className="mt-1 text-[11.5px] text-muted">{b.cov.gapDays ? `${b.cov.gapDays} process-day gap${b.cov.gapDays > 1 ? 's' : ''} this month` : 'Fully covered this month'}</div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <DataTable
            rows={rows}
            onRowClick={(b) => navigate(`/brands/${b.id}`)}
            columns={[
              { key: 'name', header: 'Brand', sort: (b) => b.name, render: (b) => <div><div className="font-medium text-ink">{b.name}</div><div className="text-[11.5px] text-muted">{b.industry}</div></div> },
              { key: 'code', header: 'Code', sort: (b) => b.code, render: (b) => <span className="font-mono text-[12px]">{b.code}</span> },
              { key: 'pod', header: 'Pod', sort: (b) => ctx.podById.get(b.podId).name, render: (b) => ctx.podById.get(b.podId).name },
              { key: 'emps', header: 'Employees', align: 'right', sort: (b) => b.staffing.people.length, render: (b) => <span className="num">{b.staffing.people.length}</span> },
              { key: 'procs', header: 'Active processes', render: (b) => <div className="flex flex-wrap gap-1">{b.staffing.bps.map((bp) => <Badge key={bp.id}>{ctx.procById.get(bp.processId).code}</Badge>)}</div> },
              { key: 'sched', header: 'Operating schedule', render: (b) => <span className="text-[12px] text-ink-2">{[...new Set(b.staffing.bps.map((bp) => ctx.calById.get(bp.calendarId)?.short))].join(' · ')}</span> },
              { key: 'req', header: 'Coverage req.', render: (b) => <span className="text-[12px] text-muted">{b.staffing.bps.reduce((s, bp) => s + bp.minStaff, 0)} seats/day</span> },
              { key: 'cov', header: 'Coverage', align: 'right', sort: (b) => b.cov.rate, render: (b) => <span className={cx('num font-medium', TONES[healthTone(b.cov.rate)].text)}>{pct(b.cov.rate, 1)}</span> },
              { key: 'status', header: 'Status', render: (b) => <Badge tone={b.status === 'active' ? 'ok' : 'off'} dot>{b.status === 'active' ? 'Active' : 'Inactive'}</Badge> },
              { key: 'a', header: '', render: (b) => <div onClick={(e) => e.stopPropagation()}>{menu(b)}</div> },
            ]}
          />
        </Card>
      )}
      {editing && <BrandModal brand={editing === 'new' ? null : editing} onClose={(id) => { setEditing(null); if (id && editing === 'new') navigate(`/brands/${id}`); }} />}
    </div>
  );
}
