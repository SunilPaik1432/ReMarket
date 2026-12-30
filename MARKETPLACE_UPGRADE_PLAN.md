# ReMarket — Marketplace Upgrade Plan

## Principles
1. **Non-destructive evolution:** Preserve all 25 original assignment requirements, existing API contracts used by existing tests, existing 64 demo listings, and all 128 synthetic images + user uploads.
2. **Versioned migrations:** All schema changes go through Alembic (`004_marketplace_upgrade.py`, etc.) with safe defaults so existing rows remain valid.
3. **D: drive discipline:** Keep project code, caches, artifacts, and verification outputs on `D:\Sunil-Resume-Projects\ReMarket`.

---

## Architecture Upgrades

### Phase 2A — Database Migration (`004_marketplace_upgrade.py`)
Add backward-compatible columns and tables:
- **`users`**: `created_at timestamptz DEFAULT now()`, `bio varchar(500) DEFAULT ''`, `city varchar(60) DEFAULT ''`, `state varchar(60) DEFAULT ''`, `avatar text`, `privacy_hide_city boolean DEFAULT false`, `suspended boolean DEFAULT false`, `suspended_reason varchar(300)`.
- **`listings`**: `subcategory varchar(60) DEFAULT ''`, `state varchar(60) DEFAULT ''`, `locality varchar(80) DEFAULT ''`, `negotiable boolean DEFAULT true`, `usage_age varchar(80) DEFAULT ''`, `defects varchar(500) DEFAULT ''`, `specs jsonb DEFAULT '{}'::jsonb`, `views integer DEFAULT 0`, `expires_at timestamptz`. Expand `status` check to `('DRAFT','AVAILABLE','RESERVED','SOLD','INACTIVE','EXPIRED')`.
- **`images`**: `position integer DEFAULT 0` for gallery ordering.
- **`offers`**: `note varchar(300) DEFAULT ''`, `counter_amount bigint`, `counter_by int REFERENCES users`, `updated_at timestamptz DEFAULT now()`. Expand `status` check to `('PENDING','COUNTERED','ACCEPTED','REJECTED','WITHDRAWN','CLOSED')`.
- **`offer_events`**: `(id, offer, actor, event_type, amount, note, created)` for full negotiation history.
- **`conversations`**: `buyer_read_id int DEFAULT 0`, `seller_read_id int DEFAULT 0` for unread counts and read receipts.
- **`reports`**: `status text DEFAULT 'OPEN' CHECK(status IN ('OPEN','RESOLVED','DISMISSED'))`, `resolution_note varchar(500) DEFAULT ''`, `resolved_by int REFERENCES users`, `resolved_at timestamptz`.
- **New tables**:
  - `user_blocks(blocker int REFERENCES users, blocked int REFERENCES users, created timestamptz DEFAULT now(), PRIMARY KEY(blocker, blocked))`
  - `user_reports(id serial PRIMARY KEY, reported_user int REFERENCES users, reporter int REFERENCES users, reason varchar(500), status text DEFAULT 'OPEN', created timestamptz DEFAULT now(), UNIQUE(reported_user, reporter))`
  - `notifications(id serial PRIMARY KEY, uid int REFERENCES users, kind text, title text, body text, link text, read boolean DEFAULT false, created timestamptz DEFAULT now())`
  - `audit_logs(id serial PRIMARY KEY, actor int REFERENCES users, action text, target_type text, target_id int, details text, created timestamptz DEFAULT now())`

### Phase 2B — Backend API Modules
1. **`auth.py` & `users.py` (new router):**
   - Block suspended users in `identify()` and `login()`, and clear sessions on suspension.
   - `PUT /me` (update name, bio, city, state, privacy_hide_city), `POST /me/avatar` (image validation + resize), `GET /users/{id}` (public seller profile + active listings + member-since), `POST /users/{id}/block`, `DELETE /users/{id}/block`, `GET /blocks`, `POST /users/{id}/report`.
   - `GET /notifications`, `POST /notifications/read`, `POST /notifications/{id}/read`.
2. **`catalog.py`:**
   - Extend `Item` with optional `subcategory`, `state`, `locality`, `negotiable`, `usage_age`, `defects`, `specs`, `status` (`DRAFT`/`AVAILABLE`).
   - Support photo reordering (`photo_order` / `keep_photos`), draft saving, `POST /listings/{i}/status` (deactivate, reactivate, renew, relist), `GET /listings/suggest` (autocomplete), `GET /listings/{i}/related`, `GET /listings/analytics` (seller stats).
   - Enhance `GET /listings` with `sort` (`newest`, `price_asc`, `price_desc`), `condition`, `negotiable`, `state`, `status` (for `scope=mine`), and excluding blocked sellers for signed-in users.
   - Increment `views` on `GET /listings/{i}` (non-blocking or lightweight update).
3. **`offers.py`:**
   - Counteroffer (`POST /offers/{oid}/counter`), accept/reject counteroffer, withdraw (`POST /offers/{oid}/withdraw`), negotiation history (`GET /offers/{oid}/history`).
   - Emit in-app notifications on offer created, countered, accepted, rejected, withdrawn, and item sold.
4. **`chat.py`:**
   - Respect `user_blocks` when starting/sending chats.
   - Track `buyer_read_id` / `seller_read_id`, expose `unread` count in `GET /chats` and `GET /chats/unread`, mark read on `GET /chats/{i}` and `POST /chats/{i}/read`.
   - Emit notification on new message.
5. **`main.py` (Admin & Moderation):**
   - `GET /admin/analytics`, `GET /admin/users`, `POST /admin/users/{id}/suspend`, `POST /admin/users/{id}/unsuspend`, `GET /admin/listings`, `POST /admin/listings/{id}/unhide`, `POST /admin/reports/{id}/resolve`, `GET /admin/user-reports`, `GET /admin/audit-logs`.
   - Every admin mutation writes to `audit_logs` and notifies affected users where appropriate.

### Phase 3 — Professional OLX-Inspired UI
- **Header & Navigation:** Sticky clean header with ReMarket branding, quick city selector, autocomplete search bar with recent searches, notification bell with unread badge, inbox unread badge, Profile menu, prominent Sell CTA, and responsive mobile bottom nav.
- **Homepage:** Hero banner, category strip with icons, location discovery bar, Fresh Finds grid with condition/negotiable/status badges, loading skeletons.
- **Browse & Search:** Combined sidebar/drawer filters (category, subcategory, state/city, price range, condition, negotiable, sort), comparison tray (up to 3 items side-by-side), pagination.
- **Product Details:** Image gallery with zoom/lightbox, structured specs table, age & usage history, disclosed defects callout, seller card (avatar, member-since, city, link to public profile, block/report), share/favourite/chat/offer actions, safety tips, related listings, sticky mobile action bar.
- **Multi-Step Sell Wizard:** Step 1 (Category & Subcategory), Step 2 (Details & Category Specs + Age/Defects), Step 3 (Price, Negotiable & Location), Step 4 (Photos with drag/button reorder & Preview), Save Draft or Publish.
- **Dashboards:** Seller Hub (tabs for Active, Draft, Reserved, Sold, Inactive/Expired + analytics cards + incoming offers), Buyer Hub (Saved, Offers with counteroffer/withdraw/history, Recently Viewed, Blocked users), Public Seller Profile, Inbox with unread badges & read receipts, Admin Console (Analytics, Reports, User Reports, Users, Listings, Audit Log).

### Phase 4 — Demo Inventory Enrichment
- Keep all 64 `demo_key` listings and 128 synthetic photos intact.
- Enrich `seed.py` / `inventory_meta` (or `004` migration + `seed.py`) to populate `subcategory`, `state`, `locality`, `usage_age`, `defects`, `negotiable`, and `specs` for the 64 demo listings so every demo detail page showcases rich structured second-hand data.

### Phase 5 — Security & Testing
- Expand `api/test_market.py` with thorough tests for every new endpoint, authorization check, concurrency/state transition, and edge case (targeting >= 97% coverage).
- Expand `web/tests/` Playwright suite to cover multi-step sell, drafts, counteroffers, withdrawal, unread badges, public profiles, user blocking, admin suspension/audit, comparison, and mobile views.
- Run fresh Docker Compose verification and GitHub Actions.
