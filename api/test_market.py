import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from starlette.websockets import WebSocketDisconnect

import offers
from auth import identify, origin
from db import engine, one, run
from main import app
from seed import seed

headers = {"X-ReMarket": "1", "Origin": origin}
password = "DemoMarket!42"
item = {
    "title": "Maple desk",
    "description": "Solid hardwood",
    "condition": "Good",
    "city": "Kochi",
    "category": 2,
    "price": 4500,
}
image = Path("photos/1.jpg").read_bytes()


def client():
    return TestClient(app, headers=headers)


@pytest.fixture(scope="session")
def people(database):
    result = {}
    for name in ["buyer", "seller", "buyer2", "seller2", "admin"]:
        c = client()
        r = c.post(
            "/login",
            json={"email": name + "@remarket.example.com", "password": password},
        )
        assert r.status_code == 200, r.text
        if name == "admin":
            ar = c.post(
                "/admin/login",
                json={"email": name + "@remarket.example.com", "password": password},
            )
            assert ar.status_code == 200, ar.text
        result[name] = c
    return result


def publish(c, fields=item, photo=image):
    return c.post(
        "/listings",
        data={"data": json.dumps(fields)},
        files={"photos": ("../../cam.jpg", photo, "image/jpeg")},
    )


@pytest.fixture
def listing(people):
    r = publish(people["seller"])
    assert r.status_code == 200, r.text
    return "/listings/" + str(r.json()["id"])


def bid(c, path, n=3000):
    return c.post(path + "/offers", json={"amount": n})


def offer(c, path):
    return "/offers/" + str(bid(c, path).json()["id"])


def states(path):
    with engine.connect() as c:
        return list(
            run(
                c,
                "SELECT status FROM offers WHERE listing=:i ORDER BY id",
                i=int(path.split("/")[-1]),
            ).scalars()
        )


def test_seed_repeatable():
    seed()
    with engine.connect() as c:
        assert run(c, "SELECT count(*) FROM users").scalar() == 11
    assert len(client().get("/categories").json()) == 8
    assert client().get("/health").status_code == 200


def test_demo_catalogue(people):
    from catalog import root

    query = """SELECT demo_key,condition,category,seller,city,
       ARRAY(SELECT path FROM images WHERE listing=l.id AND synthetic ORDER BY id)
       FROM listings l WHERE demo_key IS NOT NULL ORDER BY demo_key"""
    with engine.connect() as c:
        before = run(c, query).all()
        seed()
        assert before == run(c, query).all()
    assert [r[0] for r in before] == list(range(1, 65))
    assert [len({r[i] for r in before}) for i in range(1, 5)] == [4, 8, 8, 8]
    for key, *_, paths in before:
        assert [(root / p).read_bytes() for p in paths] == [
            (Path("photos") / f"{key}{suffix}.jpg").read_bytes()
            for suffix in ("", "-detail")
        ]
    i = publish(people["seller"], dict(item, condition="Poor")).json()["id"]
    result = client().get(f"/listings/{i}").json()
    assert result["demo_key"] is None and not result["synthetic"]


def test_register_logout():
    c = client()
    user = {"email": "Name@example.com", "password": password, "name": "Test person"}
    r = c.post("/register", json=user)
    assert r.status_code == 200 and "password" not in r.json() and not r.json()["admin"]
    assert "httponly" in r.headers["set-cookie"].lower()
    assert c.get("/me").json()["email"] == "name@example.com"
    token = c.cookies["sid"]
    assert c.post("/register", json=user).status_code == 409
    assert c.post("/logout").is_success and identify(token) is None
    assert c.get("/me").status_code == 401


@pytest.mark.parametrize(
    "field,value",
    [("email", "bad"), ("password", "short"), ("admin", True), ("name", "   ")],
)
def test_invalid_account(field, value):
    assert (
        client()
        .post(
            "/register",
            json={
                "name": "Jane",
                "password": password,
                "email": "a@example.com",
                field: value,
            },
        )
        .status_code
        == 422
    )


def test_unknown_account_checks_password(people, monkeypatch):
    import auth

    verified = []
    original = auth.ph.verify

    def verify(self, encoded, password):
        verified.append(encoded)
        return original(encoded, password)

    monkeypatch.setattr(type(auth.ph), "verify", verify)
    c = client()
    credentials = {"password": "invalid123456"}
    for email in ["absent@example.com", "buyer@remarket.example.com"]:
        response = c.post("/login", json={**credentials, "email": email})
        assert response.status_code == 401
        assert response.json() == {"detail": "Check your email and password"}
        assert "set-cookie" not in response.headers
    assert len(verified) == 2
    assert verified[0] == auth.dummy_hash != verified[1]


def test_wrong_password(people):
    assert (
        client()
        .post(
            "/login",
            json={"email": "buyer@remarket.example.com", "password": "invalid123456"},
        )
        .status_code
        == 401
    )


def test_expiry():
    c = client()
    c.post(
        "/register",
        json={"name": "Jo", "password": password, "email": "expire@example.com"},
    )
    with engine.begin() as db:
        run(
            db,
            "UPDATE sessions SET expires=now() WHERE uid=(SELECT id FROM users WHERE name='Jo')",
        )
    assert c.get("/me").status_code == 401


def test_rate_limit():
    c = client()
    for _ in range(15):
        assert c.post("/login", json={}).status_code == 422
    assert c.post("/login", json={}).status_code == 429


def test_csrf():
    assert TestClient(app).post("/logout").status_code == 403
    assert (
        client()
        .post("/logout", headers={"origin": "https://other.example"})
        .status_code
        == 403
    )


def test_size():
    assert (
        client().post("/logout", headers={"content-length": "16000001"}).status_code
        == 413
    )


@pytest.mark.parametrize(
    "path",
    [
        "/me",
        "/offers",
        "/chats",
        "/reports",
        "/favourites",
        "/listings?scope=mine",
        "/listings?scope=saved",
    ],
)
def test_anonymous(path):
    assert client().get(path).status_code == 401


@pytest.mark.parametrize(
    "field,value",
    [
        ("title", " "),
        ("description", ""),
        ("category", -1),
        ("condition", "New"),
        ("price", 0),
        ("price", 2.1),
        ("city", "\x00X"),
        ("seller", 4),
    ],
)
def test_invalid_listing(people, field, value):
    assert publish(people["seller"], {**item, field: value}).status_code == 422


@pytest.mark.parametrize(
    "content,status",
    [(b"MZfake", 422), (b"<svg/>", 422), (b"", 413), (b"X" * 5000001, 413)],
)
def test_invalid_photos(people, content, status):
    assert publish(people["seller"], photo=content).status_code == status


def test_photo_required(people):
    assert (
        people["seller"].post("/listings", data={"data": json.dumps(item)}).status_code
        == 422
    )


def test_gallery(people, listing):
    c = people["seller"]
    filename = c.get(listing).json()["photos"][0]
    assert len(filename) == 36 and c.get("/images/" + filename).content.startswith(
        b"\xff\xd8"
    )
    assert c.get("/images/bad.exe").status_code == 404
    r = c.put(
        listing,
        data={"data": json.dumps({**item, "price": 5000})},
        files={"photos": ("other.jpg", image)},
    )
    assert r.status_code == 200 and c.get(listing).json()["price"] == 5000
    assert c.get("/images/" + filename).status_code == 404


def test_ownership(people, listing):
    c = people["seller2"]
    assert c.put(listing, data={"data": json.dumps(item)}).status_code == 403
    assert c.post(listing + "/sold").status_code == 403


def test_discovery(listing):
    c = client()
    path = "/listings?q=MAPLE&category=2&city=kochi&low=4500&high=4500"
    r = c.get(path).json()["items"]
    assert r and all(x["title"] == "Maple desk" and x["price"] == 4500 for x in r)
    assert not c.get(path.replace("kochi", "Delhi")).json()["items"]
    assert c.get("/listings").json()["more"]
    assert c.get("/listings?page=2").json()["items"]


@pytest.mark.parametrize(
    "query", ["page=0", "low=10&high=5", "category=-1", "scope=admin", "low=2.5"]
)
def test_invalid_filters(query):
    assert client().get("/listings?" + query).status_code == 422


@pytest.mark.parametrize("amount", [0, -1, 1.5, "100", True, 1000000000])
def test_bad_bid(people, listing, amount):
    assert bid(people["buyer"], listing, amount).status_code == 422


def test_self_bid(people, listing):
    assert bid(people["seller"], listing).status_code == 403


def test_duplicate_and_rebid(people, listing):
    o = offer(people["buyer"], listing)
    assert bid(people["buyer"], listing).status_code == 409
    assert people["seller"].post(o + "/reject").is_success
    assert people["seller"].post(o + "/accept").status_code == 409
    assert bid(people["buyer"], listing).is_success
    assert states(listing) == ["REJECTED", "PENDING"]


@pytest.mark.parametrize("role", ["admin", "seller2", "buyer2"])
def test_private_offers(people, listing, role):
    o = offer(people["buyer"], listing)
    c = people[role]
    assert all("/offers/" + str(x["id"]) != o for x in c.get("/offers").json())
    assert c.post(o + "/accept").status_code == 403
    assert c.post(o + "/reject").status_code == 403


def test_accept(people, listing):
    o = offer(people["buyer"], listing)
    bid(people["buyer2"], listing)
    c = people["seller"]
    assert c.post(o + "/accept").is_success
    assert c.get(listing).json()["status"] == "RESERVED"
    assert states(listing) == ["ACCEPTED", "CLOSED"]
    assert c.post(o + "/accept").status_code == 409
    assert bid(people["buyer2"], listing).status_code == 409
    assert c.post(listing + "/sold").is_success
    assert states(listing) == ["ACCEPTED", "CLOSED"]


def test_direct_sale(people, listing):
    bid(people["buyer"], listing)
    c = people["seller"]
    assert c.post(listing + "/sold").is_success
    assert c.post(listing + "/sold").status_code == 409
    assert bid(people["buyer2"], listing).status_code == 409
    assert states(listing) == ["CLOSED"]


def test_rollback(people, listing, monkeypatch):
    o = offer(people["buyer"], listing)

    def fail(c, i):
        raise RuntimeError("test failure")

    monkeypatch.setattr(offers, "close_pending", fail)
    with pytest.raises(RuntimeError, match="test failure"):
        people["seller"].post(o + "/accept")
    assert states(listing) == ["PENDING"]
    assert client().get(listing).json()["status"] == "AVAILABLE"


def test_unique_winner(people, listing):
    for name in ["buyer", "buyer2"]:
        bid(people[name], listing)
    with pytest.raises(IntegrityError), engine.begin() as c:
        run(
            c,
            "UPDATE offers SET status='ACCEPTED' WHERE listing=:i",
            i=int(listing.split("/")[-1]),
        )
    assert states(listing) == ["PENDING", "PENDING"]


@pytest.mark.parametrize("race", ["accept", "bid", "sale"])
def test_race(people, listing, monkeypatch, race):
    a = offer(people["buyer"], listing)
    if race == "accept":
        b = offer(people["buyer2"], listing)
    barrier = Barrier(2, timeout=15)
    pids = set()
    original = offers.lock

    def sync(c, *args):
        pids.add(one(c, "SELECT pg_backend_pid() AS pid")["pid"])
        barrier.wait()
        return original(c, *args)

    monkeypatch.setattr(offers, "lock", sync)
    seller = people["seller"]
    with ThreadPoolExecutor(2) as pool:
        x = pool.submit(
            seller.post, listing + "/sold" if race == "sale" else a + "/accept"
        )
        y = (
            pool.submit(seller.post, b + "/accept")
            if race == "accept"
            else pool.submit(bid, people["buyer2"], listing)
        )
        results = [x.result().status_code, y.result().status_code]
    assert len(pids) == 2
    if race == "accept":
        assert sorted(results) == [200, 409]
    else:
        assert results in ([200, 200], [200, 409])
    s = states(listing)
    assert s.count("ACCEPTED") == int(race != "sale") and "PENDING" not in s
    assert client().get(listing).json()["status"] == (
        "SOLD" if race == "sale" else "RESERVED"
    )


def test_favourite(people, listing):
    c = people["buyer"]
    i = int(listing.split("/")[-1])
    for _ in range(2):
        assert c.put("/favourites/" + str(i)).is_success
    assert (
        i in c.get("/favourites").json()
        and i not in people["buyer2"].get("/favourites").json()
    )
    assert c.get("/listings?scope=saved").json()["items"][0]["id"] == i
    assert c.delete("/favourites/" + str(i)).is_success
    assert i not in c.get("/favourites").json()


@pytest.fixture
def thread(people, listing):
    c = people["buyer"]
    t = c.post(listing + "/chat").json()["id"]
    assert c.post(listing + "/chat").json()["id"] == t
    return str(t)


@pytest.mark.parametrize("role", ["buyer2", "seller2", "admin"])
def test_private_chat(people, thread, role):
    c = people[role]
    assert c.get("/chats/" + thread).status_code == 404
    assert c.post("/chats/" + thread, json={"body": "hello"}).status_code == 404
    assert all(str(t["id"]) != thread for t in c.get("/chats").json())
    with pytest.raises(WebSocketDisconnect), c.websocket_connect("/live/" + thread):
        pytest.fail("Private socket accepted")


def test_live_delivery(people, thread):
    b, s = people["buyer"], people["seller"]
    path = "/chats/" + thread
    with s.websocket_connect("/live/" + thread) as ws:
        m = b.post(path, json={"body": "hello"}).json()
        assert ws.receive_json()["id"] == m["id"]
        assert s.get(path).json() == [m]
    n = s.post(path, json={"body": "reply"}).json()
    with b.websocket_connect("/live/" + thread + "?after=" + str(m["id"])) as ws:
        assert ws.receive_json()["id"] == n["id"]


def test_origin(people, thread):
    with (
        pytest.raises(WebSocketDisconnect),
        people["buyer"].websocket_connect(
            "/live/" + thread, headers={"origin": "https://other.example"}
        ),
    ):
        pytest.fail("Wrong origin")


def test_chat_validation(people, thread, listing):
    assert (
        people["buyer"].post("/chats/" + thread, json={"body": " "}).status_code == 422
    )
    assert people["seller"].post(listing + "/chat").status_code == 403


def test_admin_required(people, listing):
    assert people["buyer"].get("/reports").status_code == 403
    assert people["seller"].post(listing + "/hide").status_code == 403
    assert people["admin"].post(listing + "/hide").status_code == 404


def test_moderation(people, listing, thread):
    b, a = people["buyer"], people["admin"]
    body = {"reason": "Wrong category"}
    img = b.get(listing).json()["photos"][0]
    bid(b, listing)
    assert b.post(listing + "/report", json=body).is_success
    assert b.post(listing + "/report", json=body).status_code == 409
    assert a.get("/reports").json()[0]["reason"] == body["reason"]
    assert a.post(listing + "/hide").is_success
    assert a.post(listing + "/hide").status_code == 409
    assert states(listing) == ["CLOSED"]
    assert bid(b, listing).status_code == 409
    assert (
        b.get(listing).status_code == 404 and b.get("/images/" + img).status_code == 404
    )
    assert b.post("/chats/" + thread, json={"body": "hello"}).status_code == 409
    assert all(
        str(x["id"]) != listing.split("/")[-1]
        for x in b.get("/listings").json()["items"]
    )


def test_session_probe():
    c = client()
    assert c.get("/session").json() is None
    account = c.post(
        "/register",
        json={"email": "probe@example.com", "name": "Test User", "password": password},
    ).json()
    assert c.get("/session").json() == account
    c.post("/logout")
    assert c.get("/session").json() is None


def test_delete_access_and_history(people, listing, thread):
    seller, buyer = people["seller"], people["buyer"]
    item = buyer.get(listing).json()
    i = item["id"]
    buyer.put(f"/favourites/{i}")
    assert bid(buyer, listing).is_success
    assert buyer.delete(listing).status_code == 403
    assert people["admin"].delete(listing).status_code == 403
    assert client().delete(listing).status_code == 401
    assert seller.delete(listing).is_success
    assert seller.delete(listing).status_code == 409
    assert seller.get(listing).status_code == 404
    assert buyer.get("/images/" + item["photos"][0]).status_code == 404
    assert i not in buyer.get("/favourites").json()
    assert states(listing) == ["CLOSED"]
    assert bid(buyer, listing).status_code == 409
    assert buyer.get("/chats/" + thread).is_success
    assert buyer.post("/chats/" + thread, json={"body": "blocked"}).status_code == 409


def test_reserved_delete_and_sale_history(people, listing):
    seller, buyer = people["seller"], people["buyer"]
    o = offer(buyer, listing)
    assert seller.post(o + "/accept").is_success
    assert seller.delete(listing).status_code == 409
    assert seller.post(listing + "/sold").is_success
    record = buyer.get("/offers").json()[0]
    assert record["status"] == "ACCEPTED" and record["listing_status"] == "SOLD"
    assert seller.delete(listing).is_success
    assert states(listing) == ["ACCEPTED"]


def test_simultaneous_buyers(people, listing):
    gate = Barrier(2, timeout=10)

    def submit(role):
        gate.wait()
        return bid(people[role], listing).status_code

    with ThreadPoolExecutor(2) as pool:
        assert list(pool.map(submit, ["buyer", "buyer2"])) == [200, 200]
    assert states(listing) == ["PENDING", "PENDING"]


def test_profile_avatar_and_public_seller(people, listing):
    seller, buyer = people["seller"], people["buyer"]
    sid = seller.get("/me").json()["id"]
    upd = seller.put(
        "/me",
        json={
            "name": "Mira Updated",
            "bio": "Trusted camera seller",
            "city": "Bengaluru",
            "state": "Karnataka",
            "privacy_hide_city": True,
        },
    )
    assert upd.status_code == 200 and upd.json()["name"] == "Mira Updated"
    av = seller.post("/me/avatar", files={"avatar": ("av.jpg", image, "image/jpeg")})
    assert av.status_code == 200 and av.json()["avatar"]
    assert buyer.get("/avatars/" + av.json()["avatar"]).status_code == 200
    assert buyer.get("/avatars/invalid.jpg").status_code == 404
    pub = buyer.get(f"/users/{sid}").json()
    assert pub["user"]["city"] == ""
    assert pub["stats"]["active_count"] >= 1


def test_user_blocking_and_reporting(people, listing, thread):
    seller, buyer = people["seller"], people["buyer"]
    sid = seller.get("/me").json()["id"]
    assert seller.post(f"/users/{sid}/block").status_code == 422
    assert (
        seller.post(f"/users/{sid}/report", json={"reason": "Self"}).status_code == 422
    )
    assert buyer.post(f"/users/{sid}/block").is_success
    assert len(buyer.get("/blocks").json()) == 1
    lid = int(listing.split("/")[-1])
    assert all(x["id"] != lid for x in buyer.get("/listings").json()["items"])
    assert bid(buyer, listing).status_code == 403
    assert buyer.post(listing + "/chat").status_code == 403
    assert buyer.post("/chats/" + thread, json={"body": "hi"}).status_code == 403
    assert buyer.delete(f"/users/{sid}/block").is_success
    assert buyer.post(
        f"/users/{sid}/report", json={"reason": "Suspicious behaviour"}
    ).is_success


def test_drafts_reordering_and_lifecycle(people):
    seller, buyer = people["seller"], people["buyer"]
    draft_payload = json.dumps(
        {
            "title": "Draft Tripod",
            "description": "Aluminium tripod in good shape",
            "category": 1,
            "condition": "Good",
            "city": "Pune",
            "state": "Maharashtra",
            "locality": "Kothrud",
            "price": 1500,
            "negotiable": False,
            "usage_age": "1 year",
            "defects": "None",
            "specs": {"Brand": "Manfrotto"},
            "status": "DRAFT",
        }
    )
    res = seller.post("/listings", data={"data": draft_payload})
    assert res.status_code == 200
    did = res.json()["id"]
    assert buyer.get(f"/listings/{did}").status_code == 404
    assert seller.get(f"/listings/{did}").status_code == 200
    assert (
        seller.post(f"/listings/{did}/status", json={"action": "publish"}).status_code
        == 422
    )
    pub_payload = json.dumps(
        {
            "title": "Published Tripod",
            "description": "Aluminium tripod with bag",
            "category": 1,
            "condition": "Good",
            "city": "Pune",
            "price": 1600,
            "status": "AVAILABLE",
        }
    )
    assert seller.put(
        f"/listings/{did}",
        data={"data": pub_payload},
        files=[
            ("photos", ("a.jpg", image, "image/jpeg")),
            ("photos", ("b.jpg", image, "image/jpeg")),
        ],
    ).is_success
    photos = seller.get(f"/listings/{did}").json()["photos"]
    assert len(photos) == 2
    reorder_payload = json.dumps(
        {
            "title": "Published Tripod",
            "description": "Aluminium tripod with bag",
            "category": 1,
            "condition": "Good",
            "city": "Pune",
            "price": 1600,
            "status": "AVAILABLE",
            "keep_photos": [photos[1], photos[0]],
        }
    )
    assert seller.put(f"/listings/{did}", data={"data": reorder_payload}).is_success
    assert seller.get(f"/listings/{did}").json()["photos"] == [photos[1], photos[0]]
    assert seller.post(
        f"/listings/{did}/status", json={"action": "deactivate"}
    ).is_success
    assert buyer.get(f"/listings/{did}").status_code == 404
    assert seller.post(
        f"/listings/{did}/status", json={"action": "activate"}
    ).is_success
    assert seller.post(f"/listings/{did}/status", json={"action": "renew"}).is_success
    assert seller.post(f"/listings/{did}/sold").is_success
    assert seller.post(f"/listings/{did}/status", json={"action": "relist"}).is_success
    assert seller.get(f"/listings/{did}").json()["status"] == "AVAILABLE"


def test_search_suggest_related_and_analytics(people, listing):
    seller, buyer = people["seller"], people["buyer"]
    assert buyer.get("/listings/suggest?q=x").json() == []
    assert len(buyer.get("/listings/suggest?q=Camera").json()) >= 1
    assert isinstance(buyer.get(listing + "/related").json(), list)
    asc = buyer.get("/listings?sort=price_asc").json()["items"]
    assert [x["price"] for x in asc] == sorted(x["price"] for x in asc)
    desc = buyer.get("/listings?sort=price_desc").json()["items"]
    assert [x["price"] for x in desc] == sorted(
        (x["price"] for x in desc), reverse=True
    )
    analytics = seller.get("/listings/analytics").json()
    assert analytics["summary"]["active"] >= 1


def test_counteroffer_withdraw_and_history(people, listing):
    seller, buyer, buyer2 = people["seller"], people["buyer"], people["buyer2"]
    oid = offer(buyer, listing)
    assert buyer.post(oid + "/counter", json={"amount": 750}).status_code == 403
    assert seller.post(
        oid + "/counter", json={"amount": 750, "note": "Meet halfway"}
    ).is_success
    assert seller.post(oid + "/counter", json={"amount": 760}).status_code == 409
    assert buyer.post(oid + "/accept").is_success
    hist = buyer.get(oid + "/history").json()
    assert [e["event_type"] for e in hist] == ["CREATED", "COUNTERED", "ACCEPTED"]
    assert buyer2.get(oid + "/history").status_code == 403

    # Test withdrawal on a fresh listing
    l2 = "/listings/" + str(publish(seller).json()["id"])
    oid2 = offer(buyer, l2)
    assert seller.post(oid2 + "/withdraw").status_code == 403
    assert buyer.post(oid2 + "/withdraw").is_success
    assert buyer.post(oid2 + "/withdraw").status_code == 409


def test_unread_read_receipts_and_notifications(people, listing, thread):
    seller, buyer = people["seller"], people["buyer"]
    before = seller.get("/chats/unread").json()["unread"]
    assert buyer.post("/chats/" + thread, json={"body": "Is it available?"}).is_success
    assert seller.get("/chats/unread").json()["unread"] == before + 1
    assert seller.get("/notifications").json()["unread"] >= 1
    assert seller.get("/chats/" + thread).is_success
    assert seller.post("/chats/" + thread + "/read").is_success
    assert seller.get("/chats/unread").json()["unread"] == before
    assert seller.post("/notifications/read").is_success
    assert seller.get("/notifications").json()["unread"] == 0


def test_admin_console_suspension_and_audit(people, listing):
    admin, seller, buyer, buyer2 = (
        people["admin"],
        people["seller"],
        people["buyer"],
        people["buyer2"],
    )
    sid = seller.get("/me").json()["id"]
    aid = admin.get("/me").json()["id"]
    assert buyer.get("/admin/analytics").status_code == 403
    assert admin.get("/admin/analytics").status_code == 200
    assert len(admin.get("/admin/users").json()) >= 3
    assert len(admin.get("/admin/listings").json()) >= 1
    assert (
        admin.post(f"/admin/users/{aid}/suspend", json={"reason": "no"}).status_code
        == 422
    )

    # Report listing and dismiss, then report again / hide & unhide
    assert buyer.post(listing + "/report", json={"reason": "Check item"}).is_success
    rid = admin.get("/reports").json()[0]["id"]
    assert admin.post(listing + "/hide").is_success
    lid = listing.split("/")[-1]
    assert admin.post(f"/admin/listings/{lid}/unhide").is_success
    assert admin.post(f"/admin/listings/{lid}/unhide").status_code == 409
    assert (
        admin.post(
            f"/admin/reports/{rid}/resolve",
            json={"status": "DISMISSED", "note": "Already resolved"},
        ).status_code
        == 409
    )

    # User report + suspension + session invalidation
    assert buyer2.post(
        f"/users/{sid}/report", json={"reason": "Repeated spam"}
    ).is_success
    urid = admin.get("/admin/user-reports").json()[0]["id"]
    assert admin.post(
        f"/admin/user-reports/{urid}/resolve",
        json={"status": "RESOLVED", "note": "Warning issued"},
    ).is_success
    assert admin.post(
        f"/admin/users/{sid}/suspend", json={"reason": "Repeated spam"}
    ).is_success
    assert seller.get("/me").status_code == 401
    assert (
        client()
        .post(
            "/login",
            json={"email": "seller@remarket.example.com", "password": password},
        )
        .status_code
        == 403
    )
    assert admin.post(f"/admin/users/{sid}/unsuspend").is_success
    assert seller.post(
        "/login",
        json={"email": "seller@remarket.example.com", "password": password},
    ).is_success
    assert len(admin.get("/admin/audit-logs").json()) >= 3


def test_password_recovery_and_email_verification(database, monkeypatch):
    sent = []
    import auth

    monkeypatch.setattr(
        auth, "send_mail", lambda to, subj, body: sent.append((to, subj, body))
    )
    c = client()
    reg = c.post(
        "/register",
        json={
            "email": "verify_me@example.com",
            "name": "Verify User",
            "password": password,
        },
    )
    assert reg.status_code == 200 and reg.json()["email_verified"] is False
    assert len(sent) == 1
    verify_tok = sent[0][2].split("token=")[1].splitlines()[0]
    assert c.post("/verify-email", json={"token": verify_tok}).is_success
    assert c.get("/me").json()["email_verified"] is True
    # Single-use token cannot be reused
    assert c.post("/verify-email", json={"token": verify_tok}).status_code == 400

    # Forgot password (same response for unknown and known emails)
    unknown = c.post("/forgot-password", json={"email": "nobody@example.com"})
    known = c.post("/forgot-password", json={"email": "verify_me@example.com"})
    assert unknown.status_code == 200 and known.status_code == 200
    assert unknown.json() == known.json()
    reset_tok = sent[-1][2].split("token=")[1].splitlines()[0]
    new_pw = "NewSecurePass!99"
    assert c.post(
        "/reset-password", json={"token": reset_tok, "password": new_pw}
    ).is_success
    # Active session revoked and token single-use
    assert c.get("/me").status_code == 401
    assert (
        c.post(
            "/reset-password", json={"token": reset_tok, "password": new_pw}
        ).status_code
        == 400
    )
    assert (
        c.post(
            "/login", json={"email": "verify_me@example.com", "password": new_pw}
        ).status_code
        == 200
    )


def test_persistent_rate_limiting_and_location_discovery(people):
    buyer = people["buyer"]
    assert buyer.post("/resend-verification").is_success
    # Verify PostgreSQL rate_limits table persists across calls
    with engine.connect() as c:
        before = run(c, "SELECT count(*) FROM rate_limits").scalar()
        assert before >= 1

    # Location discovery with Bengaluru coordinates (12.9716, 77.5946)
    res = buyer.get("/listings?lat=12.9716&lon=77.5946&radius_km=50&sort=distance")
    assert res.status_code == 200
    items = res.json()["items"]
    assert len(items) >= 1
    assert all(x["distance_km"] is not None and x["distance_km"] <= 50 for x in items)
    assert buyer.get("/listings?lat=999&lon=77.5").status_code == 422


def test_security_edge_paths_and_smtp(people, listing, monkeypatch):
    import auth

    seller, buyer, admin = people["seller"], people["buyer"], people["admin"]
    # Exercise send_mail SMTP + STARTTLS + OSError fallback without network
    called = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=3):
            called.append((host, port))

        def __enter__(self):
            return self

        def __exit__(self, *a):
            pass

        def starttls(self):
            called.append("starttls")

        def login(self, u, p):
            called.append(("login", u))

        def send_message(self, msg):
            called.append(("sent", msg["To"]))

    monkeypatch.setenv("SMTP_HOST", "smtp.example.test")
    monkeypatch.setenv("SMTP_USER", "u")
    monkeypatch.setenv("SMTP_PASS", "p")
    monkeypatch.setattr(auth.smtplib, "SMTP", FakeSMTP)
    auth.send_mail("a@example.com", "Subj", "Body")
    assert ("sent", "a@example.com") in called

    def fail_smtp(*a, **kw):
        raise OSError("refused")

    monkeypatch.setattr(auth.smtplib, "SMTP", fail_smtp)
    auth.send_mail("a@example.com", "Subj", "Body")

    # Resend verification for unverified user + invalid tokens
    c = client()
    c.post(
        "/register",
        json={"email": "unver@example.com", "name": "Unver", "password": password},
    )
    assert c.post(
        "/resend-verification", json={"email": "unver@example.com"}
    ).is_success
    assert c.post("/verify-email", json={"token": "x" * 20}).status_code == 400
    assert (
        c.post(
            "/reset-password", json={"token": "x" * 20, "password": password}
        ).status_code
        == 400
    )

    # Catalog validation & status transition guards
    too_many_specs = dict(item, specs={f"k{i}": "v" for i in range(21)})
    assert publish(seller, too_many_specs).status_code == 422
    lid = int(listing.split("/")[-1])
    assert (
        seller.post(f"/listings/{lid}/status", json={"action": "publish"}).status_code
        == 409
    )
    assert (
        seller.post(f"/listings/{lid}/status", json={"action": "activate"}).status_code
        == 409
    )
    assert (
        seller.post(f"/listings/{lid}/status", json={"action": "relist"}).status_code
        == 409
    )
    assert (
        seller.put(
            f"/listings/{lid}",
            data={"data": json.dumps(dict(item, keep_photos=[]))},
        ).status_code
        == 422
    )
    assert seller.post(
        f"/listings/{lid}/status", json={"action": "deactivate"}
    ).is_success
    assert (
        seller.post(
            f"/listings/{lid}/status", json={"action": "deactivate"}
        ).status_code
        == 409
    )
    assert seller.post(
        f"/listings/{lid}/status", json={"action": "activate"}
    ).is_success

    # Single notification read, admin report dismiss, and suspended profile 404
    assert offer(buyer, listing).startswith("/offers/")
    nid = seller.get("/notifications").json()["items"][0]["id"]
    assert seller.post(f"/notifications/{nid}/read").is_success
    assert buyer.post(listing + "/report", json={"reason": "Dismiss check"}).is_success
    rid = admin.get("/reports").json()[0]["id"]
    assert admin.post(
        f"/admin/reports/{rid}/resolve",
        json={"status": "DISMISSED", "note": "Ok"},
    ).is_success
    sid = seller.get("/me").json()["id"]
    assert admin.post(f"/admin/users/{sid}/suspend", json={"reason": "test"}).is_success
    assert buyer.get(f"/users/{sid}").status_code == 404
    assert admin.post(f"/admin/users/{sid}/unsuspend").is_success


def test_admin_portal_auth_and_session_isolation(database):
    lid = 1
    anon = client()
    assert anon.get("/admin/session").json() is None
    for method, path in [
        ("GET", "/reports"),
        ("GET", "/admin/analytics"),
        ("GET", "/admin/users"),
        ("GET", "/admin/listings"),
        ("GET", "/admin/user-reports"),
        ("GET", "/admin/audit-logs"),
        ("POST", f"/listings/{lid}/hide"),
    ]:
        assert anon.request(method, path).status_code == 401

    # Normal user cannot log in via /admin/login and cannot access admin routes.
    buyer = client()
    assert (
        buyer.post(
            "/admin/login",
            json={"email": "buyer@remarket.example.com", "password": password},
        ).status_code
        == 403
    )
    assert "admin_sid" not in buyer.cookies
    assert (
        buyer.post(
            "/login",
            json={"email": "buyer@remarket.example.com", "password": password},
        ).status_code
        == 200
    )
    assert buyer.get("/admin/session").json() is None
    assert buyer.get("/reports").status_code == 403
    assert buyer.get("/admin/analytics").status_code == 403
    assert buyer.post(f"/listings/{lid}/hide").status_code == 403

    # Copying a marketplace sid cookie into admin_sid does not grant admin access.
    forged = client()
    forged.cookies.set("admin_sid", buyer.cookies.get("sid", ""))
    assert forged.get("/admin/session").json() is None
    assert forged.get("/admin/analytics").status_code == 401

    # Logging in via /login as admin does not grant admin_sid access.
    market_only_admin = client()
    assert (
        market_only_admin.post(
            "/login",
            json={"email": "admin@remarket.example.com", "password": password},
        ).status_code
        == 200
    )
    assert market_only_admin.get("/admin/session").json() is None
    assert market_only_admin.get("/admin/analytics").status_code == 403

    # Logging in via /admin/login sets only admin_sid, not marketplace sid.
    admin_only = client()
    assert (
        admin_only.post(
            "/admin/login",
            json={"email": "admin@remarket.example.com", "password": password},
        ).status_code
        == 200
    )
    assert admin_only.get("/session").json() is None
    assert admin_only.get("/me").status_code == 401
    assert (
        admin_only.get("/admin/session").json()["email"] == "admin@remarket.example.com"
    )
    assert admin_only.get("/admin/analytics").status_code == 200

    # Same browser/client holds isolated buyer marketplace session and admin session.
    dual = client()
    assert (
        dual.post(
            "/login",
            json={"email": "buyer@remarket.example.com", "password": password},
        ).status_code
        == 200
    )
    assert (
        dual.post(
            "/admin/login",
            json={"email": "admin@remarket.example.com", "password": password},
        ).status_code
        == 200
    )
    assert dual.get("/session").json()["email"] == "buyer@remarket.example.com"
    assert dual.get("/admin/session").json()["email"] == "admin@remarket.example.com"
    assert dual.get("/admin/analytics").status_code == 200

    # Admin logout clears admin_sid while keeping buyer marketplace session intact.
    assert dual.post("/admin/logout").status_code == 200
    assert dual.get("/admin/session").json() is None
    assert dual.get("/admin/analytics").status_code == 403
    assert dual.get("/session").json()["email"] == "buyer@remarket.example.com"

    # Marketplace logout clears sid while keeping admin_sid intact.
    assert (
        dual.post(
            "/admin/login",
            json={"email": "admin@remarket.example.com", "password": password},
        ).status_code
        == 200
    )
    assert dual.post("/logout").status_code == 200
    assert dual.get("/session").json() is None
    assert dual.get("/admin/session").json()["email"] == "admin@remarket.example.com"
    assert dual.get("/admin/analytics").status_code == 200
