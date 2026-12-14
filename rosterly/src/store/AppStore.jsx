import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { repository } from '../api/index.js';
import { buildContext } from '../services/context.js';
import { analyzeMonth } from '../services/analysis.js';
import { generateRoster, emptyRoster, repairRoster, regenerateAffected, affectedTeam } from '../services/rosterEngine.js';
import { DEMO_MONTH, SEED_GENERATE_MONTHS, SEED_PUBLISHED_MONTHS } from '../data/roster.js';
import { rangeDates, monthOf, monthLabel, fmtDate } from '../lib/dates.js';

const StoreCtx = createContext(null);

let n = 0;
export const newId = (prefix) => `${prefix}-${Date.now().toString(36)}${(n++).toString(36)}`;

function seedRosters(ws) {
  const ctx = buildContext(ws);
  const rosters = { ...ws.rosters };
  for (const m of SEED_GENERATE_MONTHS) {
    if (rosters[m]) continue;
    const { roster } = generateRoster(ctx, m, null);
    if (SEED_PUBLISHED_MONTHS.includes(m)) {
      roster.status = 'published';
      roster.publishedAt = Date.now() - 26 * 3600 * 1000;
      roster.validatedAt = roster.publishedAt;
    }
    rosters[m] = roster;
  }
  return { ...ws, rosters };
}

export function AppStoreProvider({ children }) {
  const [ws, setWs] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [month, setMonth] = useState(DEMO_MONTH);
  const wsRef = useRef(null);

  useEffect(() => {
    let alive = true;
    repository
      .load()
      .then(({ workspace }) => {
        if (!alive) return;
        const seeded = seedRosters(workspace);
        wsRef.current = seeded;
        setWs(seeded);
        setStatus('ready');
        repository.commit(seeded);
      })
      .catch((e) => {
        if (!alive) return;
        setError(e.message);
        setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, []);

  /** Apply an update to the workspace and persist it. */
  const commit = useCallback((updater, change, activity) => {
    const prev = wsRef.current;
    let next = typeof updater === 'function' ? updater(prev) : updater;
    if (activity) {
      const entry = { id: newId('act'), at: Date.now(), ...activity };
      next = { ...next, activity: [entry, ...next.activity].slice(0, 80) };
    }
    wsRef.current = next;
    setWs(next);
    repository.commit(next, change);
    return next;
  }, []);

  const ctx = useMemo(() => (ws ? buildContext(ws) : null), [ws]);
  const roster = ws?.rosters?.[month] || null;
  const analysis = useMemo(() => (ctx ? analyzeMonth(ctx, roster || emptyRoster(month), month) : null), [ctx, roster, month]);

  // ---------------------------------------------------------------- generic CRUD
  const upsert = useCallback(
    (collection, item, activityText, link) => {
      commit(
        (w) => {
          const list = w[collection];
          const exists = list.some((x) => x.id === item.id);
          return { ...w, [collection]: exists ? list.map((x) => (x.id === item.id ? { ...x, ...item } : x)) : [...list, item] };
        },
        { type: 'upsert', collection, item },
        activityText ? { type: collection, text: activityText, link } : null,
      );
    },
    [commit],
  );

  const remove = useCallback(
    (collection, id, activityText) => {
      commit((w) => ({ ...w, [collection]: w[collection].filter((x) => x.id !== id) }), { type: 'remove', collection, id }, activityText ? { type: collection, text: activityText } : null);
    },
    [commit],
  );

  /** Replace several collections at once (e.g. an employee plus their assignments). */
  const patch = useCallback((partial, activityText, link) => {
    commit((w) => ({ ...w, ...partial }), { type: 'bulk' }, activityText ? { type: 'update', text: activityText, link } : null);
  }, [commit]);

  // ---------------------------------------------------------------- roster
  const saveRoster = useCallback(
    (m, nextRoster, activityText, opts = {}) => {
      commit(
        (w) => {
          const prev = w.rosters[m];
          let r = { ...nextRoster };
          let notifications = w.notifications;
          if (!opts.keepStatus && prev && prev.status === 'published' && r.status === 'published') {
            r.changesSincePublish = (prev.changesSincePublish || 0) + 1;
            r.version = (prev.version || 1) + 1;
            if (w.settings.notifications.rosterChanged) {
              notifications = [{ id: newId('ntf'), at: Date.now(), text: `Published ${monthLabel(m)} roster changed: ${activityText || 'manual edit'}`, link: '/roster', read: false }, ...notifications];
            }
          } else if (!opts.keepStatus && prev && prev.status === 'validated' && r.status === 'validated') {
            r.status = 'draft'; // any edit invalidates a previous validation
          }
          return { ...w, rosters: { ...w.rosters, [m]: r }, notifications };
        },
        { type: 'roster', month: m, roster: nextRoster },
        activityText ? { type: 'roster', text: activityText, link: '/roster' } : null,
      );
    },
    [commit],
  );

  const generate = useCallback(
    (m = month) => {
      const w = wsRef.current;
      const c = buildContext(w);
      const { roster: r, coversAdded } = generateRoster(c, m, w.rosters[m]);
      const a = analyzeMonth(c, r, m);
      commit((x) => ({ ...x, rosters: { ...x.rosters, [m]: r } }), { type: 'roster', month: m, roster: r }, { type: 'roster', text: `${monthLabel(m)} roster generated (v${r.version}): ${coversAdded} backup covers, ${a.summary.critical} critical issues`, link: '/roster' });
      return { roster: r, analysis: a, coversAdded };
    },
    [commit, month],
  );

  const validate = useCallback(
    (m = month) => {
      const w = wsRef.current;
      const c = buildContext(w);
      const r = w.rosters[m];
      if (!r || r.status === 'not_generated') return { ok: false, reason: 'not_generated' };
      const a = analyzeMonth(c, r, m);
      const blocking = a.conflicts.filter((x) => !x.acknowledged && x.kind === 'constraint' && (x.severity === 'critical' || x.severity === 'high'));
      const nextStatus = r.status === 'published' ? 'published' : blocking.length ? 'draft' : 'validated';
      const nr = { ...r, status: nextStatus, validatedAt: Date.now(), lastValidation: { at: Date.now(), ...a.summary, coverage: a.coverage.rate } };
      commit((x) => ({ ...x, rosters: { ...x.rosters, [m]: nr } }), { type: 'roster', month: m, roster: nr }, { type: 'validate', text: `Validated ${monthLabel(m)}: ${blocking.length ? `${blocking.length} blocking issue${blocking.length > 1 ? 's' : ''}` : 'no blocking issues'}`, link: '/coverage' });
      return { ok: blocking.length === 0, blocking, analysis: a };
    },
    [commit, month],
  );

  const publish = useCallback(
    (m = month) => {
      const w = wsRef.current;
      const r = w.rosters[m];
      const nr = { ...r, status: 'published', publishedAt: Date.now(), changesSincePublish: 0 };
      commit(
        (x) => ({
          ...x,
          rosters: { ...x.rosters, [m]: nr },
          notifications: x.settings.notifications.rosterPublished ? [{ id: newId('ntf'), at: Date.now(), text: `${monthLabel(m)} roster published to all pods`, link: '/roster', read: false }, ...x.notifications] : x.notifications,
        }),
        { type: 'roster', month: m, roster: nr },
        { type: 'roster', text: `${monthLabel(m)} roster published`, link: '/roster' },
      );
    },
    [commit, month],
  );

  const acknowledge = useCallback(
    (m, key, note) => {
      const r = wsRef.current.rosters[m] || emptyRoster(m);
      saveRoster(m, { ...r, acknowledged: { ...r.acknowledged, [key]: { note, at: Date.now() } } }, `Acknowledged an issue: ${note}`, { keepStatus: true });
    },
    [saveRoster],
  );

  // ---------------------------------------------------------------- leave
  /**
   * mode: 'approve' (only) | 'cover' (approve + fill gaps with backups) | 'replan' (approve + re-plan affected weeks)
   */
  const decideLeave = useCallback(
    (leaveId, decision, { mode = 'approve', note = '' } = {}) => {
      const w = wsRef.current;
      const leave = w.leaves.find((l) => l.id === leaveId);
      if (!leave) return null;
      const emp = w.employees.find((e) => e.id === leave.employeeId);
      const updated = { ...leave, status: decision, decidedAt: new Date().toISOString().slice(0, 10), decidedBy: 'Operations Manager', note: note || leave.note };
      let next = { ...w, leaves: w.leaves.map((l) => (l.id === leaveId ? updated : l)) };
      let summary = { added: 0, removed: 0 };
      if (decision === 'approved' && mode !== 'approve') {
        const c = buildContext(next);
        const dates = rangeDates(leave.startDate, leave.endDate);
        const months = [...new Set(dates.map(monthOf))];
        const rosters = { ...next.rosters };
        for (const m of months) {
          const r = rosters[m];
          if (!r || r.status === 'not_generated') continue;
          const ds = dates.filter((d) => monthOf(d) === m);
          const res = mode === 'replan' ? regenerateAffected(c, r, { employeeIds: affectedTeam(c, [leave.employeeId]).filter((id) => id !== leave.employeeId), dates: ds }) : repairRoster(c, r, ds);
          const nr = { ...res.roster };
          if (r.status === 'published') {
            nr.changesSincePublish = (r.changesSincePublish || 0) + 1;
            nr.version = (r.version || 1) + 1;
          }
          rosters[m] = nr;
          summary.added += res.added.length;
          summary.removed += res.removed?.length || 0;
        }
        next = { ...next, rosters };
      }
      const verb = decision === 'approved' ? 'Approved' : 'Rejected';
      const range = leave.startDate === leave.endDate ? fmtDate(leave.startDate) : `${fmtDate(leave.startDate)}–${fmtDate(leave.endDate)}`;
      commit(next, { type: 'upsert', collection: 'leaves', item: updated }, { type: 'leave', text: `${verb} ${leave.type === 'compoff' ? 'comp-off' : 'leave'} for ${emp?.name} (${range})${summary.added ? ` · ${summary.added} backup cover${summary.added > 1 ? 's' : ''} added` : ''}`, link: '/leave' });
      return summary;
    },
    [commit],
  );

  // ---------------------------------------------------------------- settings / misc
  const updateSettings = useCallback(
    (section, values) => {
      commit((w) => ({ ...w, settings: { ...w.settings, [section]: { ...w.settings[section], ...values } } }), { type: 'settings' }, { type: 'settings', text: `Updated ${section} settings`, link: '/settings' });
    },
    [commit],
  );

  const markNotificationsRead = useCallback(() => {
    commit((w) => ({ ...w, notifications: w.notifications.map((x) => ({ ...x, read: true })) }));
  }, [commit]);

  const resetDemo = useCallback(async () => {
    const fresh = seedRosters(await repository.reset());
    wsRef.current = fresh;
    setWs(fresh);
    setMonth(DEMO_MONTH);
    repository.commit(fresh);
  }, []);

  const value = useMemo(
    () => ({
      status, error, ws, ctx, month, setMonth, roster, analysis, repository,
      getWs: () => wsRef.current,
      upsert, remove, patch, commit, saveRoster, generate, validate, publish, acknowledge, decideLeave,
      updateSettings, markNotificationsRead, resetDemo,
    }),
    [status, error, ws, ctx, month, roster, analysis, upsert, remove, patch, commit, saveRoster, generate, validate, publish, acknowledge, decideLeave, updateSettings, markNotificationsRead, resetDemo],
  );

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const v = useContext(StoreCtx);
  if (!v) throw new Error('useStore must be used inside AppStoreProvider');
  return v;
}
