import { useMemo, useState } from 'react';
import { ArrowRight, CalendarSync, CheckCircle2, ChevronDown, ChevronRight, Siren, UserPlus, MessageSquareText, Trash2 } from 'lucide-react';
import { useStore } from '../../store/AppStore.jsx';
import { coverageFor } from '../../services/coverageValidator.js';
import { rankCoverCandidates } from '../../services/resourceAllocator.js';
import { addCover, removeCover, weeklyOffMoves, moveWeeklyOff, emptyRoster } from '../../services/rosterEngine.js';
import { STATUS } from '../../services/availability.js';
import { bpLabel } from '../../services/context.js';
import { fmtDay, fmtDate, monthOf } from '../../lib/dates.js';
import { cx } from '../../lib/util.js';
import { Avatar, Badge, Button, Textarea, useToast } from '../ui/index.js';
import { statusLabel } from '../roster/cells.jsx';

/** Everything a manager needs to resolve one brand-process gap on one day. */
export function ResolveGap({ bpId, date, conflict, onResolved, compact }) {
  const { ctx, ws, saveRoster, acknowledge } = useStore();
  const toast = useToast();
  const [showIneligible, setShowIneligible] = useState(false);
  const [note, setNote] = useState('');
  const [scope, setScope] = useState('all');
  const month = monthOf(date);
  const roster = ws.rosters[month] || emptyRoster(month);
  const bp = ctx.bpById.get(bpId);
  const cov = coverageFor(ctx, roster, bp, date);
  const candidates = useMemo(() => rankCoverCandidates(ctx, roster, bpId, date), [ctx, roster, bpId, date]);
  const eligible = candidates.filter((c) => c.eligible && (scope === 'all' || c.samePod));
  const ineligible = candidates.filter((c) => !c.eligible && c.employee.skills?.includes(bp.processId));
  const woAbsent = cov.absent.filter((a) => a.status === STATUS.WO);
  const resolved = cov.gap === 0;
  const brand = ctx.brandById.get(bp.brandId);
  const ackKey = `GAP|${bpId}|${date}`;
  const acknowledged = roster.acknowledged?.[ackKey];

  const assign = (c) => {
    saveRoster(month, addCover(roster, { date, employeeId: c.employee.id, bpId }), `${c.employee.name} assigned as backup for ${bpLabel(ctx, bp)} on ${fmtDate(date)}`);
    toast({ title: `${c.employee.name} is covering`, description: `${bpLabel(ctx, bp)} · ${fmtDay(date)} · load ${c.load}% → ${c.newLoad}%` });
    onResolved?.();
  };

  const move = (empId, to) => {
    const emp = ctx.empById.get(empId);
    saveRoster(month, moveWeeklyOff(roster, empId, date, to), `${emp.name}'s weekly off moved from ${fmtDate(date)} to ${fmtDate(to)}`);
    toast({ title: 'Weekly off moved', description: `${emp.name}: ${fmtDay(date)} → ${fmtDay(to)}` });
    onResolved?.();
  };

  return (
    <div className="space-y-5">
      <div className={cx('rounded-md border p-3.5', resolved ? 'border-ok/30 bg-ok-soft' : cov.available === 0 ? 'border-bad/30 bg-bad-soft' : 'border-warn/30 bg-warn-soft')}>
        <div className="flex items-start gap-3">
          {resolved ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" /> : <Siren className={cx('mt-0.5 size-4 shrink-0', cov.available === 0 ? 'text-bad' : 'text-warn')} />}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[13.5px] font-semibold text-ink">{resolved ? 'Coverage restored' : cov.available === 0 ? 'No coverage' : 'Understaffed'}</span>
              <span className="text-[12.5px] text-ink-2">{brand.name} · {ctx.procById.get(bp.processId).name}</span>
              <span className="text-[12.5px] text-muted">{fmtDay(date)}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px]">
              <span className="text-muted">Required <span className="num font-semibold text-ink">{cov.required}</span></span>
              <span className="text-muted">Available <span className={cx('num font-semibold', resolved ? 'text-ok' : 'text-bad')}>{cov.available}</span></span>
              <span className="text-muted">Shift <span className="text-ink">{ctx.shiftById.get(bp.shiftId)?.name} {ctx.shiftById.get(bp.shiftId)?.start}–{ctx.shiftById.get(bp.shiftId)?.end}</span></span>
            </div>
            {!resolved && conflict?.summary && <p className="mt-2 text-[12.5px] leading-relaxed text-ink-2">{conflict.summary}</p>}
            {acknowledged && <p className="mt-2 text-[12px] text-muted">Acknowledged: “{acknowledged.note}”</p>}
          </div>
        </div>
      </div>

      <div className="grid gap-2 text-[12.5px] sm:grid-cols-2">
        <div className="rounded-sm border border-line bg-surface-2/50 p-3">
          <div className="label mb-1.5">Working on it</div>
          {[...cov.workers.map((id) => ({ id, tag: 'Assigned' })), ...cov.covers.map((c) => ({ id: c.employeeId, tag: c.source === 'auto' ? 'Auto backup' : 'Backup', cover: c }))].map((w) => (
            <div key={w.id + w.tag} className="flex items-center gap-2 py-0.5">
              <Avatar name={ctx.empById.get(w.id)?.name} size={18} />
              <span className="flex-1 truncate text-ink">{ctx.empById.get(w.id)?.name}</span>
              <Badge tone={w.cover ? 'accent' : 'ok'}>{w.tag}</Badge>
              {w.cover && (
                <button title="Remove this cover" onClick={() => saveRoster(month, removeCover(roster, w.cover.id), `Removed backup ${ctx.empById.get(w.id)?.name} from ${bpLabel(ctx, bp)} on ${fmtDate(date)}`)} className="text-subtle hover:text-bad">
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          ))}
          {!cov.workers.length && !cov.covers.length && <span className="text-muted">Nobody</span>}
        </div>
        <div className="rounded-sm border border-line bg-surface-2/50 p-3">
          <div className="label mb-1.5">Unavailable</div>
          {cov.absent.map((a) => (
            <div key={a.employeeId} className="flex items-center gap-2 py-0.5">
              <Avatar name={ctx.empById.get(a.employeeId)?.name} size={18} />
              <span className="flex-1 truncate text-ink">{ctx.empById.get(a.employeeId)?.name}</span>
              <Badge tone={a.status === 'WO' ? 'off' : 'warn'}>{statusLabel(a.status)}</Badge>
            </div>
          ))}
          {!cov.absent.length && <span className="text-muted">Nobody</span>}
        </div>
      </div>

      {!resolved && (
        <>
          <section>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h4 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <UserPlus className="size-4 text-muted" /> Assign a backup
              </h4>
              <div className="flex gap-1 text-[12px]">
                {['all', 'pod'].map((s) => (
                  <button key={s} onClick={() => setScope(s)} className={cx('rounded-xs px-2 py-0.5', scope === s ? 'bg-surface-3 text-ink' : 'text-muted hover:text-ink')}>
                    {s === 'all' ? 'All pods' : 'Same pod'}
                  </button>
                ))}
              </div>
            </div>
            <p className="mb-2 text-[12px] text-muted">Ranked: same pod, already on the brand, spare capacity, fewest covers this month. Only trained people who are working that day and stay within {ctx.settings.maxDailyLoad}% load and a {ctx.settings.maxShiftSpanHours}h shift span are eligible.</p>
            <ul className="divide-y divide-line rounded-sm border border-line">
              {eligible.slice(0, compact ? 4 : 6).map((c, i) => (
                <li key={c.employee.id} className="flex items-center gap-3 px-3 py-2">
                  <Avatar name={c.employee.name} size={26} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-medium text-ink">{c.employee.name}</span>
                      {i === 0 && <Badge tone="accent">Best match</Badge>}
                    </div>
                    <div className="truncate text-[11.5px] text-muted">
                      {ctx.podById.get(c.employee.podId)?.name} · {c.highlights.filter((h) => h !== 'Same pod' && h !== 'Different pod').join(' · ') || c.employee.role}
                      {!c.samePod && <span className="text-warn"> · cross-pod</span>}
                    </div>
                  </div>
                  <div className="hidden text-right text-[11.5px] sm:block">
                    <div className="num text-ink-2">
                      {c.load}% <ArrowRight className="inline size-3 text-subtle" /> <span className={c.newLoad > 100 ? 'text-warn' : 'text-ink'}>{c.newLoad}%</span>
                    </div>
                    <div className="text-subtle">day load</div>
                  </div>
                  <Button size="sm" variant={i === 0 ? 'primary' : 'secondary'} onClick={() => assign(c)}>Assign</Button>
                </li>
              ))}
              {!eligible.length && (
                <li className="px-3 py-4 text-center text-[12.5px] text-muted">
                  No eligible backup{scope === 'pod' ? ' in this pod' : ''}. {scope === 'pod' ? 'Try all pods, or ' : ''}move a weekly off or acknowledge the gap.
                </li>
              )}
            </ul>
            {ineligible.length > 0 && (
              <div className="mt-2">
                <button onClick={() => setShowIneligible((s) => !s)} className="flex items-center gap-1 text-[12px] text-muted hover:text-ink">
                  {showIneligible ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                  {ineligible.length} trained but unavailable
                </button>
                {showIneligible && (
                  <ul className="mt-1.5 space-y-1 text-[12px]">
                    {ineligible.slice(0, 10).map((c) => (
                      <li key={c.employee.id} className="flex items-center gap-2 text-muted">
                        <span className="w-36 truncate text-ink-2">{c.employee.name}</span>
                        <span className="truncate">{c.reasons.join(' · ')}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          {woAbsent.length > 0 && (
            <section>
              <h4 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-ink">
                <CalendarSync className="size-4 text-muted" /> Move a weekly off
              </h4>
              {woAbsent.map((a) => {
                const opts = weeklyOffMoves(ctx, roster, a.employeeId, date).slice(0, 4);
                return (
                  <div key={a.employeeId} className="mb-2">
                    <div className="mb-1.5 text-[12px] text-muted">{ctx.empById.get(a.employeeId).name} is on weekly off. Same-week alternatives:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {opts.map((o) => (
                        <button
                          key={o.date}
                          onClick={() => move(a.employeeId, o.date)}
                          className={cx('rounded-sm border px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-surface-3', o.newGaps.length ? 'border-warn/30' : 'border-ok/30')}
                        >
                          <span className="font-medium text-ink">{fmtDay(o.date)}</span>
                          {o.preferred && <span className="ml-1 text-accent-strong">preferred</span>}
                          <span className={cx('block text-[11px]', o.newGaps.length ? 'text-warn' : 'text-ok')}>{o.newGaps.length ? `Opens ${o.newGaps.length} gap${o.newGaps.length > 1 ? 's' : ''} there` : 'No new gaps'}</span>
                        </button>
                      ))}
                      {!opts.length && <span className="text-[12px] text-muted">No other working day this week.</span>}
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {!acknowledged && (
            <section>
              <h4 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-ink">
                <MessageSquareText className="size-4 text-muted" /> Accept the gap
              </h4>
              <p className="mb-2 text-[12px] text-muted">Keeps the gap visible on the roster but unblocks publishing. Use when the client has agreed to reduced cover.</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason, e.g. client agreed to email-only support for the day" className="min-h-[38px] flex-1" />
                <Button
                  disabled={note.trim().length < 4}
                  onClick={() => {
                    acknowledge(month, ackKey, note.trim());
                    toast({ type: 'info', title: 'Gap acknowledged', description: 'It stays on the roster and no longer blocks publishing.' });
                    setNote('');
                  }}
                >
                  Acknowledge
                </Button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
