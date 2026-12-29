I built ReMarket with Next.js, React, TypeScript and Tailwind, backed by a FastAPI application and PostgreSQL. Sellers can publish photographed items and manage offers. Buyers can search, filter, save listings, negotiate and chat. Users can report listings and administrators can hide reported items.

The hardest problem was keeping an offer decision consistent when other requests arrive simultaneously. Bidding, deciding an offer and marking an item sold acquire the same PostgreSQL listing lock. Acceptance reserves the item and closes competing pending offers in one transaction. A partial unique index independently prevents two accepted offers. Tests coordinate separate PostgreSQL sessions and exercise rollback.

The backend limits private data to the buyer and listing owner, including on the live message stream. Reconnecting clients resume from the last committed message ID. Docker Compose runs migrations and initializes a local demo with sample accounts, listings and conversations. The README explains how to run the app and reproduce the checks.

Public repository · https://github.com/SunilPaik1432/ReMarket

[GitHub Actions](https://github.com/SunilPaik1432/ReMarket/actions/runs/52639350326) verified the Compose startup, 67 PostgreSQL-backed tests with 97% backend statement coverage, frontend lint and type checks, and six Chromium journeys. The README includes local reviewer setup and screenshots. No hosted demo is provided.
