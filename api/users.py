import re
from typing import Annotated
from uuid import uuid4

from fastapi import File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import Field

from auth import Input, Me, app, identify
from catalog import ID, photo, root, select
from db import engine, one, rows, run


class ProfileUpdate(Input):
    name: str = Field(min_length=2, max_length=60)
    bio: str = Field("", max_length=500)
    city: str = Field("", max_length=60)
    state: str = Field("", max_length=60)
    privacy_hide_city: bool = False


class UserReport(Input):
    reason: str = Field(min_length=5, max_length=500)


@app.put("/me")
def update_profile(data: ProfileUpdate, u=Me):
    with engine.begin() as c:
        return one(
            c,
            """UPDATE users
            SET name=:n, bio=:b, city=:ci, state=:st, privacy_hide_city=:ph
            WHERE id=:id
            RETURNING id,name,email,admin,bio,city,state,avatar,privacy_hide_city,email_verified,created_at""",
            id=u["id"],
            n=data.name,
            b=data.bio,
            ci=data.city,
            st=data.state,
            ph=data.privacy_hide_city,
        )


@app.post("/me/avatar")
def upload_avatar(avatar: Annotated[UploadFile, File()], u=Me):
    img = photo(avatar)
    img.thumbnail((512, 512))
    path = root / ("avatar-" + uuid4().hex + ".jpg")
    try:
        img.save(path, quality=87)
        with engine.begin() as c:
            old = one(c, "SELECT avatar FROM users WHERE id=:id", id=u["id"])["avatar"]
            row = one(
                c,
                """UPDATE users SET avatar=:a WHERE id=:id
                RETURNING id,name,email,admin,bio,city,state,avatar,privacy_hide_city,email_verified,created_at""",
                a=path.name,
                id=u["id"],
            )
        if old and re.fullmatch("avatar-[a-f0-9]{32}[.]jpg", old):
            (root / old).unlink(missing_ok=True)
        return row
    except Exception:
        path.unlink(missing_ok=True)
        raise


@app.get("/avatars/{name}")
def get_avatar(name: str):
    if not re.fullmatch("avatar-[a-f0-9]{32}[.]jpg", name):
        raise HTTPException(404, "Invalid avatar")
    with engine.connect() as c:
        one(c, "SELECT id FROM users WHERE avatar=:a AND NOT suspended", a=name)
    file_path = root / name
    if not file_path.is_file():
        raise HTTPException(404, "Avatar unavailable")
    return FileResponse(file_path)


@app.get("/users/{uid}")
def public_profile(uid: ID, req: Request):
    viewer = identify(req.cookies.get("sid", ""))
    with engine.connect() as c:
        seller = one(
            c,
            """SELECT id,name,bio,
            CASE WHEN privacy_hide_city THEN '' ELSE city END AS city,
            CASE WHEN privacy_hide_city THEN '' ELSE state END AS state,
            avatar,created_at,suspended
            FROM users WHERE id=:id""",
            id=uid,
        )
        if seller["suspended"]:
            raise HTTPException(404, "Account unavailable")
        listings = rows(
            c,
            select
            + "WHERE l.seller=:id AND NOT l.hidden AND l.status IN ('AVAILABLE','RESERVED','SOLD') ORDER BY l.id DESC LIMIT 24",
            id=uid,
        )
        stats = one(
            c,
            """SELECT
            count(*) FILTER (WHERE status='AVAILABLE' AND NOT hidden) AS active_count,
            count(*) FILTER (WHERE status='SOLD' AND NOT hidden) AS sold_count
            FROM listings WHERE seller=:id""",
            id=uid,
        )
        blocked = False
        if viewer and viewer["id"] != uid:
            blocked = bool(
                run(
                    c,
                    "SELECT 1 FROM user_blocks WHERE blocker=:v AND blocked=:u",
                    v=viewer["id"],
                    u=uid,
                ).first()
            )
        seller.pop("suspended", None)
        return {
            "user": seller,
            "stats": stats,
            "listings": listings,
            "blocked": blocked,
        }


@app.get("/blocks")
def list_blocks(u=Me):
    with engine.connect() as c:
        return rows(
            c,
            "SELECT b.blocked AS id, u.name, u.avatar, b.created FROM user_blocks b JOIN users u ON u.id=b.blocked WHERE b.blocker=:u ORDER BY b.created DESC",
            u=u["id"],
        )


@app.post("/users/{uid}/block")
def block_user(uid: ID, u=Me):
    if uid == u["id"]:
        raise HTTPException(422, "Cannot block yourself")
    with engine.begin() as c:
        one(c, "SELECT id FROM users WHERE id=:id", id=uid)
        run(
            c,
            "INSERT INTO user_blocks(blocker,blocked) VALUES(:me,:other) ON CONFLICT DO NOTHING",
            me=u["id"],
            other=uid,
        )
    return True


@app.delete("/users/{uid}/block")
def unblock_user(uid: ID, u=Me):
    with engine.begin() as c:
        run(
            c,
            "DELETE FROM user_blocks WHERE blocker=:me AND blocked=:other",
            me=u["id"],
            other=uid,
        )
    return True


@app.post("/users/{uid}/report")
def report_user(uid: ID, data: UserReport, u=Me):
    if uid == u["id"]:
        raise HTTPException(422, "Cannot report yourself")
    with engine.begin() as c:
        one(c, "SELECT id FROM users WHERE id=:id", id=uid)
        run(
            c,
            "INSERT INTO user_reports(reported_user,reporter,reason) VALUES(:u,:r,:rs)",
            u=uid,
            r=u["id"],
            rs=data.reason,
        )
    return True


@app.get("/notifications")
def list_notifications(u=Me):
    with engine.connect() as c:
        items = rows(
            c,
            "SELECT * FROM notifications WHERE uid=:u ORDER BY id DESC LIMIT 40",
            u=u["id"],
        )
        unread = one(
            c,
            "SELECT count(*) AS count FROM notifications WHERE uid=:u AND NOT read",
            u=u["id"],
        )["count"]
        return {"items": items, "unread": unread}


@app.post("/notifications/read")
def read_all_notifications(u=Me):
    with engine.begin() as c:
        run(
            c, "UPDATE notifications SET read=true WHERE uid=:u AND NOT read", u=u["id"]
        )
    return True


@app.post("/notifications/{nid}/read")
def read_notification(nid: ID, u=Me):
    with engine.begin() as c:
        run(
            c,
            "UPDATE notifications SET read=true WHERE id=:n AND uid=:u",
            n=nid,
            u=u["id"],
        )
    return True
