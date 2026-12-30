"""Local demonstration data. Never reconcile inventory by title or ID alone."""

import csv
import hashlib
import json
import os
import shutil
from pathlib import Path
from uuid import uuid4

from auth import ph
from catalog import coords_for, root
from db import engine, one, rows, run

HERE = Path(__file__).parent
ACCOUNTS = [
    ("admin", "Aditi Shah"),
    ("buyer", "Kabir Rao"),
    ("buyer2", "Sara Roy"),
    ("seller", "Mira Sen"),
    ("seller2", "Dev Kumar"),
    ("seller3", "Neha Iyer"),
    ("seller4", "Arjun Das"),
    ("seller5", "Farah Khan"),
    ("seller6", "Rohan Nair"),
    ("seller7", "Isha Patel"),
    ("seller8", "Vikram Rao"),
]
CITIES = [
    "Bengaluru",
    "Mumbai",
    "Pune",
    "Delhi",
    "Hyderabad",
    "Kochi",
    "Ahmedabad",
    "Chennai",
]
CITY_META = {
    "Bengaluru": ("Karnataka", "Indiranagar"),
    "Mumbai": ("Maharashtra", "Bandra West"),
    "Pune": ("Maharashtra", "Kothrud"),
    "Delhi": ("Delhi", "Saket"),
    "Hyderabad": ("Telangana", "Madhapur"),
    "Kochi": ("Kerala", "Kakkanad"),
    "Ahmedabad": ("Gujarat", "Navrangpura"),
    "Chennai": ("Tamil Nadu", "Adyar"),
}
SUBCATS = {
    "Electronics": "Gadgets & Audio",
    "Furniture": "Home Furniture",
    "Outdoors": "Sports & Outdoors",
    "Home": "Home & Decor",
    "Music": "Musical Instruments",
    "Accessories": "Bags & Watches",
    "Vehicles": "Two-Wheelers",
    "Appliances": "Kitchen & Home",
}


def account(c, role, name):
    return one(
        c,
        "INSERT INTO users(name,email,password,admin,email_verified) VALUES(:n,:e,:p,:a,true) RETURNING id",
        n=name,
        e=role + "@remarket.example.com",
        p=ph.hash("DemoMarket!42"),
        a=role == "admin",
    )["id"]


def legacy_items(c):
    # The original seed inserted all 24 listings in one transaction (same now()).
    originals = json.loads((HERE / "legacy.json").read_text(encoding="utf-8-sig"))
    matches = {}
    candidates = rows(
        c,
        """
        SELECT l.*,u.email,ARRAY(SELECT path FROM images WHERE listing=l.id) AS paths
        FROM listings l JOIN users u ON u.id=l.seller
        WHERE l.created IN (SELECT created FROM listings GROUP BY created HAVING count(*)=24)
        AND u.email IN ('seller@remarket.example.com','seller2@remarket.example.com')
        AND NOT l.hidden AND l.demo_key IS NULL FOR UPDATE OF l
    """,
    )
    for row in candidates:
        if len(row["paths"]) != 1:
            continue
        path = root / row["paths"][0]
        for key, item in enumerate(originals, 1):
            expected = dict(
                item,
                city=["Bengaluru", "Mumbai", "Pune", "Delhi", "Chennai"][(key - 1) % 5],
                condition=["Good", "Like new", "Fair"][(key - 1) % 3],
                email=ACCOUNTS[3 + (key - 1) % 2][0] + "@remarket.example.com",
            )
            digest = expected.pop("digest")
            if (
                all(row[k] == v for k, v in expected.items())
                and path.is_file()
                and hashlib.sha256(path.read_bytes()).hexdigest() == digest
            ):
                matches[key] = row
    return matches


def add_photos(c, key, listing, created):
    for suffix in ("", "-detail"):
        source = HERE / "photos" / f"{key}{suffix}.jpg"
        path = root / (uuid4().hex + ".jpg")
        with path.open("xb") as dest:
            created.append(path)
            with source.open("rb") as src:
                shutil.copyfileobj(src, dest)
        run(
            c,
            "INSERT INTO images(listing,path,synthetic) VALUES(:i,:p,true)",
            i=listing,
            p=path.name,
        )


def enrich_demo(c):
    demo_rows = rows(
        c,
        """SELECT l.id, l.demo_key, l.city, l.condition, l.title, l.description, k.name AS kind
        FROM listings l JOIN categories k ON k.id=l.category
        WHERE l.demo_key IS NOT NULL AND (l.state='' OR l.lat IS NULL)""",
    )
    for r in demo_rows:
        st, loc = CITY_META.get(r["city"], ("India", "Central"))
        lat, lon = coords_for(r["city"])
        sub = SUBCATS.get(r["kind"], r["kind"])
        tl = r["title"].lower()
        if "phone" in tl:
            sub = "Smartphones"
        elif "laptop" in tl or "macbook" in tl:
            sub = "Laptops"
        elif "camera" in tl:
            sub = "Cameras & Lenses"
        elif "headphone" in tl:
            sub = "Audio & Headphones"
        elif "guitar" in tl or "ukulele" in tl:
            sub = "String Instruments"
        elif "sofa" in tl or "chair" in tl:
            sub = "Seating"
        elif "desk" in tl or "stool" in tl:
            sub = "Tables & Desks"
        elif "bike" in tl or "cycle" in tl:
            sub = "Bicycles"
        elif "scooter" in tl:
            sub = "Scooters"
        age = {
            "Like new": "Under 1 year",
            "Good": "1 to 3 years",
            "Fair": "3 to 5 years",
            "Poor": "4+ years",
        }.get(r["condition"], "1 to 3 years")
        defects = (
            "None disclosed; light handling only"
            if r["condition"] == "Like new"
            else "Normal cosmetic wear as described"
            if r["condition"] == "Good"
            else "Visible wear / minor defects noted in description"
        )
        specs = json.dumps(
            {
                "Condition": r["condition"],
                "Usage": age,
                "Warranty": "No active warranty",
            }
        )
        run(
            c,
            """UPDATE listings
            SET state=:st, locality=:loc, subcategory=:sub, usage_age=:age, defects=:defects,
                specs=CAST(:sp AS jsonb), lat=:lat, lon=:lon
            WHERE id=:id""",
            st=st,
            loc=loc,
            sub=sub,
            age=age,
            defects=defects,
            sp=specs,
            lat=lat,
            lon=lon,
            id=r["id"],
        )
    # Clean legacy seed-only presentation without changing users' own edits.
    run(
        c,
        """UPDATE listings SET specs=specs-'Origin'
        WHERE demo_key IS NOT NULL AND specs->>'Origin'='Synthetic demo item'""",
    )
    for idx, (role, _) in enumerate(ACCOUNTS[3:]):
        city = CITIES[idx % len(CITIES)]
        st, _ = CITY_META[city]
        run(
            c,
            """UPDATE users
            SET city=:city, state=:st,
                bio=CASE WHEN bio='' THEN 'Interested in pre-owned items.' ELSE bio END
            WHERE email=:e AND city=''""",
            city=city,
            st=st,
            e=role + "@remarket.example.com",
        )
        run(
            c,
            """UPDATE users SET bio='Interested in pre-owned items.'
            WHERE email=:e AND bio='Verified local demo seller on ReMarket.'""",
            e=role + "@remarket.example.com",
        )


def populate(c, created):
    run(c, "SELECT pg_advisory_xact_lock(71234)")
    if run(c, "SELECT 1 FROM listings WHERE demo_key IS NOT NULL LIMIT 1").first():
        enrich_demo(c)
        return
    fresh = not run(c, "SELECT 1 FROM users LIMIT 1").first()
    legacy = {} if fresh else legacy_items(c)
    if not fresh and not legacy:
        return
    if fresh:
        users = [account(c, *a) for a in ACCOUNTS[:5]]
        sellers = users[3:]
    else:
        sellers = [
            one(
                c,
                "SELECT id FROM users WHERE email=:e",
                e=role + "@remarket.example.com",
            )["id"]
            for role, _ in ACCOUNTS[3:5]
        ]
    for role, name in ACCOUNTS[5:]:
        if not run(
            c, "SELECT 1 FROM users WHERE email=:e", e=role + "@remarket.example.com"
        ).first():
            sellers.append(account(c, role, name))
    categories = {r["name"]: r["id"] for r in rows(c, "SELECT id,name FROM categories")}
    with (HERE / "inventory.tsv").open(encoding="utf-8-sig") as f:
        inventory = {int(r["key"]): r for r in csv.DictReader(f, delimiter="\t")}
    ids = {}
    # Preserve old IDs including existing links, conversations and offers.
    for key in [*range(24, 0, -1), *range(len(inventory), 24, -1)]:
        if not fresh and key <= 24 and key not in legacy:
            continue
        product = inventory[key]
        slot = (
            (key - 1) % 2
            if key <= 24
            else ((key - 25) * 3 + (key - 25) // 8 + 2) % len(sellers)
        )
        fields = dict(
            title=product["title"],
            category=categories[product["category"]],
            condition=product["condition"],
            price=int(product["price"]),
            description=product["description"],
            city=CITIES[slot],
            key=key,
        )
        if key in legacy:
            i = legacy[key]["id"]
            run(
                c,
                """UPDATE listings SET title=:title,category=:category,price=:price,
                description=:description,city=:city,condition=:condition,demo_key=:key WHERE id=:i""",
                i=i,
                **fields,
            )
            # Never unlink files in the existing upload volume.
            run(c, "DELETE FROM images WHERE listing=:i", i=i)
        else:
            i = one(
                c,
                """INSERT INTO listings(seller,title,category,price,description,city,condition,status,demo_key)
              VALUES(:seller,:title,:category,:price,:description,:city,:condition,:status,:key) RETURNING id""",
                seller=sellers[slot],
                status={8: "RESERVED", 12: "SOLD"}.get(key, "AVAILABLE"),
                **fields,
            )["id"]
        ids[key] = i
        add_photos(c, key, i, created)
    enrich_demo(c)
    if fresh:
        sample_activity(c, ids, users)


def seed():
    if os.getenv("APP_ENV") != "demo":
        raise RuntimeError("Demo mode only")
    created = []
    try:
        with engine.begin() as c:
            populate(c, created)
    except Exception:
        for path in created:
            path.unlink(missing_ok=True)
        raise


def sample_activity(c, ids, users):
    for j, b, a, s in [
        (8, 1, 15100, "ACCEPTED"),
        (1, 1, 26000, "PENDING"),
        (1, 2, 27500, "PENDING"),
        (3, 2, 5000, "REJECTED"),
    ]:
        run(
            c,
            "INSERT INTO offers(listing,buyer,amount,status) VALUES(:i,:b,:a,:s)",
            i=ids[j],
            b=users[b],
            a=a,
            s=s,
        )
    for j, b in [(1, 1), (2, 2)]:
        t = one(
            c,
            "INSERT INTO conversations(listing,buyer) VALUES(:i,:b) RETURNING id",
            i=ids[j],
            b=users[b],
        )["id"]
        run(
            c,
            "INSERT INTO messages(conversation,sender,body) VALUES(:t,:b,'Can I pick this up on Saturday?'),(:t,:s,'Yes, after 11 works for me.')",
            t=t,
            b=users[b],
            s=users[b + 2],
        )
    run(
        c,
        "INSERT INTO reports(listing,reporter,reason) VALUES(:i,:b,'Please check the description against the photo.')",
        i=ids[21],
        b=users[1],
    )
    run(c, "INSERT INTO favourites VALUES(:b,:i)", b=users[1], i=ids[4])


if __name__ == "__main__":
    seed()
