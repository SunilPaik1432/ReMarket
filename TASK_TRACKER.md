# Verification record · 30 December 2026 IST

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
- [x] Local documentation and review materials. No public remote configured.
- [ ] Applicant publication, narrated video, signed-out link verification and submission.

CI is configured but has not run on GitHub. Commands and demo accounts are in README.md. See SUBMISSION_CHECKLIST.md for requirement mapping.
