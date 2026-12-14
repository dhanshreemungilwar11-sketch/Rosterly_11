# Rosterly — Workforce Operations & Roster Intelligence

A browser-based roster management tool for an operations team that runs support processes (CS, Abandoned Cart, Retention, NDR, Order Management, Escalations) for many D2C brands. It plans a monthly roster, validates it against every brand's coverage rules, explains each gap, and helps the manager fix it.

> **Live app:** _add your deployment URL_ · **Demo video:** _add link_ · **Approach note:** [APPROACH.md](./APPROACH.md)

---

## Quick start

```bash
npm install
cp .env.example .env    # optional — defaults to local demo data
npm run dev             # http://localhost:5173
npm run test:engine     # scheduling-engine checks in Node (no browser)
npm run build           # production build in dist/
```

Requires Node 18+. Deploys as a static site (Vercel / Netlify). `vercel.json` rewrites all routes to `index.html`.

| Variable | Default | Meaning |
|---|---|---|
| `VITE_DATA_SOURCE` | `mock` | `mock` keeps data in this browser's localStorage. `api` uses the REST backend. |
| `VITE_API_BASE_URL` | `http://localhost:5000/api` | Base URL of the Node.js + Express + MySQL backend. |

**Data persistence is honest.** In `mock` mode the UI labels itself "Local demo data · this browser only". Nothing pretends to be saved to a server. *Settings → Data* or the account menu resets the sample data.

## What to try (about 3 minutes)

1. **Overview**: January 2027 is generated on first load. You'll see coverage, critical conflicts and alerts.
2. **Roster Calendar**: switch between Company / Pod / Brand / Process / Employee views and between Table and Calendar. Click any cell. The editor previews the coverage impact *before* you apply anything.
3. **Coverage & Conflicts**: four critical gaps (Nimbus Sleep escalations, Jan 19–22). Sakshi is on leave and nobody in her pod is trained on ESC. Open one to see the explanation, ranked backups (including cross-pod) and the alternative of moving a weekly off.
4. **Scenario Lab**: the two required demonstrations as guided steps:
   - a single-resource brand owner becomes unavailable → critical gap → explanation → best backups → coverage restored;
   - one of three people on a shared process drops out → the remaining two still meet the minimum of two.
5. **Leave Management**: review a pending request. Each approval mode (approve only / auto-cover / re-plan the week) shows how many gaps would remain.
6. **Publish**: blocked while critical or high issues are open, unless you resolve or acknowledge them with a reason.

---

## Architecture

```
src/
  data/            sample dataset (pods, processes, employees, brands, holidays, leaves)
  services/        scheduling engine — plain JS, no React, runs in Node or a browser
    calendarRules.js       operating calendars, holidays, required staff per day
    availability.js        employee day-status resolution
    resourceAllocator.js   workload, capacity, backup eligibility and ranking
    coverageValidator.js   required vs available per brand-process per day
    rosterEngine.js        generation, auto-cover, repair, scoped regeneration
    conflictDetector.js    every rule check, with severity, kind and explanation
    analysis.js            one-call month analysis + before/after impact diff
    staffing.js            single / split / shared brand classification
  api/             repository layer: mockRepository (localStorage) | httpRepository (REST)
  store/           React context: workspace state, derived analysis, actions
  components/      UI kit, layout, roster grid, gap-resolution workflow
  pages/           one file per route
scripts/engine-check.mjs   Node checks for dataset rules and the two scenarios
```

- **The engine is independent of the UI.** `services/` imports nothing from React. The same functions run in `scripts/engine-check.mjs` and could run unchanged in an Express route.
- **Derived, not stored.** A roster stores only decisions: weekly offs, backup covers, manual overrides and acknowledgements. Each employee-day status is *derived* from leave, overrides, availability, weekly offs and calendars. Approving a leave or changing a brand calendar is reflected everywhere at once, with nothing to keep in sync.
- **Backend-ready.** `api/httpRepository.js` documents the REST contract (`GET /workspace`, `PUT /:collection/:id`, `PUT /rosters/:month`, …). Set `VITE_DATA_SOURCE=api` and the UI talks to it unchanged.

Stack: React 18, Vite, Tailwind CSS v4, React Router, Lucide icons, Recharts. There's no other runtime dependency.

---

## Tell us how you think

### 1. How did you model employees, brands, processes, pods, and their relationships?

```
Pod ──< Employee (role, skills, preferred offs, availability, baseLoad)
Pod ──< Brand ──< BrandProcess (calendar, shift, minStaff, dayMins, seat load)
Employee >──< BrandProcess    via Assignment (allocation %)
Holiday → applies to brands/processes (empty = all)
Leave → employee, type, dates, status
Roster(month) → weeklyOffs, covers, overrides, acknowledged, status/version
```

The key decision is the **BrandProcess**: one brand's instance of one process. It's the unit that needs coverage, so it carries its own operating calendar, shift, minimum staff (with weekday overrides such as "Glowberry CS needs 2 on Mondays") and per-seat load. This allows different rules for different processes within the same brand, which the brief asks for. It also keeps the **brand's operating calendar separate from an employee's working week**: a 365-day process is covered by people who each work six days.

Employees carry `skills` (processes they're trained on, used for backup eligibility), `preferredOffDays`, an `availability` calendar (e.g. a Mon–Fri part-timer) and a `baseLoad` (pod leads spend 45% on supervision). Operating calendars are data, so a new pattern can be added in Settings without code.

### 2. How does your system generate a roster and determine whether it satisfies the required constraints?

Generation (`rosterEngine.generateRoster`) runs per Monday–Sunday week:

1. **Rest already given by the calendar counts.** Sunday for a Mon–Sat-only person is a rest day. Manual WO overrides count too.
2. **Everyone else gets a weekly off chosen by score.** Each candidate day is scored:
   - 1000 if the off keeps every process at minimum;
   - 500 if it opens a gap that an in-pod backup can cover;
   - negative if nobody can cover it.

   Smaller adjustments then apply: +100 for a preferred weekday, penalties for stacking offs in the same pod or among co-assignees, and a heavy penalty if the off would come after more than six consecutive working days. **Coverage always outranks preference.**
3. **Planning order.** Flexible people are planned first and single-resource owners last, so the owners see the final picture. When an owner's off needs a backup, the backup is reserved immediately so later decisions see that person's load.
4. **Fill remaining gaps** with in-pod backups who are trained on the process, working that day, within the daily load limit (130%) and within the shift-span limit (11h).

Validation is separate and never trusts generation. `coverageValidator` computes required vs available for every brand-process × day. `conflictDetector` checks:

- coverage gaps;
- unstaffed processes;
- incompatible shifts (standing, or created by a cover);
- overloaded days;
- covers that became invalid;
- missing weekly offs and over-long streaks;
- over-allocation;
- inactive employees who still hold assignments;
- missed preferences;
- pending leave that would open a gap.

Each result carries a severity, a kind (`constraint` / `preference` / `advisory`), an explanation and a suggested fix.

### 3. How did you handle the difference between single-resource brands and brands with multiple employees?

The engine doesn't special-case either. It reasons per brand-process: *if this person is off, does each of their processes still meet its minimum?*

- **Single-resource brands:** every off opens a gap by construction, so the engine places the off on a day where a backup exists (preference second) and reserves that backup.
- **Teams:** the engine first looks for days where the remaining colleagues still meet the minimum, and spreads offs so co-assignees aren't off together.

`staffing.js` classifies each brand (single, split processes, shared process, or mixed) so the UI can explain *why* a brand behaves the way it does. The brand page shows a process × employee matrix and highlights processes with no spare person.

### 4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?

Every one of that brand's processes operating that day becomes a **critical** gap. The explanation reads like *"The only assigned employee, Rohan Mehta, is on approved leave on a required operating day."* The resolve panel then offers three options:

- **Ranked backups.** Each shows load before → after, same-pod / cross-pod and brand familiarity. Ineligible people are listed with the reason (not trained, on weekly off, would exceed 130%, shift clash).
- **Moving a weekly off** to another day in the week, with the gaps that move would create.
- **Acknowledging the gap** with a reason, which keeps it visible but unblocks publishing.

Approving a leave can also auto-cover from the pod in one step. The Scenario Lab walks through exactly this case.

### 5. How does your system handle conflicting requirements or insufficient staffing?

It never silently produces an invalid roster. If no eligible backup exists, the gap stays and is reported, for example: *"Nimbus Sleep · Escalations, Jan 19–22: nobody in Delta is trained on ESC; cross-pod candidates: Rahul, Varun, Karan."*

- Mandatory constraints (client coverage, weekly off, load and shift limits) are separated from preferences. Preferences only ever produce low-severity items, and the engine reports *why* a preference was missed ("19 Jan would leave Nimbus Sleep CS short").
- In a partial week at the month edge, the engine won't force an uncoverable off. The streak rule places it the following week instead.
- Critical and high issues block publishing until fixed or explicitly acknowledged.

### 6. Which parts of the process did you automate, and which did you leave under human control? Why?

**Automated:** weekly-off planning, in-pod backup cover within limits, validation, explanations, impact previews, and the regeneration modes after leave approval.

**Human-controlled:**

- cross-pod covers (they borrow another lead's people);
- leave approval;
- accepting a gap (needs a reason, often a client conversation);
- publishing;
- manual overrides. These are allowed even when they break a rule, but only after the impact is shown, and the result is flagged.

The line is drawn where a decision has a cost the system can't see: client relationships, another pod's workload, or an employee's circumstances.

### 7. If the company doubled its team and brand count, what would you change?

- Move the engine behind an API (it is already framework-free) and persist rosters in MySQL with a row per decision, not per cell.
- Replace the greedy weekly-off scorer with a small CP-SAT / ILP model. The same constraints and scores become objective terms, with the greedy result as a warm start.
- Analyse incrementally: re-validate only the brand-processes and weeks touched by a change instead of the whole month.
- Add roles and approvals (pod leads approve their pod's roster and leave), plus audit history per roster version.
- Virtualise the roster grid (60+ rows × 31 days) and paginate conflict lists server-side.

### 8. If you had one additional week, what would you improve first?

1. Make the weekly-off solver optimal rather than greedy, and offer 2–3 alternative plans to compare side by side.
2. A real backend (Express + MySQL) with authentication, plus a pod-lead approval workflow and email notifications on published-roster changes.
3. Fair-rotation history across months, so the same person isn't always the Sunday backup or always loses their preferred day.
4. An Excel/Google Sheets export with one sheet per pod, and an iCal feed per employee.

---

## Assumptions

- **Weekly offs.** One per Monday–Sunday week by default (6-day week), configurable per employee and company-wide. In partial weeks at the month edges, a segment shorter than 3 days gets no weekly off.
- **Labour limit.** At most 6 consecutive working days (flagged as medium if exceeded).
- **Workload.** Each process seat has a load (% of a person's day). Temporary backup cover may stretch a day to 130%. A working day may span at most 11 hours from first shift start to last shift end.
- **Public holidays.** A holiday doesn't mean everyone is off: each process's calendar decides. People working a holiday that applies to their process become comp-off eligible.
- **Pending leave.** It doesn't affect the roster until approved, but is flagged if approving it would open a gap.
- **Backups.** Must be trained on the process and already working that day. Nobody is pulled in on their weekly off automatically.
- **Leads and relief staff.** Pod leads and relief associates have no queue assignments and follow the company holiday calendar.
- **Sample data.** Fictional. The month is January 2027 (December 2026 is pre-generated and published).

## Sample dataset

- 32 employees, 5 pods (each with a lead), 6 processes, 20 brands with 51 brand-processes.
- 17 of 20 brands (85%) are run by one dedicated employee. The other three are teams:
  - **Glowberry**: separate processes plus a shared CS queue;
  - **FitFuel**: three people share a CS queue that needs two seats;
  - **Auralite**: three people, one of whom also owns another brand.
- **Calendars:** 365-day, daily with holidays off, Mon–Sat, Mon–Fri, and process-specific mixes within one brand.
- **Leave and holidays:** approved, pending and rejected leave; comp-offs; a regional holiday that applies to only some brands.
- **Deliberate issues for the engine to catch:**
  - an escalations process with no trained backup in its pod;
  - an employee assigned Morning and Evening shifts;
  - an employee allocated at 105%.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run preview` | Serve the build locally |
| `npm run test:engine` | Engine checks: dataset rules, generation, both change scenarios |
