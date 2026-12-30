# ReMarket

A local second-hand marketplace for the Everything About AI assignment. Browse without an account. Sign in to sell, make an offer, save favourites, report an item or start a live conversation. Currency is whole Indian rupees throughout.

[Desktop screenshot](docs/home1320.png) · [Tablet screenshot](docs/home768.png) · [Mobile screenshot](docs/home375.png)

[Public repository](https://github.com/SunilPaik1432/ReMarket) · [GitHub Actions](https://github.com/SunilPaik1432/ReMarket/actions)

## Run the demo

Install Docker with Compose v2 and Linux containers. Clone the repository and start the services.

```sh
git clone https://github.com/SunilPaik1432/ReMarket.git
cd ReMarket
docker compose up --build
```

Wait for the web service to be ready. Visit [ReMarket](http://localhost:3030), [API docs](http://localhost:8030/docs) or [health](http://localhost:8030/health). Use **localhost** consistently for the cookie and browser origin. No environment file is required for the local demo. PostgreSQL has no published port. Both public services bind to loopback. The first build needs internet for dependencies. Photos are bundled. Named volumes keep data and uploads across `docker compose down` and restarts.

### Demo only

All five local accounts use **DemoMarket!42**. Never use this password outside a demo.

| Email | Try this |
| --- | --- |
| seller@remarket.example.com | Profile → Seller dashboard → compare the two camera offers |
| seller2@remarket.example.com | My listings → reserved sofa → mark sold |
| buyer@remarket.example.com | Inbox → camera pickup discussion, saved headphones |
| buyer2@remarket.example.com | Outgoing offers, a rejected bike bid and a pending camera bid |
| admin@remarket.example.com | Profile → Moderate reports → inspect and hide a reported listing |

Use separate browser profiles for simultaneous sessions. Visit Sell to publish up to four photos. Choose a price, city, condition and category. Use search and Filters together. Sellers can edit available items, review incoming offers, reject a bid or reserve by accepting. Open a listing as its owner to mark it sold. Delete listing removes an available or sold listing from public view and closes pending offers. Reserved items must be marked sold before removal. Deleted items keep private history and stored images, with public access disabled. Sign out from Profile.

The API runs Alembic before startup. In demo mode, `python seed.py` initializes an empty user table under an advisory lock with 64 listings across eight categories, eight sellers and eight cities. Additional sellers use seller3@remarket.example.com through seller8@remarket.example.com and the same demo password. Search for “scooter” and select Vehicles to try the filters. Open the maroon scooter and choose Photo 2 to inspect its condition.

The catalogue in api/inventory.tsv is fictional. Prices, ownership, repairs and battery life are illustrative. Storefront cards use ordinary product presentation; detail pages disclose illustrative listings and imagery. No generated image is represented as an actual seller submission. Each pair includes an overview and a second view or close-up. See photos.txt for provenance.

On an existing demo, Compose upgrades only original entries matching the original batch timestamp group, seller email, fields and photo digest in the legacy check. It keeps listing IDs, sale status and activity. Edited or hidden entries are skipped. Old files remain on disk. Once demo keys exist, rerunning skips the catalogue. A database with users and no recognized seed batch is left unseeded. For a fresh demo use another Compose project name and free ports. For example, in a separate PowerShell session run the following from the root.

```powershell
$env:COMPOSE_PROJECT_NAME='remarket_review'
$env:WEB_PORT='3032'
$env:API_PORT='8032'
$env:E2E_URL='http://localhost:3032'
docker compose up -d --build --wait
```

Open http://localhost:3032 for this example. Always use separate storage for non-demo installations.

## Configuration

Copy .env.example to .env for Compose overrides. Rebuild web after changing its API URL.

| Setting | Meaning |
| --- | --- |
| APP_ENV | Compose defaults to demo. Standalone defaults to production. Only demo permits seed and non-Secure cookies. |
| DB_PASSWORD | Local Compose password for market. Use a long random URL-safe value before initializing a private database. |
| WEB_PORT, API_PORT, MAIL_PORT | Host ports 3030, 8030 and 8026 (Mailpit web UI for local email testing). Compose derives default browser origin and API URL from them. |
| SMTP_HOST, SMTP_PORT, SMTP_FROM | Configurable SMTP settings; Compose defaults to local `mailpit:1025` for testing password reset and email verification without external email delivery. |
| WEB_ORIGIN | Exact permitted UI origin with scheme and port, no trailing slash. HTTPS required outside demo. |
| NEXT_PUBLIC_API | Public browser API origin, compiled into Next.js. Use the same site as the UI. |
| DATABASE_URL | SQLAlchemy postgresql+psycopg connection string. Composed automatically inside Docker. |
| UPLOAD_DIR | Writable photo directory. Compose uses /uploads, standalone defaults to uploads relative to api. |
| E2E_URL | Optional Playwright UI address, defaults to http://localhost:3030. |

### Development

For hot reload with the same backend, run `docker compose up --build -d db api`, then in web use Node 24, `npm ci` and `npm run dev -- -p 3030`. Stop the Compose web service first if already running. For standalone API development use Python 3.12 on Linux, an empty PostgreSQL 16 database and a virtual environment. Export DATABASE_URL, WEB_ORIGIN and APP_ENV in the shell as illustrated in .env.example. From api run

```sh
python -m pip install -r requirements.lock
alembic upgrade head
python seed.py
uvicorn main:app --reload --port 8030
```

Skip the seed outside a demo. The locked environment includes test tools. The browser uses typed requests with cookies and an X-ReMarket header set to 1 on writes. Include this header when using a REST client. Swagger is useful for inspecting schemas.

## Architecture and policy

Next.js App Router renders a hash-navigated React client with Tailwind and custom CSS. The client shares session state, components and a typed fetch helper. The server is one FastAPI process using SQLAlchemy Core transactions, Pydantic and a versioned Alembic schema. See api/migrations/versions/initial.py for keys, checks and indexes. Dates are PostgreSQL timestamptz with UTC defaults in the container.

| Area | API and storage |
| --- | --- |
| Accounts | POST /register, /login, /logout and GET /me. GET /session returns the current account or null. Users have many expiring sessions. |
| Catalog | GET /categories, GET or POST /listings, GET, PUT or DELETE /listings/{id}, GET /images/{name}. Each listing has a seller, category and ordered image rows. Search title and description, match city ignoring case, filter inclusive prices and paginate by 12 newest IDs. PUT can replace the gallery. |
| Negotiation | POST /listings/{id}/offers, GET /offers, POST /offers/{id}/accept or /reject, POST /listings/{id}/sold. A buyer may have one pending bid per item. Rejection allows a new bid. |
| Communication | POST /listings/{id}/chat creates or retrieves one conversation per buyer and listing. GET /chats lists participants’ threads. GET or POST /chats/{id} reads history or persists a message. WS /live/{id}?after=0 streams committed rows. |
| Saved items | GET /favourites, PUT or DELETE /favourites/{id}. Unique user and listing pairs. |
| Moderation | POST /listings/{id}/report once per user, GET /reports and POST /listings/{id}/hide for admins. Hiding requires a report, closes pending bids and disables chat writes. Existing parties retain private history. Hidden listings and photos disappear from public reads. |

### Concurrent offers

All offer writes, hiding and sales take SELECT FOR UPDATE on the parent listing. Decisions first resolve the immutable parent ID and re-read offer state under the lock. PostgreSQL READ COMMITTED makes a waiter see the previous transaction’s committed status. Acceptance changes PENDING to ACCEPTED, reserves the item and changes other pending bids to CLOSED before commit. A partial unique index on accepted offers provides a second guarantee. Direct sale moves AVAILABLE to SOLD and closes pending offers. RESERVED can only progress to SOLD, preserving the winner. Repeated decisions and sales return conflict. Hidden is independent of sale status. Failures roll back the whole transaction.

### Privacy and security

Only the buyer and seller can read their offers or thread. The server derives the seller through the listing. Admin status grants no private access. The WebSocket verifies origin, session and membership before acceptance and on each database poll. Writes lock the conversation so message IDs within it follow commit order. Clients resume after the highest received ID, discard duplicates and rebuild history on reload. Polling every 600 ms per open socket avoids a separate broker but increases database load.

Argon2id protects passwords. Failed logins for unknown accounts also perform a password verification to reduce timing differences. Random 12-hour session cookies are HttpOnly and SameSite=Lax. Only token digests are stored. Exact-origin CORS plus a required custom header protects writes. The API applies per-IP in-memory limits, rejects unbounded writes and caps request bodies at 16 MB. Images are decoded as JPEG, PNG or WebP, limited to 5 MB and 16 megapixels each, then rewritten as JPEG under random names. Uploaded names never become file paths. Text is rendered through React.

### Limits and future work

Local demo configuration is unsuitable for the public internet. Before deployment use a new database, restricted database role, HTTPS, trusted proxy configuration and managed credentials. Add durable rate limiting, backups, expired-session and orphan-image cleanup, moderation appeals, email verification and password recovery. Search uses substring matching, profile is read-only and payments and shipping are outside this assignment. No independent security audit was performed. Use the local demo for review. [Render Free](https://render.com/docs/free) lacks persistent web disks and its free PostgreSQL database expires after 30 days. No external persistent storage account was configured, so there is no hosted demo.

## Verification

See the [acceptance matrix](ACCEPTANCE_AUDIT.md) for executed checks, limitations and corrections.

Run against an isolated demo. Browser tests create listings and change state. The backend suite creates and drops only a random test schema and uses temporary photos.

```sh
docker compose up -d --build --wait
docker compose exec -T -e RUFF_CACHE_DIR=/tmp/ruff -e COVERAGE_FILE=/tmp/coverage api sh -ec 'ruff check . && ruff format --check . && pip check && python -m pytest -q --cov --cov-report=term-missing'
cd web
npm ci
npm run lint
npm run check
npm run build
npx playwright install chromium --only-shell
npm test
```

Local verification passed **82 PostgreSQL backend tests** (94% total statement coverage across `api/`, 94–100% across all 7 live API modules), **13 Chromium Playwright journeys**, Ruff lint & format checks, `pip check`, `npm audit --omit=dev` (0 high/critical vulnerabilities), ESLint, TypeScript (`tsc --noEmit`), and the Next.js production build. Cross-browser runs on the 9-test critical suite passed **7/9 on Firefox** (2 cold-start timeouts on Windows `localhost` IPv6 fallback) and **6/9 on WebKit** (2 cold-start timeouts + 1 counteroffer timing). All 128 synthetic demo images (`307×307` JPEG pairs) and 64 demo listings were preserved and enriched with Indian states, localities, city coordinates for Haversine distance discovery, subcategories, usage age, defects, and structured specifications.

### Safe LAN Testing (Physical Mobile Devices)

To test on a phone on your private Wi-Fi (`192.168.1.6`) without exposing the app publicly, temporarily set `WEB_ORIGIN=http://192.168.1.6:3030` and `NEXT_PUBLIC_API=http://192.168.1.6:8030` in `.env` (keep `APP_ENV=demo`), bind ports in `compose.yaml` to `192.168.1.6` (or `0.0.0.0` only behind your private router firewall), rebuild `web`, and open **http://192.168.1.6:3030** on your mobile device. Revert to `127.0.0.1` / `localhost` after testing.

## Credits

OpenAI Codex assisted with architecture, implementation, test design, troubleshooting and documentation. OpenAI image generation produced the 128 synthetic demo views stored in api/photos. The illustration is original SVG. Interface icons are from Lucide.

See VIDEO_SCRIPT.md, SUBMISSION_RESPONSE.md and SUBMISSION_CHECKLIST.md for reviewer preparation.

### Cross-browser verification

CI uses separate Chromium, Firefox and WebKit jobs with matching IPv4 loopback web and API origins. On Windows use a fresh isolated Compose project and consistently set WEB_ORIGIN, NEXT_PUBLIC_API and E2E_URL to the matching 127.0.0.1 ports before rebuilding the test web service. Do not reuse the same mutated database across browsers. The earlier Firefox and WebKit failures remain unverified until reruns complete; do not report them as passed based on configuration changes alone.
