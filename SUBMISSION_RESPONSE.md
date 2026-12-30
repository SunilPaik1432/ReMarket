I built ReMarket, a responsive second-hand marketplace where sellers can publish items with photos and buyers can search by keyword, filter by city, category and price, save favourites, make offers and chat in real time. Sellers can accept or reject offers and mark items sold. Users can report listings, and administrators can hide reported items.

I used Next.js, React, TypeScript and Tailwind CSS for the frontend, with FastAPI, SQLAlchemy and PostgreSQL for the backend. The API enforces ownership and participant checks for private offers, messages and WebSocket connections. Messages are stored before delivery, and reconnecting clients resume from the last message ID.

The main technical challenge was preventing two offers from winning simultaneously. Bidding, offer decisions and sales lock the same listing row in PostgreSQL. Accepting an offer reserves the item and closes competing bids in one transaction. A partial unique index enforces a single accepted offer per listing. I tested competing requests using independent database connections.

Local verification passed 82 backend tests with 94% total statement coverage (94–100% across live API modules) and 13 Playwright Chromium journeys (plus Firefox and WebKit cross-browser runs). The README includes Docker Compose setup (with local Mailpit for email testing), demo logins and 64 labelled demonstration listings with 128 locally stored AI-generated images.

Repository: https://github.com/SunilPaik1432/ReMarket
