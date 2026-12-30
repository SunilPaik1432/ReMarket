# Submission checklist

## Assignment evidence

| Gate | Implementation | Verification |
| --- | --- | --- |
| 1 · Listing details and photos | api/catalog.py and Editor | test_gallery, test_invalid_listing, test_invalid_photos, test_delete_access_and_history |
| 2–3 · Filters and search | browse and Catalog | test_discovery, test_invalid_filters |
| 4–5 · Bids and decisions | api/offers.py | test_accept, test_duplicate_and_rebid, test_self_bid |
| 6 · Exchange messages | api/chat.py and Thread | test_live_delivery |
| 7 · Mark sold | sold | test_direct_sale, test_accept |
| 8–9 · Reports and hiding | api/main.py and Reports | test_moderation, test_admin_required |
| 10–11 · Private data and server authorization | user, participant, lock, admin, offers | test_private_offers, test_private_chat, test_ownership, test_anonymous |
| 12–13 · No bids after acceptance or sale | available, lock, winner index | test_race, test_accept, test_direct_sale, test_unique_winner, test_rollback |
| 14 · Favourites | favourites, save, remove | test_favourite |
| 15 · Live updates | live and Thread | test_live_delivery, test_origin |
| 16–17 · Full stack and custom business logic | web/app, api, PostgreSQL | Compose and integration suite |
| 18–19 · Validation and feedback | Pydantic, image decoding, UI alerts | Invalid account, bid, filter, chat and photo tests |
| 20 · Responsive UI | web/app/style.css | Chromium mobile journey and desktop review |
| 21 · Backend tests | api/test_market.py | See [acceptance audit](ACCEPTANCE_AUDIT.md) |
| 22–23 · Seed and login instructions | api/seed.py and README.md | test_seed_repeatable and five account logins |
| 24–25 · Credentials and environment | .gitignore, .env.example | Review tracked files and configuration before publication |

## Local release

- [x] Incremental local Git history
- [x] Demo credentials and setup instructions in README
- [x] Backend coverage measured against PostgreSQL
- [x] Final Compose, browser, mobile, lint and build evidence in TASK_TRACKER.md
- [x] Tracked-file secret review and clean working tree

## Applicant actions

- [x] Created [ReMarket](https://github.com/SunilPaik1432/ReMarket) on 30 December 2026 at 05:14 IST and preserved the full history. Eligible at verification.
- [x] Public page returned HTTP 200 without credentials. README rendered. [Actions](https://github.com/SunilPaik1432/ReMarket/actions/runs/52649026058) passed from a clean checkout.
- [ ] Recheck age at submission. Submit before 19 January 2027 at 05:14 IST to stay under 20 days.
- [ ] Record 3–5 minutes in your own voice. Show the working app, relevant code and the locking problem. Use VIDEO_SCRIPT.md.
- [ ] Upload to Google Drive. Set Anyone with the link to Viewer. Play it in an incognito window without signing in. An inaccessible or missing video is disqualifying.
- [ ] Review SUBMISSION_RESPONSE.md. Supply the real public repository and video URLs in the application. Verify both one last time and submit yourself.

Recording, upload and final submission are pending.
