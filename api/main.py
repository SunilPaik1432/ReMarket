from typing import Literal

from fastapi import HTTPException, Query
from pydantic import Field

import chat  # noqa: F401
import users  # noqa: F401
from auth import Input, Me, app
from catalog import ID, lock
from db import audit, engine, notify, one, rows, run
from offers import close_pending


class Report(Input):
    reason: str = Field(min_length=5, max_length=500)


class ModerationNote(Input):
    reason: str = Field("", max_length=300)


class ReportResolution(Input):
    status: Literal["RESOLVED", "DISMISSED"]
    note: str = Field("", max_length=500)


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
            """SELECT r.*,l.title,l.hidden,l.deleted_at,l.status AS listing_status,
            rep.name AS reporter_name, sel.name AS seller_name, l.seller
            FROM reports r
            JOIN listings l ON l.id=r.listing
            JOIN users rep ON rep.id=r.reporter
            JOIN users sel ON sel.id=l.seller
            ORDER BY r.id DESC""",
        )


@app.post("/listings/{i}/hide")
def hide(i: ID, u=Me):
    admin(u)
    with engine.begin() as c:
        item = lock(c, i)
        one(c, "SELECT id FROM reports WHERE listing=:i", i=i)
        run(c, "UPDATE listings SET hidden=true WHERE id=:i", i=i)
        run(
            c,
            "UPDATE reports SET status='RESOLVED', resolved_by=:a, resolved_at=now(), resolution_note='Listing hidden' WHERE listing=:i AND status='OPEN'",
            a=u["id"],
            i=i,
        )
        close_pending(c, i)
        audit(c, u["id"], "HIDE_LISTING", "listing", i, item["title"])
        notify(
            c,
            item["seller"],
            "moderation",
            f"Listing hidden: {item['title']}",
            "An administrator hid this listing following a report.",
            "mine",
        )
    return True


@app.post("/admin/listings/{i}/unhide")
def unhide(i: ID, u=Me):
    admin(u)
    with engine.begin() as c:
        item = one(c, "SELECT * FROM listings WHERE id=:i FOR UPDATE", i=i)
        if item["deleted_at"]:
            raise HTTPException(409, "Deleted listings cannot be restored")
        if not item["hidden"]:
            raise HTTPException(409, "Listing is already visible")
        run(c, "UPDATE listings SET hidden=false WHERE id=:i", i=i)
        audit(c, u["id"], "UNHIDE_LISTING", "listing", i, item["title"])
    return True


@app.post("/admin/reports/{rid}/resolve")
def resolve_report(rid: ID, data: ReportResolution, u=Me):
    admin(u)
    with engine.begin() as c:
        rep = one(c, "SELECT * FROM reports WHERE id=:r FOR UPDATE", r=rid)
        if rep["status"] != "OPEN":
            raise HTTPException(409, "Report already resolved")
        run(
            c,
            "UPDATE reports SET status=:s, resolution_note=:n, resolved_by=:a, resolved_at=now() WHERE id=:r",
            s=data.status,
            n=data.note,
            a=u["id"],
            r=rid,
        )
        audit(c, u["id"], f"REPORT_{data.status}", "report", rid, data.note)
    return True


@app.get("/admin/user-reports")
def user_reports(u=Me):
    admin(u)
    with engine.connect() as c:
        return rows(
            c,
            """SELECT ur.*, ru.name AS reported_name, ru.suspended, rep.name AS reporter_name
            FROM user_reports ur
            JOIN users ru ON ru.id=ur.reported_user
            JOIN users rep ON rep.id=ur.reporter
            ORDER BY ur.id DESC""",
        )


@app.post("/admin/user-reports/{rid}/resolve")
def resolve_user_report(rid: ID, data: ReportResolution, u=Me):
    admin(u)
    with engine.begin() as c:
        rep = one(c, "SELECT * FROM user_reports WHERE id=:r FOR UPDATE", r=rid)
        if rep["status"] != "OPEN":
            raise HTTPException(409, "Report already resolved")
        run(
            c,
            "UPDATE user_reports SET status=:s, resolution_note=:n, resolved_by=:a, resolved_at=now() WHERE id=:r",
            s=data.status,
            n=data.note,
            a=u["id"],
            r=rid,
        )
        audit(c, u["id"], f"USER_REPORT_{data.status}", "user_report", rid, data.note)
    return True


@app.get("/admin/users")
def admin_users(q: str = Query("", max_length=100), u=Me):
    admin(u)
    with engine.connect() as c:
        return rows(
            c,
            """SELECT u.id,u.name,u.email,u.admin,u.city,u.state,u.suspended,u.suspended_reason,u.created_at,
            (SELECT count(*) FROM listings l WHERE l.seller=u.id AND NOT l.hidden) AS listings_count,
            (SELECT count(*) FROM user_reports ur WHERE ur.reported_user=u.id) AS reports_count
            FROM users u
            WHERE :q='' OR strpos(lower(u.name||' '||u.email), lower(:q))>0
            ORDER BY u.id ASC""",
            q=q.strip(),
        )


@app.post("/admin/users/{uid}/suspend")
def suspend_user(uid: ID, data: ModerationNote, u=Me):
    admin(u)
    if uid == u["id"]:
        raise HTTPException(422, "Cannot suspend your own account")
    with engine.begin() as c:
        target = one(c, "SELECT * FROM users WHERE id=:id FOR UPDATE", id=uid)
        if target["admin"]:
            raise HTTPException(403, "Cannot suspend an administrator")
        run(
            c,
            "UPDATE users SET suspended=true, suspended_reason=:r WHERE id=:id",
            id=uid,
            r=data.reason or "Policy violation",
        )
        run(c, "DELETE FROM sessions WHERE uid=:id", id=uid)
        audit(
            c,
            u["id"],
            "SUSPEND_USER",
            "user",
            uid,
            data.reason or "Policy violation",
        )
    return True


@app.post("/admin/users/{uid}/unsuspend")
def unsuspend_user(uid: ID, u=Me):
    admin(u)
    with engine.begin() as c:
        one(c, "SELECT id FROM users WHERE id=:id FOR UPDATE", id=uid)
        run(
            c,
            "UPDATE users SET suspended=false, suspended_reason='' WHERE id=:id",
            id=uid,
        )
        audit(c, u["id"], "UNSUSPEND_USER", "user", uid, "Restored account")
    return True


@app.get("/admin/listings")
def admin_listings(
    q: str = Query("", max_length=100),
    status: str = Query("", max_length=20),
    u=Me,
):
    admin(u)
    with engine.connect() as c:
        return rows(
            c,
            """SELECT l.id,l.title,l.price,l.city,l.status,l.hidden,l.deleted_at,l.views,l.created,
            u.name AS owner,k.name AS kind
            FROM listings l JOIN users u ON u.id=l.seller JOIN categories k ON k.id=l.category
            WHERE (:q='' OR strpos(lower(l.title||' '||u.name||' '||l.city), lower(:q))>0)
            AND (:st='' OR l.status=:st)
            ORDER BY l.id DESC LIMIT 100""",
            q=q.strip(),
            st=status.strip().upper(),
        )


@app.get("/admin/analytics")
def admin_analytics(u=Me):
    admin(u)
    with engine.connect() as c:
        totals = one(
            c,
            """SELECT
            (SELECT count(*) FROM users) AS total_users,
            (SELECT count(*) FROM users WHERE suspended) AS suspended_users,
            (SELECT count(*) FROM listings WHERE NOT hidden AND status='AVAILABLE') AS active_listings,
            (SELECT count(*) FROM listings WHERE NOT hidden AND status='RESERVED') AS reserved_listings,
            (SELECT count(*) FROM listings WHERE NOT hidden AND status='SOLD') AS sold_listings,
            (SELECT count(*) FROM listings WHERE hidden) AS hidden_listings,
            (SELECT count(*) FROM offers) AS total_offers,
            (SELECT count(*) FROM offers WHERE status='ACCEPTED') AS accepted_offers,
            (SELECT count(*) FROM messages) AS total_messages,
            (SELECT count(*) FROM reports WHERE status='OPEN') AS open_reports,
            (SELECT count(*) FROM user_reports WHERE status='OPEN') AS open_user_reports""",
        )
        by_category = rows(
            c,
            """SELECT k.name, count(l.id) AS count
            FROM categories k LEFT JOIN listings l ON l.category=k.id AND NOT l.hidden
            GROUP BY k.id, k.name ORDER BY count DESC, k.name""",
        )
        return {"totals": totals, "by_category": by_category}


@app.get("/admin/audit-logs")
def admin_audit_logs(u=Me):
    admin(u)
    with engine.connect() as c:
        return rows(
            c,
            """SELECT a.*, u.name AS actor_name
            FROM audit_logs a JOIN users u ON u.id=a.actor
            ORDER BY a.id DESC LIMIT 100""",
        )
