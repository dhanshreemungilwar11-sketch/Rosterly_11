# Approach note — Rosterly

**In one line:** each brand's process is treated as the unit that needs coverage. A deterministic engine plans weekly offs and backup covers around those units, then a separate validator checks the result and explains every gap instead of trusting the generator.

## Problem framing

The hard part isn't drawing a calendar. It's that a brand's operating calendar and an employee's working week are different things. A 365-day brand served by one person cannot be covered by that person alone, so every weekly off and leave day needs a backup. With 17 of 20 brands run by a single person, coverage depends on how backups are chosen.

## Data model

`Pod → Brand → BrandProcess` (calendar, shift, minimum staff, weekday minimums, seat load) and `Employee ↔ BrandProcess` through assignments.

- **Calendars are data**, so a new operating pattern is a setting, not a code change.
- **Employees carry** skills (who can back up what), preferred offs, an availability pattern and a base load.
- **A roster stores only decisions**: weekly offs, covers, manual overrides and acknowledgements. Every day status is derived, so leave approvals and rule changes apply everywhere instantly.

## Scheduling

1. **Score the weekly off.** For each week and each employee, choose the off by score:
   - keeps everything covered (1000);
   - opens a gap a backup can cover (500);
   - uncoverable (negative).

   Then adjust: plus a preferred weekday, minus clustering in the pod or among co-assignees, minus streaks over six days. Coverage beats preference by construction.
2. **Plan in order.** Flexible people go first and single-resource owners last. A backup is reserved the moment an owner's off depends on it.
3. **Fill the rest.** Remaining gaps get in-pod backups who are trained, working that day, at no more than 130% load and within an 11-hour span.
4. **Validate independently.** The validator checks coverage, shift clashes, overloads, invalid covers, weekly offs, streaks, allocation, preferences and pending-leave risk. Each finding has a severity, a mandatory/preference/advisory kind, an explanation and a fix.

## Handling change

Every edit, leave approval and assignment change shows a before/after impact first. After a change the manager can:

- **repair**: keep weekly offs and add backups;
- **re-plan the affected week** for co-workers;
- **resolve gap by gap**: pick from ranked backups (cross-pod included), move a weekly off, or acknowledge the gap with a reason.

Publishing is blocked while critical or high issues are open. Changes after publishing bump the version and notify.

## Automation vs human control

**Automated:** routine decisions — weekly offs, in-pod cover, validation and explanations.

**Left to people:** decisions with costs the system can't see — cross-pod borrowing, leave approval, accepting a gap and publishing.

## Architecture

- **Frontend:** React + Vite + Tailwind, with a framework-free engine in `src/services`. The engine is tested in Node by `scripts/engine-check.mjs`.
- **Data:** a repository layer switches between local demo data and a documented REST API, so a Node/Express/MySQL backend can be connected without touching the UI.
