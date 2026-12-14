import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store/AppStore.jsx';
import { useConfirm, useToast } from '../components/ui/index.js';
import { monthLabel } from '../lib/dates.js';
import { SEVERITY } from '../lib/util.js';

/** Generate / validate / publish with the confirmations and feedback every page shares. */
export function useRosterActions() {
  const { month, ws, generate, validate, publish, analysis, ctx } = useStore();
  const confirm = useConfirm();
  const toast = useToast();
  const navigate = useNavigate();
  const roster = ws?.rosters?.[month];
  const exists = roster && roster.status !== 'not_generated';

  const doGenerate = useCallback(async () => {
    if (exists) {
      const ok = await confirm({
        title: `Regenerate ${monthLabel(month)}?`,
        message: (
          <div className="space-y-2">
            <p>Weekly offs and automatic backup covers will be rebuilt from the current rules, leaves and assignments.</p>
            <p className="text-muted">Kept: manual status edits and covers you assigned yourself.{roster.status === 'published' ? ' This roster is published, so pod leads will be notified of the change.' : ''}</p>
          </div>
        ),
        confirmLabel: 'Regenerate',
      });
      if (!ok) return;
    }
    const res = generate(month);
    const s = res.analysis.summary;
    toast({
      type: s.critical ? 'warning' : 'success',
      title: `${monthLabel(month)} roster generated`,
      description: `${res.coversAdded} backup covers · coverage ${(res.analysis.coverage.rate * 100).toFixed(1)}% · ${s.critical} critical, ${s.high} high issues`,
      action: s.critical + s.high ? { label: 'Review conflicts', onClick: () => navigate('/coverage') } : undefined,
    });
  }, [exists, confirm, month, roster, generate, toast, navigate]);

  const doValidate = useCallback(() => {
    const res = validate(month);
    if (res.reason === 'not_generated') {
      toast({ type: 'info', title: 'Nothing to validate yet', description: 'Generate a roster for this month first.' });
      return res;
    }
    if (res.ok) toast({ title: 'Roster is valid', description: `No blocking issues. Coverage ${(res.analysis.coverage.rate * 100).toFixed(1)}%.` });
    else toast({ type: 'warning', title: `${res.blocking.length} blocking issue${res.blocking.length > 1 ? 's' : ''} found`, description: 'Critical and high issues must be fixed or acknowledged before publishing.', action: { label: 'Open Coverage & Conflicts', onClick: () => navigate('/coverage') } });
    return res;
  }, [validate, month, toast, navigate]);

  const doPublish = useCallback(async () => {
    if (!exists) return;
    const blocking = analysis.conflicts.filter((c) => !c.acknowledged && c.kind === 'constraint' && (c.severity === 'critical' || c.severity === 'high'));
    if (blocking.length && ctx.settings.blockPublishOnCritical) {
      const go = await confirm({
        title: "Can't publish yet",
        message: (
          <div className="space-y-3">
            <p>{blocking.length} mandatory issue{blocking.length > 1 ? 's' : ''} must be resolved or acknowledged first:</p>
            <ul className="space-y-1.5">
              {blocking.slice(0, 5).map((c) => (
                <li key={c.key} className="flex gap-2 text-[12.5px]">
                  <span className={c.severity === 'critical' ? 'text-bad' : 'text-warn'}>{SEVERITY[c.severity].label}</span>
                  <span className="text-ink">{c.title}</span>
                </li>
              ))}
              {blocking.length > 5 && <li className="text-[12px] text-muted">and {blocking.length - 5} more</li>}
            </ul>
          </div>
        ),
        confirmLabel: 'Review issues',
        cancelLabel: 'Close',
      });
      if (go) navigate('/coverage');
      return;
    }
    const ok = await confirm({
      title: `Publish ${monthLabel(month)}?`,
      message: `All pods will see this roster. ${analysis.summary.open ? `${analysis.summary.open} non-blocking or acknowledged issue(s) remain.` : ''} Later changes are tracked and notified.`,
      confirmLabel: 'Publish roster',
    });
    if (!ok) return;
    publish(month);
    toast({ title: `${monthLabel(month)} roster published`, description: 'Pod leads have been notified.' });
  }, [exists, analysis, ctx, confirm, navigate, month, publish, toast]);

  return { generate: doGenerate, validate: doValidate, publish: doPublish, exists, roster };
}
