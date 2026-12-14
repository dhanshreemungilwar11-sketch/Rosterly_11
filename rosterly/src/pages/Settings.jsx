import { useState } from 'react';
import { Building, CalendarCog, ShieldCheck, Bell, UserRound, Database, Plus, RotateCcw, Download, Trash2 } from 'lucide-react';
import { useStore, newId } from '../store/AppStore.jsx';
import { PageHeader } from '../components/layout/Header.jsx';
import { API_CONFIG } from '../api/config.js';
import { Badge, Button, Card, CardHeader, Field, Input, Modal, Select, Segmented, Toggle, WeekdayPicker, useConfirm, useToast } from '../components/ui/index.js';
import { WEEKDAYS } from '../lib/dates.js';
import { cx } from '../lib/util.js';

const SECTIONS = [
  { id: 'company', label: 'Company', icon: Building },
  { id: 'scheduling', label: 'Scheduling defaults', icon: CalendarCog },
  { id: 'validation', label: 'Coverage validation', icon: ShieldCheck },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'user', label: 'User preferences', icon: UserRound },
  { id: 'data', label: 'Data & integration', icon: Database },
];

function SaveBar({ dirty, onSave, onReset }) {
  return (
    <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-3">
      {dirty && <span className="mr-auto text-[12px] text-warn">Unsaved changes</span>}
      <Button variant="ghost" onClick={onReset} disabled={!dirty}>Discard</Button>
      <Button variant="primary" onClick={onSave} disabled={!dirty}>Save changes</Button>
    </div>
  );
}

function useSection(section) {
  const { ws, updateSettings } = useStore();
  const toast = useToast();
  const [draft, setDraft] = useState(ws.settings[section]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(ws.settings[section]);
  return {
    draft,
    set: (k, v) => setDraft((d) => ({ ...d, [k]: v })),
    dirty,
    save: (msg) => {
      updateSettings(section, draft);
      toast({ title: 'Settings saved', description: msg });
    },
    reset: () => setDraft(ws.settings[section]),
  };
}

function CompanySection() {
  const s = useSection('company');
  return (
    <Card>
      <CardHeader title="Company information" subtitle="Shown in exports and notifications" icon={Building} />
      <div className="grid gap-4 p-4 md:grid-cols-2">
        <Field label="Display name"><Input value={s.draft.name} onChange={(e) => s.set('name', e.target.value)} /></Field>
        <Field label="Legal name"><Input value={s.draft.legalName} onChange={(e) => s.set('legalName', e.target.value)} /></Field>
        <Field label="Time zone"><Select value={s.draft.timezone} onChange={(v) => s.set('timezone', v)} options={['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York'].map((t) => ({ value: t, label: t }))} /></Field>
        <Field label="Week starts on" hint="Weekly-off rules are evaluated per Monday–Sunday week"><Input value="Monday" disabled /></Field>
        <Field label="Operations email"><Input value={s.draft.supportEmail} onChange={(e) => s.set('supportEmail', e.target.value)} /></Field>
      </div>
      <SaveBar dirty={s.dirty} onSave={() => s.save()} onReset={s.reset} />
    </Card>
  );
}

function CalendarModal({ onClose }) {
  const { ws, patch } = useStore();
  const toast = useToast();
  const [f, setF] = useState({ name: '', days: [1, 2, 3, 4, 5, 6], holidays: 'off' });
  const save = () => {
    if (f.name.trim().length < 3 || !f.days.length) return;
    const short = f.days.length === 7 ? 'Daily' : f.days.slice().sort().map((d) => WEEKDAYS[d]).join(', ');
    const cal = { id: newId('CAL'), name: f.name.trim(), short: f.name.trim().length <= 16 ? f.name.trim() : short, days: [...f.days].sort(), holidays: f.holidays, description: `${short}; holidays ${f.holidays === 'work' ? 'worked' : 'off'}.`, custom: true };
    patch({ calendars: [...ws.calendars, cal] }, `Added operating calendar "${cal.name}"`, '/settings');
    toast({ title: 'Calendar added', description: 'Choose it in any brand’s process rules.' });
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="New operating calendar" icon={CalendarCog} size="sm" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save} disabled={f.name.trim().length < 3 || !f.days.length}>Add calendar</Button></>}>
      <div className="space-y-4">
        <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Tue–Sun, holidays worked" autoFocus /></Field>
        <Field label="Operating days"><WeekdayPicker value={f.days} onChange={(d) => setF({ ...f, days: d })} /></Field>
        <Field label="Public holidays"><Segmented value={f.holidays} onChange={(v) => setF({ ...f, holidays: v })} options={[{ value: 'off', label: 'Closed' }, { value: 'work', label: 'Operating' }]} /></Field>
      </div>
    </Modal>
  );
}

function SchedulingSection() {
  const { ctx, ws, patch } = useStore();
  const s = useSection('scheduling');
  const confirm = useConfirm();
  const [adding, setAdding] = useState(false);
  const inUse = (id) => ws.brandProcesses.some((b) => b.calendarId === id) || ws.employees.some((e) => e.availability === id);
  return (
    <div className="space-y-3">
      <Card>
        <CardHeader title="Default weekly-off rules" subtitle="Changes apply to validation now and to weekly-off planning on the next generation" icon={CalendarCog} />
        <div className="grid gap-4 p-4 md:grid-cols-3">
          <Field label="Weekly offs per week" hint="Per employee unless overridden on their profile"><Select value={String(s.draft.weeklyOffsPerWeek)} onChange={(v) => s.set('weeklyOffsPerWeek', Number(v))} options={[{ value: '1', label: '1 day (6-day week)' }, { value: '2', label: '2 days (5-day week)' }]} /></Field>
          <Field label="Max consecutive working days" hint="Longer streaks are flagged"><Input type="number" min={3} max={12} value={s.draft.maxConsecutiveDays} onChange={(e) => s.set('maxConsecutiveDays', Number(e.target.value))} /></Field>
          <Field label="Shortest week needing a weekly off" hint="Partial weeks at month edges"><Select value={String(s.draft.minWeekSegmentDays)} onChange={(v) => s.set('minWeekSegmentDays', Number(v))} options={[2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} days` }))} /></Field>
        </div>
        <SaveBar dirty={s.dirty} onSave={() => s.save('Regenerate the roster to re-plan weekly offs with the new rules.')} onReset={s.reset} />
      </Card>
      <Card>
        <CardHeader title="Operating calendar templates" subtitle="Reusable rules for when a process needs coverage" icon={CalendarCog} action={<Button size="sm" icon={Plus} onClick={() => setAdding(true)}>New calendar</Button>} />
        <ul className="divide-y divide-line">
          {ctx.calendars.map((c) => (
            <li key={c.id} className="flex items-center gap-4 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium text-ink">{c.name}</div>
                <div className="text-[11.5px] text-muted">{c.description}</div>
              </div>
              <div className="hidden gap-0.5 sm:flex">{WEEKDAYS.map((w, i) => <span key={w} className={cx('flex size-5 items-center justify-center rounded-[3px] text-[10px]', c.days.includes(i) ? 'bg-accent-soft text-accent-strong' : 'bg-surface-3 text-subtle')}>{w[0]}</span>)}</div>
              <Badge tone={c.holidays === 'work' ? 'holiday' : 'neutral'}>{c.holidays === 'work' ? 'Holidays worked' : 'Holidays off'}</Badge>
              {c.custom && (
                <Button size="icon-sm" variant="ghost" icon={Trash2} aria-label="Delete calendar" disabled={inUse(c.id)} title={inUse(c.id) ? 'In use by a process or employee' : 'Delete'} onClick={async () => { if (await confirm({ title: `Delete "${c.name}"?`, message: 'This template is not used anywhere.', danger: true, confirmLabel: 'Delete' })) patch({ calendars: ws.calendars.filter((x) => x.id !== c.id) }, `Deleted calendar "${c.name}"`); }} />
              )}
            </li>
          ))}
        </ul>
      </Card>
      {adding && <CalendarModal onClose={() => setAdding(false)} />}
    </div>
  );
}

function ValidationSection() {
  const s = useSection('scheduling');
  return (
    <Card>
      <CardHeader title="Coverage validation" subtitle="Limits the engine and backup suggestions must respect" icon={ShieldCheck} />
      <div className="grid gap-4 p-4 md:grid-cols-2">
        <Field label="Max daily load with backup cover (%)" hint="A person's queue load plus covers on one day"><Input type="number" min={100} max={200} value={s.draft.maxDailyLoad} onChange={(e) => s.set('maxDailyLoad', Number(e.target.value))} /></Field>
        <Field label="Max working-day span (hours)" hint="First shift start to last shift end"><Input type="number" min={8} max={14} value={s.draft.maxShiftSpanHours} onChange={(e) => s.set('maxShiftSpanHours', Number(e.target.value))} /></Field>
        <Field label="Automatic backup cover" hint="Cross-pod backups are always a manual decision unless set to any pod" className="md:col-span-2">
          <Segmented value={s.draft.autoCoverScope} onChange={(v) => s.set('autoCoverScope', v)} options={[{ value: 'pod', label: 'Same pod only' }, { value: 'any', label: 'Any pod' }, { value: 'off', label: 'Off — suggest only' }]} />
        </Field>
        <div className="space-y-4 md:col-span-2">
          <Toggle checked={s.draft.blockPublishOnCritical} onChange={(v) => s.set('blockPublishOnCritical', v)} label="Block publishing with open critical or high issues" description="Issues must be resolved or acknowledged with a reason first." />
          <Toggle checked={s.draft.treatPreferencesAsWarnings} onChange={(v) => s.set('treatPreferencesAsWarnings', v)} label="Report missed weekly-off preferences" description="Shown as low-severity preference items; they never block publishing." />
        </div>
      </div>
      <SaveBar dirty={s.dirty} onSave={() => s.save('Coverage and conflicts were recalculated.')} onReset={s.reset} />
    </Card>
  );
}

function NotificationsSection() {
  const s = useSection('notifications');
  return (
    <Card>
      <CardHeader title="Notification preferences" subtitle="In-app notifications (bell icon)" icon={Bell} />
      <div className="space-y-4 p-4">
        <Toggle checked={s.draft.rosterPublished} onChange={(v) => s.set('rosterPublished', v)} label="Roster published" description="When a month's roster is published to pods." />
        <Toggle checked={s.draft.rosterChanged} onChange={(v) => s.set('rosterChanged', v)} label="Published roster changed" description="Any edit, leave approval or cover after publishing." />
        <Toggle checked={s.draft.leaveRequests} onChange={(v) => s.set('leaveRequests', v)} label="New leave requests" />
        <Toggle checked={s.draft.criticalGaps} onChange={(v) => s.set('criticalGaps', v)} label="Critical coverage gaps" />
        <Toggle checked={s.draft.dailyDigest} onChange={(v) => s.set('dailyDigest', v)} label="Daily digest" description="Needs the email service of the backend; stored for now." />
      </div>
      <SaveBar dirty={s.dirty} onSave={() => s.save()} onReset={s.reset} />
    </Card>
  );
}

function UserSection() {
  const s = useSection('user');
  return (
    <Card>
      <CardHeader title="User preferences" icon={UserRound} />
      <div className="grid gap-4 p-4 md:grid-cols-2">
        <Field label="Your name"><Input value={s.draft.name} onChange={(e) => s.set('name', e.target.value)} /></Field>
        <Field label="Email"><Input value={s.draft.email} onChange={(e) => s.set('email', e.target.value)} /></Field>
        <Field label="Default roster view"><Select value={s.draft.defaultView} onChange={(v) => s.set('defaultView', v)} options={['company', 'pod', 'brand', 'process', 'employee'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))} /></Field>
      </div>
      <SaveBar dirty={s.dirty} onSave={() => s.save()} onReset={s.reset} />
    </Card>
  );
}

function DataSection() {
  const { ws, repository, resetDemo } = useStore();
  const confirm = useConfirm();
  const toast = useToast();
  const exportJSON = () => {
    const blob = new Blob([JSON.stringify(ws, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rosterly-workspace.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <Card>
      <CardHeader title="Data & integration" icon={Database} />
      <div className="space-y-4 p-4 text-[13px]">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-sm border border-line bg-surface-2/50 p-3">
            <div className="label mb-1">Data source</div>
            <div className="flex items-center gap-2 text-ink">{repository.label}<Badge tone={repository.kind === 'mock' ? 'warn' : 'ok'}>{repository.kind === 'mock' ? 'Demo' : 'Live'}</Badge></div>
            <p className="mt-1 text-[12px] text-muted">{repository.kind === 'mock' ? 'Changes are kept in this browser’s local storage only. Nothing is sent to a server, and other people won’t see them.' : 'Changes are saved through the REST API.'}</p>
          </div>
          <div className="rounded-sm border border-line bg-surface-2/50 p-3">
            <div className="label mb-1">API base URL</div>
            <div className="font-mono text-[12px] text-ink">{API_CONFIG.baseUrl}</div>
            <p className="mt-1 text-[12px] text-muted">Set <span className="font-mono">VITE_DATA_SOURCE=api</span> to switch to the Node.js + Express + MySQL backend.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button icon={Download} onClick={exportJSON}>Export workspace JSON</Button>
          <Button
            variant="danger-ghost"
            icon={RotateCcw}
            disabled={repository.kind !== 'mock'}
            onClick={async () => {
              if (await confirm({ title: 'Reset demo data?', message: 'All changes in this browser are replaced with the original sample dataset and freshly generated rosters.', danger: true, confirmLabel: 'Reset' })) {
                await resetDemo();
                toast({ title: 'Demo data restored' });
              }
            }}
          >
            Reset demo data
          </Button>
        </div>
      </div>
    </Card>
  );
}

export default function Settings() {
  const [section, setSection] = useState('company');
  const Comp = { company: CompanySection, scheduling: SchedulingSection, validation: ValidationSection, notifications: NotificationsSection, user: UserSection, data: DataSection }[section];
  return (
    <div>
      <PageHeader title="Settings" description="Company details, scheduling rules, validation limits and preferences." />
      <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
        <nav className="flex gap-1 overflow-x-auto lg:flex-col">
          {SECTIONS.map((s) => (
            <button key={s.id} onClick={() => setSection(s.id)} className={cx('flex h-8 shrink-0 items-center gap-2 rounded-sm px-2.5 text-left text-[13px] transition-colors', section === s.id ? 'bg-surface-3 font-medium text-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}>
              <s.icon className="size-4 text-muted" strokeWidth={1.85} />
              {s.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0 max-w-4xl"><Comp key={section} /></div>
      </div>
    </div>
  );
}
