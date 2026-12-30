import asyncio

from fastapi import HTTPException, Query, WebSocket, WebSocketDisconnect
from pydantic import Field
from starlette.concurrency import run_in_threadpool

from auth import Input, Me, allowed, app, identify, origin
from catalog import ID, lock
from db import engine, notify, one, rows, run


class Note(Input):
    body: str = Field(min_length=1, max_length=2000)


@app.get("/favourites")
def favourites(u=Me):
    with engine.connect() as c:
        return list(
            run(
                c,
                "SELECT listing FROM favourites JOIN listings ON listing=id WHERE uid=:u AND NOT hidden",
                u=u["id"],
            ).scalars()
        )


@app.put("/favourites/{i}")
def save(i: ID, u=Me):
    with engine.begin() as c:
        lock(c, i)
        run(
            c,
            "INSERT INTO favourites VALUES(:u,:i) ON CONFLICT DO NOTHING",
            u=u["id"],
            i=i,
        )
    return True


@app.delete("/favourites/{i}")
def remove(i: ID, u=Me):
    with engine.begin() as c:
        run(c, "DELETE FROM favourites WHERE uid=:u AND listing=:i", u=u["id"], i=i)
    return True


@app.post("/listings/{i}/chat")
def start(i: ID, u=Me):
    with engine.begin() as c:
        item = lock(c, i)
        if item["seller"] == u["id"]:
            raise HTTPException(403, "Cannot message yourself")
        blocked = run(
            c,
            "SELECT 1 FROM user_blocks WHERE (blocker=:s AND blocked=:b) OR (blocker=:b AND blocked=:s)",
            s=item["seller"],
            b=u["id"],
        ).first()
        if blocked:
            raise HTTPException(403, "Messaging unavailable between these accounts")
        return one(
            c,
            "INSERT INTO conversations(listing,buyer) VALUES(:i,:u) ON CONFLICT(listing,buyer) DO UPDATE SET buyer=excluded.buyer RETURNING id",
            i=i,
            u=u["id"],
        )


@app.get("/chats/unread")
def unread_count(u=Me):
    with engine.connect() as c:
        row = one(
            c,
            """SELECT coalesce(sum(
                (SELECT count(*) FROM messages m
                 WHERE m.conversation=t.id AND m.sender<>:u
                 AND m.id > CASE WHEN t.buyer=:u THEN t.buyer_read_id ELSE t.seller_read_id END)
            ), 0) AS unread
            FROM conversations t JOIN listings l ON l.id=t.listing
            WHERE :u IN (t.buyer, l.seller)""",
            u=u["id"],
        )
        return {"unread": int(row["unread"])}


@app.get("/chats")
def inbox(u=Me):
    with engine.connect() as c:
        return rows(
            c,
            """SELECT t.id,t.listing,l.title,l.price,l.hidden,l.status AS listing_status,
            p.id AS other_id,p.name,p.avatar AS other_avatar,
            CASE WHEN t.buyer=:u THEN t.seller_read_id ELSE t.buyer_read_id END AS other_read_id,
            (SELECT body FROM messages WHERE conversation=t.id ORDER BY id DESC LIMIT 1) AS last,
            (SELECT created FROM messages WHERE conversation=t.id ORDER BY id DESC LIMIT 1) AS last_at,
            (SELECT count(*) FROM messages m WHERE m.conversation=t.id AND m.sender<>:u
             AND m.id > CASE WHEN t.buyer=:u THEN t.buyer_read_id ELSE t.seller_read_id END) AS unread
        FROM conversations t JOIN listings l ON l.id=t.listing
        JOIN users p ON p.id=CASE WHEN t.buyer=:u THEN seller ELSE buyer END
        WHERE :u IN (buyer,seller) ORDER BY (SELECT max(id) FROM messages WHERE conversation=t.id) DESC NULLS LAST""",
            u=u["id"],
        )


def participant(c, i, uid, writing=False):
    return one(
        c,
        """SELECT t.id,t.buyer,l.seller,l.title,l.hidden
        FROM conversations t JOIN listings l ON l.id=t.listing
        WHERE t.id=:i AND :u IN(t.buyer,l.seller)"""
        + (" FOR UPDATE OF t,l" if writing else ""),
        i=i,
        u=uid,
    )


def mark_read_tx(c, conv, uid):
    col = "buyer_read_id" if conv["buyer"] == uid else "seller_read_id"
    run(
        c,
        f"""UPDATE conversations
        SET {col}=greatest({col}, coalesce((SELECT max(id) FROM messages WHERE conversation=:i), 0))
        WHERE id=:i""",
        i=conv["id"],
    )


@app.post("/chats/{i}/read")
def mark_read(i: ID, u=Me):
    with engine.begin() as c:
        conv = participant(c, i, u["id"])
        mark_read_tx(c, conv, u["id"])
    return True


@app.post("/chats/{i}")
def send(i: ID, data: Note, u=Me):
    with engine.begin() as c:
        conv = participant(c, i, u["id"], True)
        if conv["hidden"]:
            raise HTTPException(409, "Conversation is read-only")
        other = conv["seller"] if conv["buyer"] == u["id"] else conv["buyer"]
        blocked = run(
            c,
            "SELECT 1 FROM user_blocks WHERE (blocker=:a AND blocked=:b) OR (blocker=:b AND blocked=:a)",
            a=u["id"],
            b=other,
        ).first()
        if blocked:
            raise HTTPException(403, "Messaging unavailable between these accounts")
        msg = one(
            c,
            "INSERT INTO messages(conversation,sender,body) VALUES(:i,:u,:b) RETURNING *",
            i=i,
            u=u["id"],
            b=data.body,
        )
        col = "buyer_read_id" if conv["buyer"] == u["id"] else "seller_read_id"
        run(c, f"UPDATE conversations SET {col}=:mid WHERE id=:i", mid=msg["id"], i=i)
        notify(
            c,
            other,
            "message",
            f"New message from {u['name']}",
            f"{conv['title']}: {data.body[:120]}",
            f"inbox/{i}",
        )
        return msg


@app.get("/chats/{i}")
def history(i: ID, after: int = Query(0, ge=0, le=2147483647), u=Me):
    with engine.begin() as c:
        conv = participant(c, i, u["id"])
        msgs = rows(
            c,
            "SELECT * FROM messages WHERE conversation=:i AND id>:a ORDER BY id LIMIT 200",
            i=i,
            a=after,
        )
        if msgs:
            mark_read_tx(c, conv, u["id"])
        return msgs


def updates(token, i, after):
    u = identify(token)
    if not u:
        raise HTTPException(401)
    return history(i, after, u)


@app.websocket("/live/{i}")
async def live(ws: WebSocket, i: ID, after: int = Query(0, ge=0, le=2147483647)):
    if ws.headers.get("origin") != origin or not allowed(ws.client.host, "socket", 60):
        return await ws.close(code=1008)
    token = ws.cookies.get("sid", "")
    connected = False
    try:
        while True:
            batch = await run_in_threadpool(updates, token, i, after)
            if not connected:
                await ws.accept()
                connected = True
            for msg in batch:
                await ws.send_json({**msg, "created": msg["created"].isoformat()})
                after = msg["id"]
            try:
                event = await asyncio.wait_for(ws.receive(), timeout=0.6)
                if event["type"] == "websocket.disconnect":
                    return
                return await ws.close(code=1008)
            except TimeoutError:
                pass
    except HTTPException:
        await ws.close(code=1008)
    except WebSocketDisconnect:
        pass
