# ReMarket — Remaining Work & Post-Upgrade Status

All planned marketplace capabilities from the handover audit have been implemented and verified.

## Completed in Upgrade
- **User Management:** Editable profiles (`PUT /me`), avatar upload/serving (`POST /me/avatar`, `GET /avatars/{name}`), public seller profiles (`GET /users/{id}`, `#user/{id}`), privacy toggle (`privacy_hide_city`), user blocking (`POST/DELETE /users/{id}/block`, `GET /blocks`), and user reporting (`POST /users/{id}/report`).
- **Selling:** 4-step ad creation wizard, subcategories, category-specific specs (`specs` JSONB), state/city/locality, photo reordering (`keep_photos`), draft saving (`DRAFT`), negotiable prices, listing preview, deactivate/activate/renew/relist (`POST /listings/{i}/status`), status filter tabs, and seller analytics (`GET /listings/analytics`).
- **Buying:** Autocomplete (`GET /listings/suggest`), recent searches, sorting (`newest`, `price_asc`, `price_desc`), condition & negotiable filters, quick city selector, recently viewed products, related items (`GET /listings/{i}/related`), side-by-side product comparison, and buyer dashboard (`#buyer`).
- **Product Details:** Image zoom lightbox, usage age & disclosed defects, structured specifications table, seller card with member-since & active count, share action, buyer safety tips, and mobile sticky CTA bar.
- **Negotiation:** Counteroffers (`POST /offers/{oid}/counter`), buyer withdrawal (`POST /offers/{oid}/withdraw`), negotiation history (`GET /offers/{oid}/history`), and notifications.
- **Messaging & Notifications:** Unread message counts (`GET /chats/unread`), read receipts (`POST /chats/{i}/read`), and in-app notifications (`GET /notifications`, `POST /notifications/read`).
- **Admin:** Marketplace analytics (`GET /admin/analytics`), user management & suspension (`GET /admin/users`, `POST /admin/users/{id}/suspend|unsuspend`), all-listings management & unhide (`GET /admin/listings`, `POST /admin/listings/{i}/unhide`), report resolution (`POST /admin/reports/{id}/resolve`), user report queue (`GET /admin/user-reports`), and moderation audit logs (`GET /admin/audit-logs`).

## Remaining Limitations (Outside Local Demo Scope)
- In-memory rate limiting resets on API container restart (Redis/shared store recommended for multi-replica production).
- No email/SMTP verification or password-reset flow (local demo uses direct registration).
- No real payment gateway or shipping integration (outside assignment scope).
- Browser tests cover Chromium desktop & mobile viewports; Safari/Firefox and physical-device testing not run.
