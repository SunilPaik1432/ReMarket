import os
import shutil
from uuid import uuid4

from auth import ph
from catalog import root
from db import engine, one, run

products = [
    ("DSLR camera kit", 1, 28900, "Includes two lenses and a padded carry case."),
    ("Tufted accent chair", 2, 5400, "Ivory upholstery with brass stud detailing."),
    (
        "Single speed city bike",
        3,
        8600,
        "Light steel frame, tuned brakes and fresh tyres.",
    ),
    (
        "Wireless headphones",
        1,
        3200,
        "Black over-ear set with cushioned pads and charging cable.",
    ),
    (
        "Acoustic guitar pair",
        5,
        11500,
        "Two warm sounding guitars from my home studio.",
    ),
    (
        "Minimal white watch",
        6,
        1850,
        "Clean dial with a soft strap. Battery replaced recently.",
    ),
    (
        "Silver notebook computer",
        1,
        24000,
        "13 inch display, 8 GB RAM, 256 GB SSD. Charger included.",
    ),
    (
        "Forest velvet sofa",
        2,
        16500,
        "Three seats with solid wooden legs. Local pickup only.",
    ),
    (
        "Everyday laptop backpack",
        6,
        1200,
        "Navy fabric, zipped pocket and padded laptop sleeve.",
    ),
    ("Acoustic guitar", 5, 6300, "Light spruce top with fresh strings and a soft bag."),
    ("Matte desk lamp", 4, 850, "Adjustable metal shade. Includes warm LED bulb."),
    (
        "Compact smartphone",
        1,
        7400,
        "64 GB model with screen protector. Factory reset.",
    ),
    ("Red running shoes", 3, 2100, "Size UK 8. Breathable mesh for short runs."),
    (
        "MacBook with charger",
        1,
        36500,
        "Aluminium body with backlit keyboard and 512 GB storage.",
    ),
    (
        "Studio headphones",
        5,
        4100,
        "Closed backs and adjustable headband for tracking vocals.",
    ),
    ("Black knit trainers", 3, 1750, "UK 9, flexible soles and lightweight uppers."),
    ("Leather strap watch", 6, 4600, "Classic analog dial with stitched brown strap."),
    (
        "Vintage film camera",
        1,
        8900,
        "35mm body with a sharp prime lens, tested with film.",
    ),
    ("White pendant light", 4, 1550, "Powder coated shade with a metre of cord."),
    ("Wraparound sunglasses", 6, 950, "Dark lenses, lightweight frame and hard case."),
    ("Perfume bottle", 4, 450, "Empty decorative glass bottle for a vanity shelf."),
    ("Milk and Honey", 4, 220, "Paperback poetry collection, no markings inside."),
    (
        "Blue hooded jacket",
        3,
        1450,
        "Medium size with a drawstring hood and roomy pockets.",
    ),
    ("Wooden stool", 2, 1150, "Compact natural wood stool for a breakfast counter."),
]


def seed():
    if os.getenv("APP_ENV") != "demo":
        raise RuntimeError("Demo mode only")
    with engine.begin() as c:
        run(c, "SELECT pg_advisory_xact_lock(71234)")
        if run(c, "SELECT 1 FROM users LIMIT 1").first():
            return
        users = []
        for role, name in zip(
            ["admin", "buyer", "buyer2", "seller", "seller2"],
            ["Aditi Shah", "Kabir Rao", "Sara Roy", "Mira Sen", "Dev Kumar"],
        ):
            users.append(
                one(
                    c,
                    "INSERT INTO users(name,email,password,admin) VALUES(:n,:e,:p,:a) RETURNING id",
                    n=name,
                    e=role + "@remarket.example.com",
                    p=ph.hash("DemoMarket!42"),
                    a=role == "admin",
                )["id"]
            )
        ids = {}
        for j in range(24, 0, -1):
            t, k, p, d = products[j - 1]
            i = one(
                c,
                "INSERT INTO listings(seller,title,category,price,description,city,condition,status) VALUES(:s,:t,:k,:p,:d,:city,:cond,:status) RETURNING id",
                s=users[3 + (j - 1) % 2],
                t=t,
                k=k,
                p=p,
                d=d,
                city=["Bengaluru", "Mumbai", "Pune", "Delhi", "Chennai"][(j - 1) % 5],
                cond=["Good", "Like new", "Fair"][(j - 1) % 3],
                status={8: "RESERVED", 12: "SOLD"}.get(j, "AVAILABLE"),
            )["id"]
            ids[j] = i
            path = uuid4().hex + ".jpg"
            shutil.copyfile(f"photos/{j}.jpg", root / path)
            run(c, "INSERT INTO images(listing,path) VALUES(:i,:p)", i=i, p=path)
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
