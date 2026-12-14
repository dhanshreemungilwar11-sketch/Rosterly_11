import { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, CalendarHeart, Info } from 'lucide-react';
import { useStore, newId } from '../store/AppStore.jsx';
import { PageHeader } from '../components/layout/Header.jsx';
import { Badge, Button, Card, DataTable, EmptyState, Field, Input, Modal, MultiSelect, Select, Textarea, useConfirm, useToast } from '../components/ui/index.js';
import { buildContext } from '../services/context.js';
import { operatingStatus } from '../services/calendarRules.js';
import { dayStatus, STATUS } from '../services/availability.js';
import { fmtDay, monthOf, toISO } from '../lib/dates.js';
import { cx } from '../lib/util.js';

const TYPES = ['National', 'Regional', 'Company', 'Optional'];
const TYPE_TONE = { National: 'holiday', Regional: 'accent', Company: 'pending', Optional: 'neutral' };

/** Which processes keep running vs close on a holiday, and who works it. */
function holidayImpact(ctx, ws, h) {
  const applicable = ctx.bps.filter((bp) => bp.active && (!h.brandIds?.length || h.brandIds.includes(bp.brandId)) && (!h.processIds?.length || h.processIds.includes(bp.processId)));
  const running = [];
  const closed = [];
  for (const bp of applicable) {
    const op = operatingStatus(ctx, bp, h.date);
    if (op.operates) running.push(bp);
    else if (op.reason === 'holiday') closed.push(bp);
  }
  const roster = ws.rosters[monthOf(h.date)];
  const working = roster && roster.status !== 'not_generated' ? ctx.activeEmployees.filter((e) => dayStatus(ctx, roster, e.id, h.date) === STATUS.WORK && (ctx.assignmentsByEmp.get(e.id) || []).length) : null;
  return { applicable, running, closed, working };
}

function HolidayModal({ holiday, onClose }) {
  const { ctx, ws, upsert } = useStore();
  const toast = useToast();
  const isNew = !holiday;
  const [f, setF] = useState({ name: holiday?.name || '', date: holiday?.date || '', type: holiday?.type || 'National', brandIds: holiday?.brandIds || [], processIds: holiday?.processIds || [], description: holiday?.description || '' });
  const [err, setErr] = useState({});
  const preview = useMemo(() => {
    if (!f.date) return null;
    const draft = { id: holiday?.id || 'draft', ...f };
    const nextWs = { ...ws, holidays: [...ws.holidays.filter((h) => h.id !== holiday?.id), draft] };
    return holidayImpact(buildContext(nextWs), nextWs, draft);
  }, [f, ws, holiday]);

  const save = () => {
    const e = {};
    if (f.name.trim().length < 3) e.name = 'Required';
    if (!f.date) e.date = 'Pick a date';
    else if (ws.holidays.some((h) => h.date === f.date && h.id !== holiday?.id && h.name.toLowerCase() === f.name.trim().toLowerCase())) e.date = 'This holiday already exists';
    setErr(e);
    if (Object.keys(e).length) return;
    const id = holiday?.id || newId('hol');
    upsert('holidays', { id, ...f, name: f.name.trim() }, `${isNew ? 'Added' : 'Updated'} holiday ${f.name.trim()} (${fmtDay(f.date)})`, '/holidays');
    toast({ title: isNew ? 'Holiday added' : 'Holiday updated', description: preview ? `${preview.closed.length} processes close, ${preview.running.length} keep running.` : undefined });
    onClose();
  };

  return (
    <Modal open onClose={onClose} title={isNew ? 'Add public holiday' : `Edit ${holiday.name}`} icon={CalendarHeart} size="lg" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>{isNew ? 'Add holiday' : 'Save'}</Button></>}>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Holiday name" required error={err.name} className="md:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} invalid={!!err.name} autoFocus placeholder="e.g. Holi" /></Field>
        <Field label="Date" required error={err.date}><Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} invalid={!!err.date} /></Field>
        <Field label="Type"><Select value={f.type} onChange={(v) => setF({ ...f, type: v })} options={TYPES.map((t) => ({ value: t, label: t }))} /></Field>
        <Field label="Applicable brands" hint="Empty = every brand" className="md:col-span-2"><MultiSelect value={f.brandIds} onChange={(v) => setF({ ...f, brandIds: v })} placeholder="All brands" options={ctx.brands.map((b) => ({ value: b.id, label: b.name, hint: ctx.podById.get(b.podId).name.replace(' Operations', '') }))} /></Field>
        <Field label="Applicable processes" hint="Empty = every process" className="md:col-span-3"><MultiSelect value={f.processIds} onChange={(v) => setF({ ...f, processIds: v })} placeholder="All processes" options={ctx.processes.map((p) => ({ value: p.id, label: p.name }))} /></Field>
        <Field label="Description" className="md:col-span-3"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
      {preview && (
        <div className="mt-4 rounded-sm border border-line bg-surface-2/50 p-3 text-[12.5px]">
          <div className="mb-1.5 flex items-center gap-1.5 font-medium text-ink"><Info className="size-3.5 text-muted" />A holiday doesn't mean everyone is off</div>
          <p className="text-muted">Each process's calendar decides. On {fmtDay(f.date)}: <span className="text-holiday">{preview.closed.length} close</span>, <span className="text-ok">{preview.running.length} keep running</span> (365-day calendars or a non-holiday weekday rule){preview.working ? `, and ${preview.working.length} employees are rostered to work and earn a comp-off` : ''}.</p>
          {preview.running.length > 0 && <p className="mt-1.5 text-ink-2">Running: {preview.running.map((bp) => `${ctx.brandById.get(bp.brandId).code} ${ctx.procById.get(bp.processId).code}`).join(', ')}</p>}
        </div>
      )}
    </Modal>
  );
}

export default function Holidays() {
  const { ctx, ws, remove } = useStore();
  const confirm = useConfirm();
  const toast = useToast();
  const [editing, setEditing] = useState(null);
  const today = toISO(new Date());
  const rows = useMemo(() => [...ws.holidays].sort((a, b) => a.date.localeCompare(b.date)).map((h) => ({ ...h, impact: holidayImpact(ctx, ws, h) })), [ws, ctx]);

  const del = async (h) => {
    const ok = await confirm({ title: `Remove ${h.name}?`, message: 'Processes that closed for it will require coverage on that day again.', confirmLabel: 'Remove', danger: true });
    if (!ok) return;
    remove('holidays', h.id, `Removed holiday ${h.name} (${fmtDay(h.date)})`);
    toast({ title: 'Holiday removed', description: 'Coverage requirements recalculated.' });
  };

  return (
    <div>
      <PageHeader title="Holidays" description="Public holidays and which brands and processes they apply to. 365-day processes keep running; their staff earn comp-offs." actions={<Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Add holiday</Button>} />
      <Card>
        <DataTable
          rows={rows}
          empty={<EmptyState icon={CalendarHeart} title="No holidays configured" action={<Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Add holiday</Button>} />}
          rowClassName={(h) => (h.date < today ? 'opacity-60' : '')}
          columns={[
            { key: 'name', header: 'Holiday', sort: (h) => h.name, render: (h) => <div><div className="font-medium text-ink">{h.name}</div>{h.date >= today && h.date === rows.find((r) => r.date >= today)?.date && <Badge tone="accent" className="mt-0.5">Next up</Badge>}</div> },
            { key: 'date', header: 'Date', sort: (h) => h.date, render: (h) => <span className="text-ink-2">{fmtDay(h.date)} {h.date.slice(0, 4)}</span> },
            { key: 'type', header: 'Type', sort: (h) => h.type, render: (h) => <Badge tone={TYPE_TONE[h.type]}>{h.type}</Badge> },
            { key: 'brands', header: 'Applicable brands', render: (h) => h.brandIds?.length ? <div className="flex max-w-[220px] flex-wrap gap-1">{h.brandIds.map((b) => <Badge key={b}>{ctx.brandById.get(b)?.code}</Badge>)}</div> : <span className="text-ink-2">All brands</span> },
            { key: 'procs', header: 'Processes', render: (h) => <span className="text-ink-2">{h.processIds?.length ? h.processIds.map((p) => ctx.procById.get(p)?.code).join(', ') : 'All'}</span> },
            { key: 'impact', header: 'Operations', render: (h) => <span className="text-[12px]"><span className="text-holiday">{h.impact.closed.length} close</span> · <span className="text-ok">{h.impact.running.length} run</span>{h.impact.working && <span className="text-muted"> · {h.impact.working.length} working</span>}</span> },
            { key: 'desc', header: 'Description', render: (h) => <span className="line-clamp-2 max-w-[280px] text-[12px] text-muted">{h.description}</span> },
            { key: 'a', header: '', render: (h) => <div className="flex justify-end gap-1"><Button size="icon-sm" variant="ghost" icon={Pencil} aria-label="Edit holiday" onClick={() => setEditing(h)} /><Button size="icon-sm" variant="ghost" icon={Trash2} aria-label="Remove holiday" onClick={() => del(h)} /></div> },
          ]}
        />
      </Card>
      {editing && <HolidayModal holiday={editing === 'new' ? null : ws.holidays.find((h) => h.id === editing.id)} onClose={() => setEditing(null)} />}
    </div>
  );
}
