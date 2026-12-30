import hashlib
import logging
import os
import secrets
import smtplib
from email.message import EmailMessage

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from sqlalchemy.exc import IntegrityError

from db import engine, one, run

log = logging.getLogger("remarket.auth")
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


def allowed(ip, key, n):
    k = f"{ip}:{key}"
    with engine.begin() as c:
        if secrets.randbelow(50) == 0:
            run(
                c,
                "DELETE FROM rate_limits WHERE window_start < now() - interval '10 minutes'",
            )
        count = one(
            c,
            """INSERT INTO rate_limits(k, count, window_start)
            VALUES(:k, 1, now())
            ON CONFLICT (k) DO UPDATE SET
                count = CASE
                    WHEN rate_limits.window_start < now() - interval '60 seconds' THEN 1
                    ELSE rate_limits.count + 1
                END,
                window_start = CASE
                    WHEN rate_limits.window_start < now() - interval '60 seconds' THEN now()
                    ELSE rate_limits.window_start
                END
            RETURNING count""",
            k=k,
        )["count"]
        return count <= n


def send_mail(to_email: str, subject: str, body: str):
    host = os.getenv("SMTP_HOST", "")
    if not host:
        return
    port = int(os.getenv("SMTP_PORT", "1025"))
    sender = os.getenv("SMTP_FROM", "no-reply@remarket.local")
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(body)
    try:
        with smtplib.SMTP(host, port, timeout=3) as smtp:
            user_name = os.getenv("SMTP_USER", "")
            user_pass = os.getenv("SMTP_PASS", "")
            if user_name and user_pass:
                smtp.starttls()
                smtp.login(user_name, user_pass)
            smtp.send_message(msg)
    except OSError as exc:
        log.warning("SMTP delivery skipped: %s", exc)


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
            if req.url.path
            in (
                "/login",
                "/admin/login",
                "/register",
                "/listings",
                "/forgot-password",
                "/reset-password",
                "/resend-verification",
            )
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


class EmailInput(Input):
    email: EmailStr = Field(max_length=254)


class TokenInput(Input):
    token: str = Field(min_length=16, max_length=200)


class ResetInput(TokenInput):
    password: str = Field(min_length=10, max_length=128)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def issue_token(c, uid: int, purpose: str, hours: int) -> str:
    raw = secrets.token_urlsafe(32)
    run(
        c,
        "DELETE FROM auth_tokens WHERE (uid=:u AND purpose=:p) OR expires<=now()",
        u=uid,
        p=purpose,
    )
    run(
        c,
        f"INSERT INTO auth_tokens(digest,uid,purpose,expires) VALUES(:d,:u,:p,now()+interval '{hours} hours')",
        d=digest(raw),
        u=uid,
        p=purpose,
    )
    return raw


def identify(token, scope="market"):
    if not token:
        return None
    key = f"admin:{token}" if scope == "admin" else token
    with engine.connect() as c:
        row = (
            run(
                c,
                """SELECT id,name,email,admin,bio,city,state,avatar,privacy_hide_city,
                email_verified,suspended,created_at
                FROM users JOIN sessions ON uid=id WHERE digest=:d AND expires>now()""",
                d=digest(key),
            )
            .mappings()
            .first()
        )
        if not row or row["suspended"]:
            return None
        if scope == "admin" and not row["admin"]:
            return None
        d = dict(row)
        d.pop("suspended", None)
        return d


def user(req: Request):
    u = identify(req.cookies.get("sid", ""), "market")
    if not u:
        raise HTTPException(401, "Sign in to continue")
    return dict(u)


def admin_user(req: Request):
    u = identify(req.cookies.get("admin_sid", ""), "admin")
    if u:
        return dict(u)
    if identify(req.cookies.get("sid", ""), "market"):
        raise HTTPException(403, "Administrator required")
    raise HTTPException(401, "Admin sign in required")


Me = Depends(user)
AdminMe = Depends(admin_user)


def session(c, r, u, scope="market"):
    token = secrets.token_urlsafe(32)
    key = f"admin:{token}" if scope == "admin" else token
    cookie_name = "admin_sid" if scope == "admin" else "sid"
    run(c, "DELETE FROM sessions WHERE expires<=now()")
    run(
        c,
        "INSERT INTO sessions VALUES(:d,:id,now()+interval '12 hours')",
        d=digest(key),
        id=u["id"],
    )
    r.set_cookie(
        cookie_name,
        token,
        max_age=43200,
        httponly=True,
        secure=secure,
        samesite="lax",
    )
    return u


@app.post("/register")
def register(data: Register, r: Response):
    with engine.begin() as c:
        u = one(
            c,
            """INSERT INTO users(name,email,password) VALUES(:n,:e,:p)
            RETURNING id,name,email,admin,bio,city,state,avatar,privacy_hide_city,email_verified,created_at""",
            n=data.name,
            e=data.email.lower(),
            p=ph.hash(data.password),
        )
        tok = issue_token(c, u["id"], "verify", 24)
        session(c, r, u)
    send_mail(
        u["email"],
        "Verify your ReMarket email",
        f"Welcome to ReMarket!\n\nVerify your email at: {origin}/#verify-email?token={tok}\n\nThis link expires in 24 hours.",
    )
    return u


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


@app.post("/admin/login")
def admin_login(data: Login, r: Response):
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
        if not u.get("admin"):
            raise HTTPException(403, "Administrator required")
        u.pop("suspended", None)
        u.pop("suspended_reason", None)
        return session(c, r, u, "admin")


@app.post("/forgot-password")
def forgot_password(data: EmailInput):
    email = data.email.lower()
    tok = None
    with engine.begin() as c:
        u = (
            run(
                c,
                "SELECT id, suspended FROM users WHERE email=:e",
                e=email,
            )
            .mappings()
            .first()
        )
        if u and not u["suspended"]:
            tok = issue_token(c, u["id"], "reset", 1)
    if tok:
        send_mail(
            email,
            "Reset your ReMarket password",
            f"Reset your password at: {origin}/#reset-password?token={tok}\n\nThis link expires in 1 hour and can only be used once.",
        )
    return {
        "ok": True,
        "message": "If an account exists for that email, a reset link has been sent.",
    }


@app.post("/reset-password")
def reset_password(data: ResetInput):
    with engine.begin() as c:
        row = (
            run(
                c,
                """UPDATE auth_tokens SET used_at=now()
                WHERE digest=:d AND purpose='reset' AND used_at IS NULL AND expires>now()
                RETURNING uid""",
                d=digest(data.token),
            )
            .mappings()
            .first()
        )
        if not row:
            raise HTTPException(400, "Reset link is invalid or expired")
        run(
            c,
            "UPDATE users SET password=:p WHERE id=:u",
            p=ph.hash(data.password),
            u=row["uid"],
        )
        run(c, "DELETE FROM sessions WHERE uid=:u", u=row["uid"])
    return True


@app.post("/verify-email")
def verify_email(data: TokenInput):
    with engine.begin() as c:
        row = (
            run(
                c,
                """UPDATE auth_tokens SET used_at=now()
                WHERE digest=:d AND purpose='verify' AND used_at IS NULL AND expires>now()
                RETURNING uid""",
                d=digest(data.token),
            )
            .mappings()
            .first()
        )
        if not row:
            raise HTTPException(400, "Verification link is invalid or expired")
        run(c, "UPDATE users SET email_verified=true WHERE id=:u", u=row["uid"])
    return True


@app.post("/resend-verification")
def resend_verification(req: Request, data: EmailInput | None = None):
    current = identify(req.cookies.get("sid", ""))
    target_email = current["email"] if current else (data.email.lower() if data else "")
    tok = None
    if target_email:
        with engine.begin() as c:
            u = (
                run(
                    c,
                    "SELECT id, email_verified, suspended FROM users WHERE email=:e",
                    e=target_email,
                )
                .mappings()
                .first()
            )
            if u and not u["suspended"] and not u["email_verified"]:
                tok = issue_token(c, u["id"], "verify", 24)
    if tok:
        send_mail(
            target_email,
            "Verify your ReMarket email",
            f"Verify your email at: {origin}/#verify-email?token={tok}\n\nThis link expires in 24 hours.",
        )
    return {
        "ok": True,
        "message": "If the account is unverified, a verification link has been sent.",
    }


@app.get("/session")
def current_session(req: Request):
    account = identify(req.cookies.get("sid", ""), "market")
    return dict(account) if account else None


@app.get("/admin/session")
def current_admin_session(req: Request):
    account = identify(req.cookies.get("admin_sid", ""), "admin")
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


@app.post("/admin/logout")
def admin_logout(req: Request, r: Response):
    tok = req.cookies.get("admin_sid", "")
    if tok:
        with engine.begin() as c:
            run(
                c,
                "DELETE FROM sessions WHERE digest=:d",
                d=digest(f"admin:{tok}"),
            )
    r.delete_cookie("admin_sid", secure=secure, httponly=True)
    return True


@app.get("/health")
def health():
    with engine.connect() as c:
        return one(c, "SELECT count(*) AS categories FROM categories")
