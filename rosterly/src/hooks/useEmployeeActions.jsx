import { useCallback } from 'react';
import { useStore } from '../store/AppStore.jsx';
import { useConfirm, useToast } from '../components/ui/index.js';
import { compareStates } from '../services/analysis.js';
import { monthLabel } from '../lib/dates.js';

/** Deactivate / reactivate an employee, previewing the coverage impact first. */
export function useEmployeeActions() {
  const { getWs, upsert, month } = useStore();
  const confirm = useConfirm();
  const toast = useToast();

  const toggleActive = useCallback(
    async (emp) => {
      const ws = getWs();
      const activating = emp.status !== 'active';
      const nextWs = { ...ws, employees: ws.employees.map((e) => (e.id === emp.id ? { ...e, status: activating ? 'active' : 'inactive' } : e)) };
      const diff = compareStates(ws, ws.rosters[month], { ws: nextWs, roster: ws.rosters[month] }, month);
      const gaps = diff.added.filter((c) => c.type === 'GAP' || c.type === 'UNSTAFFED');
      const ok = await confirm({
        title: activating ? `Reactivate ${emp.name}?` : `Deactivate ${emp.name}?`,
        danger: !activating,
        confirmLabel: activating ? 'Reactivate' : 'Deactivate',
        message: activating ? (
          <p>{emp.name} will be counted toward coverage again from the next roster change.</p>
        ) : (
          <div className="space-y-2">
            <p>{emp.name} will no longer be rostered or counted toward coverage. Their assignments are kept so you can reassign them.</p>
            {gaps.length > 0 ? (
              <p className="text-warn">In {monthLabel(month)} this opens {gaps.length} coverage issue{gaps.length > 1 ? 's' : ''} (coverage {Math.round(diff.coverageBefore * 1000) / 10}% → {Math.round(diff.coverageAfter * 1000) / 10}%).</p>
            ) : (
              <p className="text-ok">No coverage impact in {monthLabel(month)}.</p>
            )}
          </div>
        ),
      });
      if (!ok) return false;
      upsert('employees', { id: emp.id, status: activating ? 'active' : 'inactive' }, `${activating ? 'Reactivated' : 'Deactivated'} ${emp.name}`, `/team/${emp.id}`);
      toast({ type: gaps.length && !activating ? 'warning' : 'success', title: `${emp.name} ${activating ? 'reactivated' : 'deactivated'}`, description: gaps.length && !activating ? 'Reassign their processes or resolve the gaps on Coverage & Conflicts.' : undefined });
      return true;
    },
    [getWs, upsert, month, confirm, toast],
  );

  return { toggleActive };
}
