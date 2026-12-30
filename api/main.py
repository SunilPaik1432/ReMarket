from fastapi import HTTPException
from pydantic import Field

import chat  # noqa: F401
from auth import Input, Me, app
from catalog import ID, lock
from db import engine, one, rows, run
from offers import close_pending


class Report(Input):
    reason: str = Field(min_length=5, max_length=500)


@app.post("/listings/{i}/report")
def report(i: ID, data: Report, u=Me):
    with engine.begin() as c:
        lock(c, i)
        run(
            c,
            "INSERT INTO reports(listing,reporter,reason) VALUES(:i,:u,:r)",
            i=i,
            u=u["id"],
            r=data.reason,
        )
    return True


@app.delete("/listings/{i}")
def delete_listing(i: ID, u=Me):
    with engine.begin() as c:
        item = lock(c, i, u)
        if item["status"] == "RESERVED":
            raise HTTPException(409, "Complete the reserved sale before deleting")
        # Keep the row for the parties' private history and moderation records.
        run(c, "UPDATE listings SET hidden=true, deleted_at=now() WHERE id=:i", i=i)
        close_pending(c, i)
        run(c, "DELETE FROM favourites WHERE listing=:i", i=i)
    return True


def admin(u):
    if not u["admin"]:
        raise HTTPException(403, "Administrator required")


@app.get("/reports")
def reports(u=Me):
    admin(u)
    with engine.connect() as c:
        return rows(
            c,
            "SELECT r.*,l.title,l.hidden,l.deleted_at,l.status AS listing_status FROM reports r JOIN listings l ON l.id=listing ORDER BY r.id DESC",
        )


@app.post("/listings/{i}/hide")
def hide(i: ID, u=Me):
    admin(u)
    with engine.begin() as c:
        lock(c, i)
        one(c, "SELECT id FROM reports WHERE listing=:i", i=i)
        run(c, "UPDATE listings SET hidden=true WHERE id=:i", i=i)
        close_pending(c, i)
    return True
