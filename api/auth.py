import hashlib
import os
import secrets
import time
from collections import defaultdict, deque
from threading import Lock

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from sqlalchemy.exc import IntegrityError

from db import engine, one, run

app = FastAPI(title="ReMarket")
origin = os.environ["WEB_ORIGIN"]
secure = os.environ.get("APP_ENV", "production") != "demo"
if secure and ":local_demo_only@" in os.environ["DATABASE_URL"]:
    raise RuntimeError("Change the demo database password")
if secure and not origin.startswith("https://"):
    raise RuntimeError("HTTPS required")
ph = PasswordHasher()
# Keep negative logins on the same Argon2 path without a usable account.
dummy_hash = ph.hash(secrets.token_urlsafe(32))
limits = defaultdict(deque)
mutex = Lock()


def allowed(ip, key, n):
    with mutex:
        now = time.monotonic()
        q = limits[ip, key]
        while q and q[0] < now - 60:
            q.popleft()
        if len(q) >= n:
            return False
        q.append(now)
        return True


@app.middleware("http")
async def guard(req: Request, call_next):
    if req.method not in ("GET", "HEAD", "OPTIONS"):
        if (
            req.headers.get("origin", origin) != origin
            or req.headers.get("x-remarket") != "1"
        ):
            return JSONResponse({"detail": "Untrusted request origin"}, 403)
        size = req.headers.get("content-length", "0")
        if (
            not size.isdigit()
            or len(size) > 9
            or int(size) > 16000000
            or "transfer-encoding" in req.headers
        ):
            return JSONResponse(
                {"detail": "Send at most 16 MB with a content length"}, 413
            )
        group = (
            req.url.path
            if req.url.path in ("/login", "/register", "/listings")
            else "write"
        )
        if not allowed(req.client.host, group, 15 if group != "write" else 90):
            return JSONResponse({"detail": "Slow down and retry in a minute"}, 429)
    response = await call_next(req)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Cache-Control"] = "no-store"
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type", "X-ReMarket"],
)


@app.exception_handler(RequestValidationError)
async def invalid(req, e):
    err = e.errors()[0]
    return JSONResponse({"detail": f"{err['loc'][-1]} — {err['msg']}"}, 422)


@app.exception_handler(IntegrityError)
async def duplicate(req, e):
    return JSONResponse(
        {
            "detail": "Entry already exists or is invalid. Refresh and check your details."
        },
        409,
    )


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("*", mode="before")
    @classmethod
    def clean(cls, v, info):
        if isinstance(v, str):
            if "\x00" in v:
                raise ValueError("Invalid character")
            if info.field_name != "password":
                return v.strip()
        return v


class Login(Input):
    email: EmailStr = Field(max_length=254)
    password: str = Field(min_length=10, max_length=128)


class Register(Login):
    name: str = Field(min_length=2, max_length=60)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def identify(token):
    with engine.connect() as c:
        row = (
            run(
                c,
                """SELECT id,name,email,admin,bio,city,state,avatar,privacy_hide_city,suspended,created_at
                FROM users JOIN sessions ON uid=id WHERE digest=:d AND expires>now()""",
                d=digest(token),
            )
            .mappings()
            .first()
        )
        if not row or row["suspended"]:
            return None
        d = dict(row)
        d.pop("suspended", None)
        return d


def user(req: Request):
    u = identify(req.cookies.get("sid", ""))
    if not u:
        raise HTTPException(401, "Sign in to continue")
    return dict(u)


Me = Depends(user)


def session(c, r, u):
    token = secrets.token_urlsafe(32)
    run(c, "DELETE FROM sessions WHERE expires<=now()")
    run(
        c,
        "INSERT INTO sessions VALUES(:d,:id,now()+interval '12 hours')",
        d=digest(token),
        id=u["id"],
    )
    r.set_cookie(
        "sid", token, max_age=43200, httponly=True, secure=secure, samesite="lax"
    )
    return u


@app.post("/register")
def register(data: Register, r: Response):
    with engine.begin() as c:
        u = one(
            c,
            """INSERT INTO users(name,email,password) VALUES(:n,:e,:p)
            RETURNING id,name,email,admin,bio,city,state,avatar,privacy_hide_city,created_at""",
            n=data.name,
            e=data.email.lower(),
            p=ph.hash(data.password),
        )
        return session(c, r, u)


@app.post("/login")
def login(data: Login, r: Response):
    with engine.begin() as c:
        u = (
            run(c, "SELECT * FROM users WHERE email=:e", e=data.email.lower())
            .mappings()
            .first()
        )
        u = dict(u) if u else {}
        try:
            ph.verify(u.pop("password", dummy_hash), data.password)
        except VerifyMismatchError:
            raise HTTPException(401, "Check your email and password")
        if not u:
            raise HTTPException(401, "Check your email and password")
        if u.get("suspended"):
            reason = u.get("suspended_reason") or "Contact administrator"
            raise HTTPException(403, f"Account suspended: {reason}")
        u.pop("suspended", None)
        u.pop("suspended_reason", None)
        return session(c, r, u)


@app.get("/session")
def current_session(req: Request):
    account = identify(req.cookies.get("sid", ""))
    return dict(account) if account else None


@app.get("/me")
def profile(u=Me):
    return u


@app.post("/logout")
def logout(req: Request, r: Response):
    with engine.begin() as c:
        run(
            c,
            "DELETE FROM sessions WHERE digest=:d",
            d=digest(req.cookies.get("sid", "")),
        )
    r.delete_cookie("sid", secure=secure, httponly=True)
    return True


@app.get("/health")
def health():
    with engine.connect() as c:
        return one(c, "SELECT count(*) AS categories FROM categories")
