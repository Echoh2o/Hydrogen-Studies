# CLAUDE.md — Hydrogen Studies

Rules of engagement (from docs/PLAN.md §2 — Josh's standing decisions; do not relitigate in-session):

- Generation stays off: `GENERATION_ENABLED=false` unless Josh flips it; if on, drafts only.
- Content-destructive ops (merge, 301, 410, noindex, sitemap removal) run only after a report and Josh's approval of the exact URL list.
- Every crawler gets the same HTML as a browser. No user-agent branching that changes content. (The bot-SSR prerender and UA allowlist were deleted 2026-11-03; `isBot` only scopes the crawler rate limiter.)
- Product/sponsor bridges render only on pages whose primary topic is in the PLAN.md Appendix E allowlist. Never on disease pages.
- Abstracts: show ≤300-character excerpt + link to PubMed/DOI. Never republish full abstracts (publisher copyright). Our summary is ours.
- Every link to echowater.com carries `utm_source=hydrogenstudies&utm_medium=referral&utm_campaign=<page_type>&utm_content=<slug>`.
- Every indexable page shows: funding disclosure, author or reviewer, last-reviewed date.
- Empty fields never render; no placeholder strings (`__no_content__`) reach HTML.
- Study URLs use the permanent ID (PMID/DOI-derived); never regenerate slugs.
- SSR migration covers public routes only; `/admin` and pipeline tooling stay on the SPA.
- Schema only for what's visible on the page. No FAQPage without a visible FAQ, no reviewedBy without a named reviewer.

## Project facts

- Deploys: Railway auto-deploys `hydrogen-studies` (default branch). Schema is owned by boot migrations (`server/migrations/` + `_migrations` table); `drizzle-kit push` is BANNED in prod (drops the runtime-managed `search_vector`). Migrations are boot-fatal — dedupe-first, idempotent, registered in `server/app.ts`.
- Tests: vitest, mocked-db unit convention (no integration DB except the PGlite specs); E2E in CI is `continue-on-error` with 4 known fixture failures + 1 flaky sitemap test — compare failure lists against the base branch before blaming a PR.
- The growth roadmap is `docs/PLAN.md` — work it top to bottom; "report first" items produce a report for Josh before anything destructive runs.
- Echo-wide rules that bind this site too: hydrogenstudies.com stays non-commercial (no CTAs or lead capture beyond the allowlisted bridges), FTC-safe "studied for" framing with no medical claims, and never cite Tyler LeBaron.

## What it is and stack

hydrogenstudies.com: a research library and SEO/content site for molecular-hydrogen studies (PubMed/DOI imports, study pages, blog, living reviews, evidence hubs, an admin CMS and an MCP server). GitHub `Echoh2o/Hydrogen-Studies`, default branch `hydrogen-studies`.
- `server/`: Express + TypeScript API, admin and pipelines (`app.ts` wires routes and boot migrations; `routes/`, `services/`, `mcp/`, `scripts/`, `migrations/`). Tests live in `server/__tests__/`.
- `client/src/`: Vite + React SPA (admin and legacy public pages). `web/`: Next.js "front door" serving the SSR'd public routes, reading page data from Express.
- `shared/`: Drizzle schema (`schema.ts`, `schema-hydrogen-fields.ts`) and logic shared by all three. Postgres via `pg` + drizzle-orm.
- Node 22 (`.nvmrc`, `engines`). npm with `package-lock.json`. `.replit`/`.replitdeploy` are leftovers; Railway is the host.

## Commands

```sh
npm ci                 # .npmrc/CI skip onnxruntime's CUDA download (ONNXRUNTIME_NODE_INSTALL_CUDA=skip)
npm run dev            # Express + Vite on :5000 (needs DATABASE_URL to a Postgres)
npm run dev:web        # Next.js front door on :3001
npm run check          # tsc (noEmit). CI gate
npm test               # vitest run: projects server / client / client-dom. No DB, ~20 s. CI gate (with coverage floor)
npm run test:coverage  # CI adds --coverage.thresholds lines=8 statements=8 functions=6 branches=3
npx eslint server client/src   # CI step is continue-on-error: ~186 errors (no-floating-promises) pre-exist
npm run build && npm run build:web   # CI builds both
npm run test:e2e       # Playwright; needs a seeded Postgres (CI: db:push + db:seed on a throwaway DB)
```

`npm run db:push` is for a throwaway local/CI database only. **Never run it against prod.** Scripts under
`server/scripts/` and `scripts/` mostly write to the database or call PubMed/LLM APIs, so read them before running.

## Deploy

Railway, two services configured in the Railway UI (see `RAILWAY.md`; `railway.toml` is gone): `Hydrogen-Studies` (Nixpacks,
`npm run build`, `node start-production.js`, `/health`) and `web` (Railpack, `npm run build:web`, `npm run start:web`,
`/web_health`, watch paths `web/**`, `shared/**`, …). `start-production.js`'s comment about a `db:push` pre-deploy is stale:
there is no pre-deploy command, and the boot migrations own the schema.

## Env vars (names only; see `.env.example`)

`DATABASE_URL`, `SESSION_SECRET` (>=32 chars in production), `ALLOWED_ORIGINS`, `ADMIN_USER_IDS`, `ANTHROPIC_API_KEY`,
`OPENAI_API_KEY`, `XAI_API_KEY`, `PUBMED_API_KEY`, `SENDGRID_API_KEY`, `SENTRY_DSN`, `VITE_SENTRY_DSN`, `VITE_GA_MEASUREMENT_ID`,
`GSC_CLIENT_ID/SECRET`, `GA4_CLIENT_ID/SECRET`, `GA4_PROPERTY_ID`, `SHOPIFY_APP_SECRET` (App Proxy HMAC), `S3_*`, `GENERATION_ENABLED`.
`web` also needs `EXPRESS_ORIGIN` and `PAGE_DATA_KEY` (same value on both services). `E2E_PROXY_BYPASS` and
`E2E_DISABLE_RATE_LIMIT` are CI-only and must never be set in a deployed environment.

## Guardrails

CI (`.github/workflows/ci.yml`, on push to `hydrogen-studies` and on PRs) gates on tsc, build and vitest. Lint, `npm audit`
and E2E are non-blocking. There is no pre-commit framework; the only local hook is the global gitleaks template hook.
`reports/` holds dated audit output and rollback SQL from content operations. Keep writing a backup or rollback there
before any bulk content change.
