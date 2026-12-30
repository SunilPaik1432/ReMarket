from typing import Literal

from fastapi import HTTPException
from pydantic import Field

from auth import Input, Me, app
from catalog import ID, Money, available, lock
from db import engine, notify, one, rows, run


class Bid(Input):
    amount: Money
    note: str = Field("", max_length=300)


def log_event(c, oid, actor, event_type, amount=None, note=""):
    run(
        c,
        "INSERT INTO offer_events(offer,actor,event_type,amount,note) VALUES(:o,:a,:et,:am,:n)",
        o=oid,
        a=actor,
        et=event_type,
        am=amount,
        n=note,
    )


@app.get("/offers")
def offers(u=Me):
    with engine.connect() as c:
        return rows(
            c,
            """SELECT o.*,l.title,l.seller,l.hidden,l.status AS listing_status,u.name AS bidder,s.name AS seller_name
            FROM offers o
            JOIN listings l ON l.id=o.listing
            JOIN users u ON u.id=o.buyer
            JOIN users s ON s.id=l.seller
            WHERE o.buyer=:uid OR l.seller=:uid ORDER BY o.id DESC""",
            uid=u["id"],
        )


@app.post("/listings/{i}/offers")
def bid(i: ID, data: Bid, u=Me):
    with engine.begin() as c:
        item = lock(c, i)
        available(item)
        if item["seller"] == u["id"]:
            raise HTTPException(403, "Cannot bid on your own item")
        blocked = run(
            c,
            "SELECT 1 FROM user_blocks WHERE (blocker=:s AND blocked=:b) OR (blocker=:b AND blocked=:s)",
            s=item["seller"],
            b=u["id"],
        ).first()
        if blocked:
            raise HTTPException(403, "Cannot make an offer to this seller")
        offer = one(
            c,
            """INSERT INTO offers(listing,buyer,amount,note) VALUES(:i,:b,:a,:n)
            RETURNING *""",
            i=i,
            b=u["id"],
            a=data.amount,
            n=data.note,
        )
        log_event(c, offer["id"], u["id"], "CREATED", data.amount, data.note)
        notify(
            c,
            item["seller"],
            "offer_new",
            f"New offer on {item['title']}",
            f"{u['name']} offered ₹{data.amount:,}",
            "seller",
        )
        return offer


def close_pending(c, i):
    run(
        c,
        "UPDATE offers SET status='CLOSED', updated_at=now() WHERE listing=:i AND status IN ('PENDING','COUNTERED')",
        i=i,
    )


@app.post("/offers/{oid}/counter")
def counter(oid: ID, data: Bid, u=Me):
    with engine.begin() as c:
        row = one(
            c,
            "SELECT o.*, l.seller, l.title FROM offers o JOIN listings l ON l.id=o.listing WHERE o.id=:o",
            o=oid,
        )
        item = lock(c, row["listing"])
        available(item)
        offer = one(c, "SELECT * FROM offers WHERE id=:o", o=oid)
        if u["id"] not in (offer["buyer"], row["seller"]):
            raise HTTPException(403, "Only a participant can counter")
        if offer["status"] == "PENDING":
            if row["seller"] != u["id"]:
                raise HTTPException(403, "Wait for seller response or withdraw")
        elif offer["status"] == "COUNTERED":
            if offer["counter_by"] == u["id"]:
                raise HTTPException(409, "Wait for the other party to respond")
        else:
            raise HTTPException(409, "Offer is no longer active")
        updated = one(
            c,
            """UPDATE offers
            SET status='COUNTERED', amount=:a, counter_amount=:a, counter_by=:u, note=:n, updated_at=now()
            WHERE id=:o RETURNING *""",
            a=data.amount,
            u=u["id"],
            n=data.note,
            o=oid,
        )
        log_event(c, oid, u["id"], "COUNTERED", data.amount, data.note)
        other = offer["buyer"] if u["id"] == row["seller"] else row["seller"]
        notify(
            c,
            other,
            "offer_counter",
            f"Counteroffer on {row['title']}",
            f"{u['name']} proposed ₹{data.amount:,}",
            "offers" if other == offer["buyer"] else "seller",
        )
        return updated


@app.post("/offers/{oid}/withdraw")
def withdraw(oid: ID, u=Me):
    with engine.begin() as c:
        row = one(
            c,
            "SELECT o.*, l.seller, l.title FROM offers o JOIN listings l ON l.id=o.listing WHERE o.id=:o",
            o=oid,
        )
        lock(c, row["listing"])
        offer = one(c, "SELECT * FROM offers WHERE id=:o", o=oid)
        if offer["buyer"] != u["id"]:
            raise HTTPException(403, "Only the buyer can withdraw an offer")
        if offer["status"] not in ("PENDING", "COUNTERED"):
            raise HTTPException(409, "Only active offers can be withdrawn")
        run(
            c,
            "UPDATE offers SET status='WITHDRAWN', updated_at=now() WHERE id=:o",
            o=oid,
        )
        log_event(c, oid, u["id"], "WITHDRAWN", offer["amount"], "Withdrawn by buyer")
        notify(
            c,
            row["seller"],
            "offer_withdrawn",
            f"Offer withdrawn on {row['title']}",
            f"{u['name']} withdrew their offer",
            "seller",
        )
    return True


@app.post("/offers/{oid}/{decision}")
def decide(oid: ID, decision: Literal["accept", "reject"], u=Me):
    with engine.begin() as c:
        row = one(
            c,
            "SELECT o.*, l.seller, l.title FROM offers o JOIN listings l ON l.id=o.listing WHERE o.id=:o",
            o=oid,
        )
        item = lock(c, row["listing"])
        available(item)
        offer = one(c, "SELECT * FROM offers WHERE id=:o", o=oid)
        if offer["status"] == "PENDING":
            if row["seller"] != u["id"]:
                raise HTTPException(403, "Only the seller can do this")
        elif offer["status"] == "COUNTERED":
            if u["id"] not in (offer["buyer"], row["seller"]):
                raise HTTPException(403, "Only a participant can do this")
            if offer["counter_by"] == u["id"]:
                raise HTTPException(403, "Waiting for the other party to respond")
        else:
            raise HTTPException(409, "Offer already decided")
        accepting = decision == "accept"
        new_status = "ACCEPTED" if accepting else "REJECTED"
        run(
            c,
            "UPDATE offers SET status=:s, updated_at=now() WHERE id=:o",
            s=new_status,
            o=oid,
        )
        log_event(
            c,
            oid,
            u["id"],
            new_status,
            offer["amount"],
            "Accepted" if accepting else "Rejected",
        )
        other = offer["buyer"] if u["id"] == row["seller"] else row["seller"]
        notify(
            c,
            other,
            "offer_" + decision,
            f"Offer {new_status.lower()} on {row['title']}",
            f"Amount: ₹{offer['amount']:,}",
            "offers" if other == offer["buyer"] else "seller",
        )
        if accepting:
            run(
                c, "UPDATE listings SET status='RESERVED' WHERE id=:i", i=row["listing"]
            )
            close_pending(c, row["listing"])
    return True


@app.get("/offers/{oid}/history")
def history(oid: ID, u=Me):
    with engine.connect() as c:
        row = one(
            c,
            "SELECT o.buyer, l.seller FROM offers o JOIN listings l ON l.id=o.listing WHERE o.id=:o",
            o=oid,
        )
        if u["id"] not in (row["buyer"], row["seller"]):
            raise HTTPException(403, "Only participants can view history")
        return rows(
            c,
            """SELECT e.*, u.name AS actor_name
            FROM offer_events e JOIN users u ON u.id=e.actor
            WHERE e.offer=:o ORDER BY e.id ASC""",
            o=oid,
        )


@app.post("/listings/{i}/sold")
def sold(i: ID, u=Me):
    with engine.begin() as c:
        if lock(c, i, u)["status"] == "SOLD":
            raise HTTPException(409, "Already sold")
        run(c, "UPDATE listings SET status='SOLD' WHERE id=:i", i=i)
        close_pending(c, i)
    return True
