# ReMarket acceptance audit

Run date 30 December 2026 IST. A fresh Compose project named remarket_acceptance used separate database and image volumes on localhost ports 3032 and 8032. The original app uses 3030 and 8030. No public deployment or submission was attempted.

The [GitHub Actions run](https://github.com/SunilPaik1432/ReMarket/actions/runs/52649026058) for application commit 813962c passed 71 backend tests in 7.05 seconds with 97% statement coverage (423/436, excluding migrations and tests) and 10 Chromium journeys in 17.1 seconds. It also passed fresh Compose startup, Ruff, dependency checks, ESLint, TypeScript and the Next.js production build. The first remote run exposed a search race. The corrected gallery and search journey passed three consecutive local repetitions before the final remote run.

## Marketplace Upgrade Verification (30 December 2026)

- **Backend:** `ruff check .`, `ruff format --check .`, `pip check`, and `pytest -q --cov --cov-report=term-missing` passed **82/82 tests** in 135.27s (`94%` total statement coverage across `api/`; `auth.py` 98%, `main.py` 98%, `catalog.py` 96%, `chat.py` 96%, `offers.py` 96%, `users.py` 94%, `db.py` 100%).
- **Frontend & Dependencies:** `eslint app tests`, `tsc --noEmit`, and `npm audit --omit=dev --audit-level=high` (0 vulnerabilities) all passed.
- **Playwright E2E (isolated `remarket_e2e` Compose stack):** **13/13 Chromium tests** passed in 44.1s. Critical 9-test cross-browser suite (with binaries installed on D: drive) passed **7/9 on Firefox** and **6/9 on WebKit** (remaining failures were Windows `localhost` cold-start timeouts). Physical mobile device testing was not performed directly; private-LAN instructions (`http://192.168.1.6:3030`) are documented in `README.md`.
- **Browser Inspection (`http://localhost:3030`):** Verified desktop (`1320×930`), tablet (`768×1024`), and mobile (`375×812`) with 0 console errors, 0 failed network requests, and 0 horizontal page overflow.

## Earlier acceptance audit

- Chromium browser contexts separated accounts. The Playwright suites in web/tests drive the production client. The full backend suite uses an isolated PostgreSQL schema, temporary uploads and independent connections for races.
- A separate live HTTP and WebSocket audit ran inside the isolated API container against its Uvicorn listener and queried PostgreSQL directly. Service tests, browser tests and supplementary observations are reported separately.
- The initial local browser run passed eight of nine scenarios. Chromium stayed marked Live after going offline. The final suite adds a tenth scenario for negotiation and sale.
- Scope covers Chromium with a keyboard and responsive viewport emulation. Real-device touch behaviour, other browser engines, screen-reader certification and exhaustive penetration testing were not tested.

## Recorded checks

| Scenario | Expected | Observed | Verdict |
| --- | --- | --- | --- |
| Register and authenticate | Persist across reload, reject duplicates and bad passwords, invalidate logout | New account reached Profile after reload. Duplicate and invalid credentials showed errors. Logout invalidated the token. | PASS |
| Session expiry | Reject HTTP and revoke open socket | PostgreSQL expiry update for a test account resulted in HTTP 401 and WebSocket close 1008. Removing browser cookies redirected to login on the next private request. | PASS |
| Upload, gallery and ownership | Two previews, switch images, save edits, owner only | Switched between two decoded photos. The direct-sale journey edited price. Other accounts were denied edit, delete and sale. | PASS |
| Seller deletion | Confirm, disappear publicly, preserve private history | Cancellation retained the listing. Confirmation removed it. Backend checks covered photo 404, favourites, pending closure, read-only history, reservation and sale. | PASS |
| Discovery and favourites | Narrow by text, category, city and inclusive price, clear, save and unsave | Furniture plus Kochi and both price bounds at 4250 survived a new title search. Clear restored 12 results. Favourites toggled. | PASS |
| Bid validation | Refuse self, invalid and duplicate pending bids | Real HTTP responses included 403, 422 and 409. | PASS |
| Concurrent bids and decisions | Two pending bids, one winner | Live listing 25 received two pending bids. Competing decisions returned 200 and 409. SQL showed one ACCEPTED and one CLOSED before and after sale. New and repeated operations returned 409. | PASS |
| Bid during sale or reservation | No pending bids after the transition | Both live bids committed before the competing transition. Listing 26 ended SOLD with two CLOSED bids. Listing 27 was RESERVED with one ACCEPTED and one CLOSED. Later bids were refused. | PASS |
| Rollback and uniqueness | No partial state on failure | test_rollback raised an exception inside the transaction and observed AVAILABLE and PENDING. test_unique_winner confirmed the database constraint. The rollback uses fault injection with real PostgreSQL. | PASS |
| Privacy and moderation | Only parties can view conversations and offers. Only admins can hide a reported item. | Stranger reads and writes returned 404, socket upgrade returned 403 and offers excluded private bids. Admin isolation tested separately. Buyer report reached admin, hiding removed public and direct access. | PASS |
| Validation and safety | Reject malformed photos, invalid fields, cross-origin writes and excessive login requests | A fake JPEG containing SVG returned 422, a 5,000,001-byte upload returned 413 and login request 16 returned 429. Script-like listing text rendered literally. Session flags, CSRF and input validation were checked. | PASS |
| Offer lifecycle in browser | A second click must not create a second bid. Rejection allows a revised bid. Sale is visible to both parties. | Chromium double-click generated one POST. Rejected, revised, accepted and sold states appeared on reload. Checked the sold badge in detail, inventory, results, favourites and both offer lists. | PASS |
| Live delivery and recovery | Receive in separate sessions, reload and resume after disconnection without duplicates | Two-way chat persisted after reload. A message sent while the buyer was offline was absent until reconnection. The buyer then saw exactly two messages and the latest preview. | PASS |
| Navigation and layout | Working forms and links, no page overflow or missing image data | The read-only client pass on localhost:3030 checked 18 screen states at each of 1320×930, 768×1024 and 375×812. No horizontal page overflow, image decode failures or missing basic form labels in the final pass. | PASS |
| Usability and errors | Keyboard access, clear loading, empty and feedback states | Tab reached the logo and search, Enter ran search, and Next/Previous worked. Saw loading with a delayed response, empty results, validation errors and success feedback. Checked deletion cancel and confirm, offer decisions, sale and hide confirmations. | PASS |
| Runtime diagnostics | No unexpected failures during normal browsing | The final 54-view pass recorded no console errors or warnings, page exceptions, failed requests or HTTP errors. Deliberate rejection and offline tests ran separately. | PASS |
| Reviewer setup and access | Fresh install, repeatable demo, five valid accounts | Compose created new volumes and all services became healthy. The demo seed ran twice in the backend test. All five documented accounts signed in through Chromium. Anonymous GitHub access and workflow results were checked separately. | PASS |
| Restart persistence | No lost records, photos or chat | Stopped and started the isolated stack without a rebuild. Database dump including sessions and 46 stored files matched. A test message remained, an uploaded image returned HTTP 200 and SQL found no duplicate winners or pending bids for closed listings. | PASS |
| Source and credential review | No live credentials in tracked content | Pattern scan of the code history flagged a newly added password literal. Review confirmed it belongs to disposable accounts created in the Playwright suite. The other documented passwords are local demo values. A pattern scan cannot exclude all possible secrets. | PASS |
| Other browsers and devices | Cross-browser and physical-device coverage | Only Chromium viewport emulation was exercised. | NOT TESTED |
| Formal accessibility and exhaustive security assessment | Independent conformance and adversarial testing | Basic keyboard, labels, rendering and targeted security checks only. | NOT TESTED |

## Corrections and retained data

- The first remote run caught a transition that the local browser run missed. After a filter update, the search box was remounted even when the search term had not changed. The browser submitted an empty query. The field now keeps its identity through filter changes, and the test checks the typed value after the filtered item renders.

- Implemented owner-only soft deletion. Available and sold items can be removed. A reserved sale must finish first. The operation takes the listing lock, closes pending offers and removes favourites. The row, images and private history remain stored for reference. Public photo URLs become unavailable.
- Preserved active browse filters during keyword searches. Exposed the listing sale status alongside private offer decisions. Expired sessions now clear private UI state when the API rejects access. Anonymous startup uses a nullable session probe.
- The first offline browser test timed out because an existing socket still showed Live. Explicit offline and online handling now closes and resumes the stream using the last received ID. The active inbox preview also updates with new messages.
- Moved temporary notifications away from the mobile header and made them transparent to pointer input. A regression assertion checks separation from the header.
- The main installation kept the same database. Before and after the additive migration, checksums of pre-existing columns matched for all ten tables. The original 24 image files matched byte for byte. Test listings and decisions were confined to the isolated project.
- A safety review blocked a proposed script on the original demo because it included decision and moderation controls. The replacement blocked every marketplace write in the browser and allowed only login and logout. Mutation tests ran separately on the isolated project.

## Repeat and inspect

See [README](README.md) for the Compose, pytest and Playwright commands. Use a separate Compose project with free ports, and set E2E_URL to its UI origin for local Playwright runs. The browser tests create records. Backend statement coverage excludes tests and migration files.

[Desktop](docs/home1320.png) · [Tablet](docs/home768.png) · [Mobile](docs/home375.png)
