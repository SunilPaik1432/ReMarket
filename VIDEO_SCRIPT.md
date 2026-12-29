# ReMarket walkthrough · 4 minutes 20 seconds

Use your own voice. Start with a fresh demo, open buyer, seller and admin in separate browser profiles, and prepare the files below at readable zoom. Keep notifications, credentials and unrelated tabs out of frame.

**0:00–0:30** Show Fresh finds. Explain that ReMarket helps neighbours give used goods a second life. Search for DSLR and filter to Bengaluru and a maximum of ₹30,000. Show mobile navigation in responsive mode.

**0:30–1:10** Switch to seller. Publish a new camera with a photo, price, city, condition and description. Show the preview, then edit the price from My listings. Open the new item as buyer and save it. Send a pickup question. Show a reply arriving without refresh in two windows.

**1:10–1:55** Offer a lower price as buyer. Show outgoing and incoming views. Reject the offer, then submit a revised one. Accept it as seller. Reopen the listing as buyer to demonstrate reservation. Mark sold as seller. Explain that these transitions are enforced by the API.

**1:55–2:25** Report another item. Open Profile → Moderate reports as admin. Hide that listing and reload its URL as buyer. Explain why admin access to reports does not include private discussions.

**2:25–3:35** Open api/offers.py and api/catalog.py. Point to lock, bid, decide and sold. Explain the hard problem in your own words. Two requests can read AVAILABLE at the same time. Locking separate offers would still allow both to win. Each operation therefore locks the same listing first, checks its current state, and finishes all related writes in one transaction. Show the partial unique winner index in api/migrations/versions/initial.py. Show test_race and the distinct PostgreSQL process IDs in api/test_market.py.

**3:35–4:20** Show participant and updates in api/chat.py. Explain the session, participant check, committed rows and last message ID. Open the [public repository](https://github.com/SunilPaik1432/ReMarket) and show the [verified run](https://github.com/SunilPaik1432/ReMarket/actions/runs/52639350326) with 67 backend tests, 97% coverage and six browser journeys. Point out the README quick start. Mention a limitation such as the polling cost per open socket. Close on the marketplace.

Play the recording back, confirm audible narration and a 3–5 minute runtime. Upload to Google Drive with Anyone with the link set to Viewer. Test playback in a signed-out private window.
