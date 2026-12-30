# ReMarket walkthrough · 4 minutes 25 seconds

Use your own voice. Each **Show** line is a stage direction. Read the quoted text in your own words and leave room for the clicks.

## Before recording

Open http://localhost:3030 in three separate browser profiles. Tabs in one profile share the login. Sign in before recording with the local password `DemoMarket!42`.

| Profile | Account | Starting screen |
| --- | --- | --- |
| Buyer · Kabir | buyer@remarket.example.com | [Fresh finds](http://localhost:3030/) |
| Seller · Mira | seller@remarket.example.com | [Sell](http://localhost:3030/#new) |
| Admin · Aditi | admin@remarket.example.com | [Moderate reports](http://localhost:3030/#reports) |

Arrange the buyer and seller windows side by side for chat. Keep the admin window separate. Prepare the code tabs listed below at a readable zoom and the [passing Actions run](https://github.com/SunilPaik1432/ReMarket/actions/runs/52649026058). Hide notifications and credentials.

For a repeatable demo, use a new listing rather than deciding either seeded DSLR offer. Prepare the seller form with **Weekend camera**, Electronics, Good, Bengaluru, ₹28,000 and “Demo camera with lens and worn grip. Synthetic demo photos.” Select both `api/photos/1.jpg` and `api/photos/1-detail.jpg`. The sale and moderation steps affect only this new item. If rehearsing, give each new listing a distinct title.

## 0:00–0:30 · Find an item

**Show** the buyer homepage. Search **DSLR**, open **Filters**, enter Bengaluru and a maximum price of 30000, then **Apply**. Open the DSLR camera kit and select Photo 2.

> Hi, I’m Sunil. I built ReMarket to help people buy and sell second-hand items locally. As a buyer, I can search for a camera, narrow the results to my city and set a budget. These are AI-generated demo images. The second view shows wear. I can see the condition, price and seller before I start a conversation.

## 0:30–1:00 · Publish and save

**Show** the prepared seller form. Choose the photo, show the preview and click **Publish listing**. Copy the resulting item URL into the buyer window. Keep this URL for later. Click the heart on the new item.

> Now I’m the seller. I’ve entered the details and I can preview the photo before publishing. The backend validates the image and saves it under a random filename. I’ll switch back to the buyer and save this new listing so I can find it later.

## 1:00–1:35 · Exchange private messages

**Show** buyer → **Message seller**. Send “Can I collect it on Saturday?” Seller → **Inbox** → **Kabir Rao · Weekend camera**. Reply “Yes, after 11 works.” Point to the buyer’s live reply. Reload the buyer thread once.

> These are two different signed-in accounts. I’ll ask about pickup and answer from the seller’s window. The reply appears without refreshing. If I reload, the conversation is still here because the API saves each message in PostgreSQL before it appears in the live stream.

## 1:35–2:15 · Negotiate and accept

**Show** the saved item URL as buyer. Enter 25000 → **Make offer**. Wait for **PENDING**. Seller → **Profile** → **Seller dashboard** → find **Weekend camera** and **Reject**. Reopen the item as buyer and offer 26500. Wait for **PENDING**, then reload the seller dashboard and **Accept** the revised offer. Confirm and reload the buyer item.

> I’ll offer twenty-five thousand rupees. The seller can reject it, which leaves the item available. I’ll try again at twenty-six thousand five hundred. This time the seller accepts. The item is now reserved. The offer form disappears, and the backend also refuses any new bid, even if someone still has an older page open.

## 2:15–2:45 · Sale and moderation

**Show** seller → reopen the new item → **Mark sold** → confirm. Reload as buyer, point to **SOLD**, open **Report listing**, enter “Demo report to check the listing photo” and submit. Refresh the admin queue, hide **Weekend camera** only, then reload its buyer URL.

> Once the exchange is complete, the seller marks the item sold. Reporting is a separate process. Here the buyer flags the listing and an administrator hides it. The public link stops working. Moderation controls visibility independently of the sale status.

## 2:45–3:40 · Explain the race condition

**Show** [api/catalog.py lines 46–57](api/catalog.py#L46-L57), then [api/offers.py lines 52–80](api/offers.py#L52-L80). Point to the shared lock, reservation and closing of competing offers. Briefly show the [unique index at line 19](api/migrations/versions/initial.py#L19) and [concurrency test at lines 358–392](api/test_market.py#L358-L392).

> The hardest problem was preventing two offers from winning at the same time. Suppose a seller clicks Accept in two tabs. Both requests could read “available” before either one saves its decision. Locking the individual offers wouldn’t solve that because they’re different rows.
>
> Instead, each request locks the same listing row in PostgreSQL. The first transaction accepts one offer, reserves the listing and closes the other pending offers. These changes commit together. If anything fails, they roll back together. The second request waits and then sees the reservation. New bids and direct sales use the same lock. A unique index adds another safeguard. This test brings two separate database connections to the lock at the same time.

## 3:40–4:25 · Show authorization and close

**Show** [api/chat.py lines 75–119](api/chat.py#L75-L119) and [lines 120–144](api/chat.py#L120-L144). Point to the participant query and socket checks. Optional client reference [web/app/page.tsx lines 1015–1026](web/app/page.tsx#L1015-L1026). Finish on the green Actions run and the [README](README.md).

> For private messages, the server checks that the signed-in user is the buyer or the listing owner. Admin status alone gives no access. The WebSocket checks the origin and session, then verifies membership before sending updates. The browser remembers the last message ID so it can reconnect without showing duplicates.
>
> The application uses Next.js and FastAPI. I verified the Docker setup, 72 backend tests and ten browser journeys. The README has the startup command and demo accounts. Thanks for watching.

## After recording

Check that the recording lasts 3–5 minutes and your own narration is audible. Upload it to Google Drive, select **Anyone with the link → Viewer**, and play it in a signed-out private window before submitting.
