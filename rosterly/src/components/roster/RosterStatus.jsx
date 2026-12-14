import { Badge } from '../ui/index.js';

const META = {
  not_generated: { label: 'Not generated', tone: 'off' },
  draft: { label: 'Draft', tone: 'warn' },
  validated: { label: 'Validated', tone: 'accent' },
  published: { label: 'Published', tone: 'ok' },
};

export function RosterStatusBadge({ roster }) {
  const st = roster?.status || 'not_generated';
  const m = META[st];
  return (
    <span className="inline-flex items-center gap-1.5">
      <Badge tone={m.tone} dot>{m.label}</Badge>
      {st === 'published' && roster.changesSincePublish > 0 && <Badge tone="pending">{roster.changesSincePublish} change{roster.changesSincePublish > 1 ? 's' : ''} since publish</Badge>}
    </span>
  );
}
