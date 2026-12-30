import os

from fastapi import HTTPException
from sqlalchemy import create_engine, text

engine = create_engine(os.environ["DATABASE_URL"], pool_pre_ping=True)


def run(c, sql, **params):
    return c.execute(text(sql), params)


def rows(c, sql, **params):
    return [dict(r) for r in run(c, sql, **params).mappings()]


def one(c, sql, **params):
    result = run(c, sql, **params).mappings().first()
    if not result:
        raise HTTPException(404, "Resource unavailable or private")
    return dict(result)


def notify(c, uid, kind, title, body="", link=""):
    run(
        c,
        "INSERT INTO notifications(uid,kind,title,body,link) VALUES(:u,:k,:t,:b,:l)",
        u=uid,
        k=kind,
        t=title[:140],
        b=body[:400],
        l=link[:200],
    )


def audit(c, actor, action, target_type, target_id, details=""):
    run(
        c,
        "INSERT INTO audit_logs(actor,action,target_type,target_id,details) VALUES(:a,:act,:tt,:tid,:d)",
        a=actor,
        act=action,
        tt=target_type,
        tid=target_id,
        d=details[:500],
    )
