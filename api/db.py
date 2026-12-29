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
