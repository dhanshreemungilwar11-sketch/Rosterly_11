# Rosterly — Workforce Operations & Roster Intelligence

Rosterly is a workforce management and roster scheduling platform for operations teams that run support processes (Customer Support, Abandoned Cart, Retention, NDR, Order Management, Escalations) for many D2C brands.

It plans a monthly roster, checks it against every brand's coverage rules, explains each staffing gap and suggests the best backup employees to fix it.

**🔗 Live demo: [extraordinary-mermaid-1dcc6e.netlify.app](https://extraordinary-mermaid-1dcc6e.netlify.app)**

No installation needed: open the link to try the app in your browser.

---

## Features

- **Overview dashboard**: roster coverage, critical conflicts, pending leave, upcoming holidays and recent activity.
- **Roster calendar**: company, pod, brand, process and employee views, with a cell editor that previews coverage impact before a change is applied.
- **Coverage & conflicts**: gaps graded critical / high / medium / low, each with a plain-language explanation, ranked backups (including cross-pod) and weekly-off alternatives.
- **Leave management**: three approval modes: approve only, approve with auto-cover, or approve and re-plan the week.
- **Scenario Lab**: simulate an employee becoming unavailable and compare coverage before and after.
- **Resource allocation**: assignments, allocation percentages, over-allocation and unassigned processes.
- **Brands, pods, processes, holidays and team** management.
- **Reports**: coverage, utilisation, pod workload, conflicts and leave statistics (Recharts).
- **Publishing rules**: a roster can't be published while critical or high issues are open, unless each one is resolved or acknowledged with a reason.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, React Router, Tailwind CSS v4, Recharts |
| Scheduling engine | Plain JavaScript (`rosterly/src/services`), runs in the browser and in Node |
| Backend | Node.js, Express 5 |
| Database | MySQL-compatible (MySQL 8, MariaDB, TiDB Cloud) with Prisma 7 ORM |
| Security | JWT, bcrypt, Zod validation, Helmet, CORS |

---

## Repository structure

```
Rosterly_11/
├── rosterly/                 React frontend
│   ├── src/
│   │   ├── services/         scheduling engine (generation, coverage, conflicts, allocation)
│   │   ├── data/             sample dataset (pods, processes, employees, brands, holidays, leaves)
│   │   ├── api/              data layer: local demo data or REST backend
│   │   ├── store/            app state and actions
│   │   ├── components/       UI kit, layout, roster grid, gap resolution
│   │   └── pages/            one file per route
│   ├── scripts/engine-check.mjs
│   └── README.md             detailed frontend guide
│
└── backend/                  Node.js + Express API
    ├── prisma/
    │   ├── schema.prisma     database schema (25 tables)
    │   └── migrations/       SQL migrations
    ├── scripts/migrate-offline.js
    └── src/
        ├── config/           environment and database connection
        ├── controllers/      request handlers
        ├── services/         business logic (rosters, leave, analytics, auth…)
        ├── repositories/     database access and mapping
        ├── validators/       Zod request schemas
        ├── middleware/       auth, validation, error handling
        ├── engine/           bridge to the frontend scheduling engine
        └── server.js         server entry point
```

---

## Getting started

### Prerequisites

- Node.js 20.19 or newer
- A MySQL-compatible database (only needed for the backend)

### Frontend

To run it on your own machine instead of using the live demo:

```bash
cd rosterly
npm install
cp .env.example .env      # optional, defaults to local demo data
npm run dev               # http://localhost:5173
```

Other commands:

```bash
npm run test:engine       # scheduling-engine checks in Node
npm run build             # production build in dist/
```

| Variable | Default | Meaning |
|---|---|---|
| `VITE_DATA_SOURCE` | `mock` | `mock` keeps data in the browser. `api` uses the backend. |
| `VITE_API_BASE_URL` | `http://localhost:5000/api` | Backend base URL. |

### Backend

```bash
cd backend
cp .env.example .env      # fill in the values below
npm install               # also generates the Prisma client
npx prisma migrate deploy # creates the database tables
npm start                 # http://localhost:5000
```

Check it's running: `GET http://localhost:5000/api/health`.

| Variable | Description |
|---|---|
| `DATABASE_URL` | `mysql://USER:PASSWORD@HOST:PORT/DATABASE` |
| `JWT_SECRET` | Random string, at least 32 characters |
| `JWT_EXPIRES_IN` | Token lifetime, e.g. `8h` |
| `CORS_ORIGINS` | Comma-separated frontend URLs allowed to call the API, e.g. `https://extraordinary-mermaid-1dcc6e.netlify.app` |
| `PORT` | Server port (default `5000`) |
| `NODE_ENV` | `development` or `production` (production enables TLS for the database) |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME` | Default administrator account |

---

## Database

The schema is normalised around the app's data model:

- **Organisation**: pods, employees, employee skills, brands, processes, brand processes, assignments
- **Calendars**: operating calendars, shifts, holidays (brand- and process-specific)
- **Leave**: leave requests with approval history
- **Rosters**: one roster per month, with weekly offs, backup covers, manual overrides, acknowledgements and a revision history
- **Accounts & audit**: users (Admin / Manager / Employee roles), revoked tokens, notifications with per-user read state, activity log, application settings

---

## Deployment

**Frontend**: live on Netlify at https://extraordinary-mermaid-1dcc6e.netlify.app. Deploy `rosterly/` as a static site (Netlify or Vercel). `vercel.json` routes every path to `index.html`.

**Backend** (e.g. Render Web Service):

| Setting | Value |
|---|---|
| Root Directory | `backend` |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |

Set the environment variables above in the host's dashboard, with `CORS_ORIGINS=https://extraordinary-mermaid-1dcc6e.netlify.app` so the live frontend can call the API. With `NODE_ENV=production`, the database connection uses TLS, which TiDB Cloud and most hosted MySQL providers require.

---

## Project status

- ✅ Frontend: complete and live at https://extraordinary-mermaid-1dcc6e.netlify.app (runs on built-in demo data)
- ✅ Scheduling engine: generation, coverage validation, conflict detection, backup ranking
- ✅ Database schema and migration
- ✅ Backend services: rosters, leave, allocation, analytics, scenarios, authentication
- 🚧 Backend API routes: in progress (the server currently exposes the health check)
- 🚧 Connecting the frontend to the backend (`VITE_DATA_SOURCE=api`)
