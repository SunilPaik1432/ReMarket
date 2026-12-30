from typing import Literal

from fastapi import HTTPException

from auth import Input, Me, app
from catalog import ID, Money, available, lock
from db import engine, one, rows, run


class Bid(Input):
    amount: Money


@app.get("/offers")
def offers(u=Me):
    with engine.connect() as c:
        return rows(
            c,
            """SELECT o.*,l.title,l.seller,l.hidden,l.status AS listing_status,u.name AS bidder FROM offers o
        JOIN listings l ON l.id=o.listing JOIN users u ON u.id=o.buyer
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
        return one(
            c,
            """INSERT INTO offers(listing,buyer,amount) VALUES(:i,:b,:a)
        RETURNING *""",
            i=i,
            b=u["id"],
            a=data.amount,
        )


def close_pending(c, i):
    run(
        c,
        "UPDATE offers SET status='CLOSED' WHERE listing=:i AND status='PENDING'",
        i=i,
    )


@app.post("/offers/{oid}/{decision}")
def decide(oid: ID, decision: Literal["accept", "reject"], u=Me):
    with engine.begin() as c:
        i = one(c, "SELECT listing FROM offers WHERE id=:o", o=oid)["listing"]
        available(lock(c, i, u))
        offer = one(c, "SELECT * FROM offers WHERE id=:o", o=oid)
        if offer["status"] != "PENDING":
            raise HTTPException(409, "Offer already decided")
        accepting = decision == "accept"
        run(
            c,
            "UPDATE offers SET status=:s WHERE id=:o",
            s="ACCEPTED" if accepting else "REJECTED",
            o=oid,
        )
        if accepting:
            run(c, "UPDATE listings SET status='RESERVED' WHERE id=:i", i=i)
            close_pending(c, i)
    return True


@app.post("/listings/{i}/sold")
def sold(i: ID, u=Me):
    with engine.begin() as c:
        if lock(c, i, u)["status"] == "SOLD":
            raise HTTPException(409, "Already sold")
        run(c, "UPDATE listings SET status='SOLD' WHERE id=:i", i=i)
        close_pending(c, i)
    return True
