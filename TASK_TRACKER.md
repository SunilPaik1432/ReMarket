# Verification record · 30 December 2026 IST

## Resale catalogue verification

Local catalogue verification passed 72 PostgreSQL backend tests with 93% statement coverage (459/495), ten Chromium journeys, Ruff, dependency checks, ESLint, TypeScript and the Next.js production build. All 128 served images matched the project files. Chromium opened all 64 detail pages at 375 px and verified the gallery, category, city and price filters at 375, 768 and 1320 px. Repeating the seed preserved all user, listing and image rows. The upgrade preserved the original 24 files and the checksum of account records, original listing IDs and states, offers, messages, conversations, favourites and reports.

## Earlier acceptance audit

The [GitHub Actions run](https://github.com/SunilPaik1432/ReMarket/actions/runs/52649026058) for application commit 813962c passed 71 backend tests in 7.05 seconds with 97% statement coverage (423/436, excluding migrations and tests) and 10 Chromium journeys in 17.1 seconds. It also passed fresh Compose startup, Ruff, dependency checks, ESLint, TypeScript and the Next.js production build. See [the detailed matrix](ACCEPTANCE_AUDIT.md) for live HTTP, WebSocket, SQL, UI and persistence results. Prior counts below describe earlier builds.

## Original verification

- [x] Git root and free host ports verified. Existing PostgreSQL port 5432 untouched.
- [x] Data model, migration, sessions, catalog, transaction rules, conversations, favourites and moderation.
- [x] Demo accounts, 24 bundled photos, responsive web app and CI.
- [x] Fresh isolated Compose project remarket_verify built successfully with a new network and volumes. Database, API and web reported healthy.
- [x] Installed API container ran Ruff check, formatting check on 11 files and pip check. All passed.
- [x] PostgreSQL 16 with Python 3.12.16. Pytest completed 66 tests in 28.93 seconds, all passed. Coverage measured 408 of 421 executable statements, reported 97%. Excludes migrations and tests. Test schema and upload directory isolated.
- [x] Acceptance vs acceptance, bid vs acceptance and bid vs direct sale used separate PostgreSQL connections synchronized before locking. Rollback, privacy and WebSocket checks passed.
- [x] Web lint, TypeScript and Next.js webpack production build passed. Reviewed Chromium screenshots at 1320×930 and 375×812.
- [x] Playwright Chromium completed 6 of 6 journeys in 17.6 seconds against Compose. Direct sale, buyer filtering and saving, acceptance, live chat with reload, admin hide and mobile layout.
- [x] Corrected Alembic import path, typed loading state and bodyless DELETE guard during verification. Browser acceptance test now waits for the committed outgoing bid before the seller opens the dashboard.
- [x] Published the original history to [ReMarket](https://github.com/SunilPaik1432/ReMarket) on 30 December 2026 at 05:14 IST (29 December 23:44 UTC). Anonymous HTTP 200 and README rendering confirmed.
- [ ] Applicant recording, signed-out video verification and submission.

## Final review

Checked authentication, offer ownership, private threads, WebSocket origin and membership, image handling, reported-item moderation and transaction locking. Unknown accounts previously skipped password verification. Commit b04f5c0 adds a dummy Argon2 check and a regression test for the error response, absence of a session cookie and use of verification on both paths. The local focused run passed 19 tests and Ruff checks with the existing image and a read-only source mount.

[GitHub Actions](https://github.com/SunilPaik1432/ReMarket/actions/runs/52639350326) passed on b04f5c0 from a clean checkout. Production Compose startup, Ruff, pip check, lint and TypeScript passed. PostgreSQL tests passed 67/67 in 5.78 seconds with 97% statement coverage (409/422). Chromium passed 6/6 in 8.2 seconds. GitHub reported automatic Node 24 execution for the two v4 JavaScript actions targeting Node 20.

Reviewed the documented environment, seed accounts and reviewer startup. The running local catalog contained 22 available, one reserved and one sold item. No real credentials were identified in the tracked files or reachable Git history by pattern scan and review of credential defaults. Public credentials are local demo data. A scan cannot rule out every secret.

Optional deployment stopped at feasibility review. [Render Free](https://render.com/docs/free) has no persistent web disks and expires PostgreSQL after 30 days. No separate authorized free persistent database and image store were available. No cloud service was created.

## Local handoff · 30 December 2026

Only the API was rebuilt from verified commit 2a03d1f. The running authentication file matched Git after line ending normalization. The database and web container IDs stayed unchanged. The data dump excluding sessions and the checksums of all 24 photos matched before and after. All services reported healthy.

Chromium confirmed five demo logins, the buyer's live DSLR thread, two pending seller offers, the admin report queue and HTTP 403 on reports for all four non-admin accounts. Desktop and mobile screenshots were reviewed. No UI changes were needed. The [verified CI run](https://github.com/SunilPaik1432/ReMarket/actions/runs/52639853886) covers the unchanged application.

[Supabase Free](https://supabase.com/pricing) offers hosted PostgreSQL and object storage, but no authenticated project was available for this assignment and the API currently writes to a local volume. [Neon Free](https://neon.com/pricing) can provide PostgreSQL but does not provide the mounted image volume this app uses. No authorized combination of free services was available for a secure deployment.
