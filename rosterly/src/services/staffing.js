// Classifies how a brand is staffed — the three situations the brief calls out.
import { assigneesOf } from './context.js';

export function brandStaffing(ctx, brandId) {
  const bps = (ctx.bpsByBrand.get(brandId) || []).filter((b) => b.active);
  const heads = new Map();
  let shared = false;
  let split = false;
  for (const bp of bps) {
    const a = assigneesOf(ctx, bp.id);
    if (a.length > 1) shared = true;
    for (const e of a) heads.set(e.id, e);
  }
  const people = [...heads.values()];
  if (people.length > 1) {
    split = people.some((e) => bps.some((bp) => !assigneesOf(ctx, bp.id).some((x) => x.id === e.id)));
  }
  let type;
  let label;
  let description;
  if (!people.length) {
    type = 'unstaffed'; label = 'Unstaffed'; description = 'No employee is assigned to any process of this brand.';
  } else if (people.length === 1) {
    type = 'single'; label = 'Single dedicated employee'; description = `${people[0].name} handles every process for this brand. Their weekly offs and leave always need a backup.`;
  } else if (shared && split) {
    type = 'mixed'; label = `Team of ${people.length} · split + shared`; description = 'Employees handle different processes, and at least one process is shared by several people.';
  } else if (shared) {
    type = 'shared'; label = `Team of ${people.length} · shared process`; description = 'Several employees work the same process, so one can be off while others keep it covered.';
  } else {
    type = 'split'; label = `Team of ${people.length} · separate processes`; description = 'Each employee owns different processes, so each person still needs a backup for their own processes.';
  }
  return { people, bps, type, label, description, single: type === 'single' };
}
