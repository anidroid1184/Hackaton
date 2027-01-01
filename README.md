[Tinku Hackathon](https://hackathon.thetribu.dev/)

# MiTechoRentable · Unified platform for solar operations

Team **RootWave** · TINKU Hackathon 2026 · [Event site](https://hackathon.thetribu.dev/) · [Problem](./docs/problem/problema.md) · [Technical guide](./docs/resources/technical_guide.md) · [Rubric](./docs/resources/rubrica_participantes.md)

> A product ready to run locally with **a single command**. This living copy of the README focuses on **how it works**, **what it requires** and **how to get it running**. The event credits and the original text of the template are at the end, and are versioned in [`README.md.bk`](./README.md.bk). The linked documents are in Spanish.

---

## 1. What does the platform do?

**MiTechoRentable** unifies the operation of 200+ solar projects with inverters from several vendors (Growatt, Huawei, Deye, Hoymiles, SRNE) behind **a single console** with four role-based experiences. The goal is to meet the contracts, detect faults in **under 5 minutes** and eliminate **130+ h/month** of manual work.

### Four roles, one truth

| Role | Landing after login | What it solves |
|---|---|---|
| **Residential customer** (`cliente`) | `/dashboard` | Savings in COP, energy generated, CO₂ avoided, visit schedule, on-demand PDF reports. |
| **TR operations** (`operaciones`) | `/operaciones/dashboard` | Fleet War Room, faults by zone, maintenance schedule, multi-plant comparison, regional analytics, technician management. |
| **Corporate customer** (`corporativo`) | `/corporativo/dashboard` | Solar ROI against the contract target, KPI log (Vo, Io, pf, Hz), tickets with SLA, financial risk. |
| **Field technician** (`tecnico`) | `/tecnico/ruta` | Route of the day, on-site telemetry, electrical health checklist, closing with evidence (local buffer for intermittent connectivity). |

### Product modules

- **A · Intelligence Core (FastAPI):** enriched ingestion with magnitude inference, KPIs, PDF generation and HTTP/WS alerts.
- **B · Mission Control (React SPA):** executive dashboards, War Room and corporate/residential consoles.
- **C · Field Ops (mobile React / PWA):** on-site technician views with idempotent sync.

Details of the architecture, the Supabase ↔ FastAPI contract and the end-to-end flow: [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md).

---

## 2. Architecture in 30 seconds

```
Inverters (Growatt, Huawei, Deye…)
        │
        ▼
Tinku middleware  ──►  FastAPI (uvicorn :8000)       Mock-hub (tsx :4010)
  (polling / vendor     • POST /ingest                  • /stats/*
   APIs)                • GET  /stats, /alerts          • /operations, /corporate, /technician/*
                        • GET  /reports/generate (PDF)  • override panel for the demo
                        │                                    │
                        ▼                                    │
                   Supabase (Postgres + Auth + RLS)          │
                        ▲                                    │
                        │  supabase-js (JWT)                 │
                        ▼                                    │
                 React SPA (Vite :5173) ◄─────────────────────┘
                 Roles: cliente · operaciones · corporativo · tecnico
```

- **Supabase = identity + data + RLS.** Login/refresh/JWT/Realtime live here, never in FastAPI.
- **FastAPI = isolated calculator.** It validates Supabase's JWT and does not reimplement auth.
- **Mock-hub = optional, for the demo/pitch.** It exposes synthetic stats and has a panel with sliders to "manipulate data live" without reloading the frontends.

---

## 3. Requirements

### Required tools

| Tool | Minimum version | What for |
|---|---|---|
| **Python** | 3.13 | FastAPI backend (managed by `uv`). |
| **[uv](https://docs.astral.sh/uv/)** | 0.5+ | Python manager and `manage.py` orchestrator. |
| **Node.js** | 22 LTS | Vite frontend and mock-hub. |
| **pnpm** | 10+ | Package manager of the frontend and mock-hub. |
| **[Supabase CLI](https://supabase.com/docs/guides/cli)** | 2.0+ | Local Postgres + Auth (`supabase start`). |
| **Docker Desktop / Engine** | running | Required by the Supabase CLI to start local Postgres. |
| **bash + curl** | — | `scripts/demo_smoke.sh`. |

### Environment variables

1. Copy the template: `cp .env.example .env` (root of the repo — Vite reads it through `envDir` from `frontend/vite.config.ts`).
2. Replace the `change-me` placeholders with real passwords for the 4 demo users (`VITE_*_MOCK_PASSWORD`).
3. After `supabase start`, run `supabase status` and copy `API URL` and `anon key` to `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` and `SUPABASE_URL` / `SUPABASE_JWT_SECRET`.

Full matrix of variables, consumers and defaults: [`docs/ENVIRONMENT.md`](./docs/ENVIRONMENT.md).

### Data source

- **`DATA_SOURCE=mock`** (default): local snapshots + mock-hub. Ideal for demo/offline.
- **`DATA_SOURCE=live`**: requires `TINKU_BASE_URL` + `TINKU_API_KEY` (provided by the hackathon staff).

---

## 4. How to get it running

### 4.1. Demo in 2 commands (happy path)

```bash
supabase start          # only once; starts local Postgres + Auth
./scripts/demo_smoke.sh # applies migrations + seed + starts everything + checks the logins
```

The script:

1. Starts local Supabase if it is not running.
2. `supabase db reset` → applies [`supabase/migrations/*`](./supabase/migrations/) and [`supabase/seed.sql`](./supabase/seed.sql).
3. Runs [`scripts/seed_demo_users.py`](./scripts/seed_demo_users.py), which creates the 4 demo users (idempotent).
4. Starts **backend (8000) + frontend (5173) + mock-hub (4010)** in the background with `uv run manage.py runserver --simulate`.
5. Sends `POST /auth/v1/token?grant_type=password` with each role — exit 0 ⇒ the 4 logins answered **HTTP 200**.

When it finishes, open **http://127.0.0.1:5173** and sign in with any of the demo users (see §4.4). To stop the stack:

```bash
kill $(cat /tmp/demo_smoke_runserver.pid)
```

### 4.2. Manual start (development)

From the root of the repo:

| Goal | Command |
|---|---|
| **Full stack** (API + UI) | `uv run manage.py runserver` |
| **Full stack + mock-hub** (recommended for the demo) | `uv run manage.py runserver --simulate` |
| FastAPI only (`/health`, `/me`, `/stats`, `/reports/generate`…) | `uv run manage.py backend` → http://127.0.0.1:8000 |
| Vite only (React) | `uv run manage.py frontend` → http://localhost:5173 |
| Dedicated mock-hub | `pnpm --dir mock-hub run mock-hub` → http://127.0.0.1:4010 |
| Supabase (Auth + DB) | `supabase start` · status: `supabase status` · reset: `supabase db reset` |
| Custom mock-hub port | `uv run manage.py runserver --simulate --mock-hub-port 4510` |

> `--simulate` automatically injects `VITE_STATS_BASE_URL=http://127.0.0.1:<port>` (mock-hub) and `VITE_REPORTS_BASE_URL=http://127.0.0.1:8000` (PDF backend) into the Vite process.

### 4.3. Default ports

| Service | URL | Healthcheck |
|---|---|---|
| Frontend (Vite) | http://localhost:5173 | `/` |
| Backend (FastAPI) | http://127.0.0.1:8000 | `/health` |
| Mock-hub | http://127.0.0.1:4010 | `/health` |
| Supabase (Kong) | http://127.0.0.1:54321 | `/auth/v1/health` |
| Supabase Studio | http://127.0.0.1:54323 | web panel |

### 4.4. Demo users (4 real roles in local Supabase)

| App role | DB role (`profiles.role`) | Org (`slug`) | Email (`VITE_*_MOCK_EMAIL`) | Entry |
|---|---|---|---|---|
| `cliente` | `client` | `default` | `cliente@solarpulse.local` | `/dashboard` |
| `operaciones` | `operations` | `tr-demo` | `ops@techorentable.local` | `/operaciones/dashboard` |
| `corporativo` | `corporate` | `tr-demo` | `corp@techorentable.local` | `/corporativo/dashboard` |
| `tecnico` | `technician` | `tr-demo` | `tech@techorentable.local` | `/tecnico/ruta` |

> The passwords live only in your local `.env` (not committed). `scripts/seed_demo_users.py` is idempotent: running it again updates hashes, role and organization without duplicating rows.

### 4.5. Manipulate data live during the pitch

With the stack up, open **http://127.0.0.1:4010/** (preferably in incognito mode). It is an HTML panel with sliders and selects that turns on a server-side `overrideState`: any request to the mock-hub takes the values of the panel instead of its query params, and the 4 signed-in frontends reflect the changes **without reloading**.

It can be scripted from the terminal:

```bash
curl -X POST http://127.0.0.1:4010/sim/params \
  -H 'Content-Type: application/json' \
  -d '{"enabled":true,"params":{"scenario":"stress","faultMode":"degraded"}}'

curl -X POST http://127.0.0.1:4010/sim/params/reset   # back to the baseline
```

More details: [`mock-hub/README.md`](./mock-hub/README.md#panel-de-control-override-pitchdemo).

---

## 5. Repo structure

```
tinku_team_root_wave/
├── backend/            # FastAPI (Python 3.13) — ingest, stats, reports, mvp
│   ├── main.py         # FastAPI app + CORS + routers
│   ├── routers/        # ingest.py · stats.py · mvp.py · reports.py
│   ├── domain/         # magnitude inference, stats, PDF templates
│   ├── providers/      # Deye/Huawei/Growatt (mock + live Tinku)
│   ├── persistence/    # Supabase REST + stats_repo
│   └── tests/          # unit + integration + real snapshots
├── frontend/           # React 19 + Vite 8 + TS + Tailwind v4
│   ├── src/pages/      # 28 views (residential/operations/corporate/technician)
│   ├── src/components/ # AppShell, charts, shared, role-specific
│   ├── src/lib/        # API clients, Chart.js theming, fallbacks
│   └── src/auth/       # ProtectedRoute + ThemeContext
├── mock-hub/           # Node tsx — synthetic stats + override panel
├── supabase/
│   ├── migrations/     # 4 P0 migrations (organizations/profiles/RLS/seed roles)
│   └── seed.sql        # startup data
├── scripts/
│   ├── demo_smoke.sh   # bootstrap + login smoke test of the 4 roles
│   └── seed_demo_users.py  # creates demo users in local Supabase (idempotent)
├── docs/               # ARCHITECTURE · API_SPEC · ENVIRONMENT · REPORTS_PDF · …
├── manage.py           # orchestrator (backend + frontend + mock-hub)
├── pyproject.toml      # ruff + mypy + bandit + uv workspace
└── .env.example        # variable template (VITE_*, SUPABASE_*, TINKU_*)
```

In-depth documentation by topic:

- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — Supabase-first modular monolith, end-to-end flow.
- [`docs/API_SPEC.yml`](./docs/API_SPEC.yml) — FastAPI's OpenAPI.
- [`docs/DATABASE.md`](./docs/DATABASE.md) — Postgres schema + RLS.
- [`docs/MOCK_DATA.md`](./docs/MOCK_DATA.md) — mock-hub contracts.
- [`docs/REPORTS_PDF.md`](./docs/REPORTS_PDF.md) — PDF generation pipeline.
- [`docs/USER_FLOWS.md`](./docs/USER_FLOWS.md) — flows by role.
- [`docs/TEST.md`](./docs/TEST.md) — testing strategy.

---

## 6. Verification and quality

### Backend

```bash
cd backend
uv run pytest                       # 80+ tests (unit + integration + E2E snapshot)
uv run ruff check .                 # lint
uv run mypy .                       # type check
```

### Frontend

```bash
cd frontend
pnpm install
pnpm exec tsc --noEmit              # type check
pnpm exec eslint . --max-warnings=0 # lint
pnpm test                           # vitest (58 tests)
pnpm run build                      # production build
```

### End-to-end smoke test

```bash
./scripts/demo_smoke.sh             # checks login HTTP 200 for the 4 roles
```

---

## 7. Deploy (MVP)

- **Frontend:** static (`pnpm run build` → `dist/`). Serve it from any CDN.
- **FastAPI:** one container; requires `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (server only), `SUPABASE_JWT_SECRET`, `INGEST_API_KEY`.
- **Supabase:** cloud project with the migrations in `supabase/migrations/` applied.
- **Ingestion:** Tinku middleware (or your own cron) that sends `POST /ingest` with `X-Ingest-Key`.

Details in [`docs/ARCHITECTURE.md#despliegue-mvp`](./docs/ARCHITECTURE.md).

---

## 8. Quick troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `supabase start` hangs | Docker is not running | Start Docker Desktop / `systemctl start docker`. |
| Login returns `invalid_credentials` | Outdated passwords in `.env` | `uv run python scripts/seed_demo_users.py` re-seeds in place. |
| The frontend does not see mock-hub data | `VITE_STATS_BASE_URL` is not set | Run with `--simulate` or export the variable. |
| The `/reports/generate` PDF returns 404 | The mock-hub does not implement reports | The backend must be up on `:8000`; check `VITE_REPORTS_BASE_URL`. |
| Port 4010 in use | A previous mock-hub is still running | `--mock-hub-port 4510` or `kill $(lsof -ti:4010)`. |
| Invalid JWT in FastAPI | `SUPABASE_JWT_SECRET` does not match | Copy it from `supabase status` to `.env` and restart the backend. |

---

## 9. License

Distributed under **MIT** (see [`LICENSE`](./LICENSE)). During the hackathon the repository is private; when it ends it becomes public so that the community can learn from, reuse and build on what we made. 🌱

---

## 10. Event credits

**TINKU Hackathon 2026** · 18 hours · organized by [The Tribu](https://thetribu.dev) and the [Universidad Cooperativa de Colombia](https://www.ucc.edu.co) (Cartago campus), with [Techos Rentables](https://techosrentables.com), [Celsia Internet](https://www.celsiainternet.com/), [Cursor](https://cursor.com) and [MiniMax](https://www.minimax.io/).

**Partners:** [Persano](https://www.instagram.com/persano.co) · [Flavors](https://www.instagram.com/coffe_flavors) · [La 7 Incluyente](https://www.instagram.com/la7incluyentegf) · [Vinola](https://www.instagram.com/vinolabar/).

**Team RootWave:** Juan Sebastian Valencia Londoño · Isabel Allssia Palacio Parra · Santiago Vera Loaiza.

The full text of the original hackathon template (welcome, finish line, principles, suggested steps) is kept in [`README.md.bk`](./README.md.bk).

---

Made with 💛 by **[TINKU Hackathon 2026](https://hackathon.thetribu.dev/)**.
