import json
import os
import re
from pathlib import Path
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import File, Form, HTTPException, Query, Request, UploadFile
from fastapi import Path as Param
from fastapi.responses import FileResponse
from PIL import Image, ImageOps
from pydantic import Field, ValidationError

from auth import Input, Me, app, identify, user
from db import engine, one, rows, run

ID = Annotated[int, Param(gt=0, le=2147483647)]
Money = Annotated[int, Field(gt=0, le=999999999, strict=True)]
root = Path(os.getenv("UPLOAD_DIR", "uploads"))
root.mkdir(exist_ok=True, parents=True)

CITY_COORDS = {
    "bengaluru": (12.9716, 77.5946),
    "bangalore": (12.9716, 77.5946),
    "mumbai": (19.0760, 72.8777),
    "pune": (18.5204, 73.8567),
    "delhi": (28.6139, 77.2090),
    "new delhi": (28.6139, 77.2090),
    "hyderabad": (17.3850, 78.4867),
    "kochi": (9.9312, 76.2673),
    "ahmedabad": (23.0225, 72.5714),
    "chennai": (13.0827, 80.2707),
    "kolkata": (22.5726, 88.3639),
    "jaipur": (26.9124, 75.7873),
    "chandigarh": (30.7333, 76.7794),
    "surat": (21.1702, 72.8311),
    "lucknow": (26.8467, 80.9462),
    "nagpur": (21.1458, 79.0882),
    "indore": (22.7196, 75.8577),
    "bhopal": (23.2599, 77.4126),
    "coimbatore": (11.0168, 76.9558),
    "thiruvananthapuram": (8.5241, 76.9366),
}


def coords_for(city: str):
    return CITY_COORDS.get(city.strip().lower(), (None, None))


class Item(Input):
    title: str = Field(min_length=3, max_length=100)
    description: str = Field(min_length=5, max_length=2000)
    category: int = Field(gt=0, le=2147483647, strict=True)
    condition: Literal["Like new", "Good", "Fair", "Poor"]
    city: str = Field(min_length=2, max_length=60)
    price: Money
    subcategory: str = Field("", max_length=60)
    state: str = Field("", max_length=60)
    locality: str = Field("", max_length=80)
    negotiable: bool = True
    usage_age: str = Field("", max_length=80)
    defects: str = Field("", max_length=500)
    specs: dict[str, str | int | float | bool] = Field(default_factory=dict)
    status: Literal["DRAFT", "AVAILABLE"] = "AVAILABLE"
    keep_photos: list[str] | None = None


class StatusChange(Input):
    action: Literal["publish", "deactivate", "activate", "renew", "relist"]


def photo(f):
    if not f.size or f.size > 5000000:
        raise HTTPException(413, "Use photos under 5 MB")
    try:
        with Image.open(f.file, formats=["JPEG", "PNG", "WEBP"]) as im:
            if im.width * im.height > 16000000 or getattr(im, "is_animated", False):
                raise ValueError()
            im.thumbnail((1600, 1600))
            return ImageOps.exif_transpose(im).convert("RGB")
    except (ValueError, OSError, SyntaxError, Image.DecompressionBombError):
        raise HTTPException(
            422, "Use a valid still JPEG, PNG or WebP under 16 megapixels"
        )


def lock(c, i, u=None):
    item = one(c, "SELECT * FROM listings WHERE id=:i FOR UPDATE", i=i)
    if u and item["seller"] != u["id"]:
        raise HTTPException(403, "Only the seller can do this")
    if item["hidden"]:
        raise HTTPException(409, "Listing unavailable")
    return item


def available(item):
    if item["status"] != "AVAILABLE":
        raise HTTPException(409, "Listing already reserved or sold")


@app.post("/listings")
@app.put("/listings/{i}")
def save(
    data: Annotated[str, Form(max_length=25000)],
    photos: Annotated[list[UploadFile] | None, File()] = None,
    i: int | None = None,
    u=Me,
):
    try:
        item = Item.model_validate_json(data)
    except ValidationError as e:
        err = e.errors()[0]
        raise HTTPException(422, f"{err['loc']} {err['msg']}")
    if len(item.specs) > 20:
        raise HTTPException(422, "Too many specifications")
    new_photos = photos or []
    if len(new_photos) > 4:
        raise HTTPException(422, "Choose at most four photos")
    if not i and item.status == "AVAILABLE" and not new_photos:
        raise HTTPException(422, "Choose one to four photos")
    if i is not None and not 1 <= i <= 2147483647:
        raise HTTPException(422, "Invalid listing")
    images = [photo(f) for f in new_photos]
    files = []
    specs_json = json.dumps({str(k)[:40]: v for k, v in item.specs.items()})
    try:
        with engine.begin() as c:
            if i:
                existing = lock(c, i, u)
                if existing["status"] in ("RESERVED", "SOLD"):
                    raise HTTPException(409, "Listing already reserved or sold")
                current_rows = rows(
                    c,
                    "SELECT id,path,synthetic FROM images WHERE listing=:i ORDER BY position,id",
                    i=i,
                )
                current_map = {r["path"]: r for r in current_rows}
                if item.keep_photos is not None:
                    kept = [p for p in item.keep_photos if p in current_map]
                    if len(kept) + len(images) > 4:
                        raise HTTPException(422, "Choose at most four photos")
                    if item.status == "AVAILABLE" and len(kept) + len(images) == 0:
                        raise HTTPException(422, "Choose one to four photos")
                    # Remove dropped non-kept rows
                    kept_set = set(kept)
                    for p in current_map:
                        if p not in kept_set:
                            run(
                                c,
                                "DELETE FROM images WHERE listing=:i AND path=:p",
                                i=i,
                                p=p,
                            )
                    for pos, p in enumerate(kept):
                        run(
                            c,
                            "UPDATE images SET position=:pos WHERE listing=:i AND path=:p",
                            pos=pos,
                            i=i,
                            p=p,
                        )
                    start_pos = len(kept)
                else:
                    if item.status == "AVAILABLE" and not images and not current_rows:
                        raise HTTPException(422, "Choose one to four photos")
                    if images:
                        run(c, "DELETE FROM images WHERE listing=:i", i=i)
                    start_pos = 0
                lat, lon = coords_for(item.city)
                run(
                    c,
                    """UPDATE listings
                    SET title=:title,description=:description,city=:city,condition=:condition,
                        category=:category,price=:price,subcategory=:subcategory,state=:state,
                        locality=:locality,negotiable=:negotiable,usage_age=:usage_age,
                        defects=:defects,specs=CAST(:specs AS jsonb),status=:status,lat=:lat,lon=:lon
                    WHERE id=:i""",
                    i=i,
                    title=item.title,
                    description=item.description,
                    city=item.city,
                    condition=item.condition,
                    category=item.category,
                    price=item.price,
                    subcategory=item.subcategory,
                    state=item.state,
                    locality=item.locality,
                    negotiable=item.negotiable,
                    usage_age=item.usage_age,
                    defects=item.defects,
                    specs=specs_json,
                    status=item.status,
                    lat=lat,
                    lon=lon,
                )
            else:
                start_pos = 0
                lat, lon = coords_for(item.city)
                i = one(
                    c,
                    """INSERT INTO listings(
                        seller,title,description,city,condition,category,price,
                        subcategory,state,locality,negotiable,usage_age,defects,specs,status,lat,lon
                    ) VALUES(
                        :uid,:title,:description,:city,:condition,:category,:price,
                        :subcategory,:state,:locality,:negotiable,:usage_age,:defects,CAST(:specs AS jsonb),:status,:lat,:lon
                    ) RETURNING id""",
                    uid=u["id"],
                    title=item.title,
                    description=item.description,
                    city=item.city,
                    condition=item.condition,
                    category=item.category,
                    price=item.price,
                    subcategory=item.subcategory,
                    state=item.state,
                    locality=item.locality,
                    negotiable=item.negotiable,
                    usage_age=item.usage_age,
                    defects=item.defects,
                    specs=specs_json,
                    status=item.status,
                    lat=lat,
                    lon=lon,
                )["id"]
            for idx, image in enumerate(images):
                path = root / (uuid4().hex + ".jpg")
                files.append(path)
                image.save(path, quality=87)
                run(
                    c,
                    "INSERT INTO images(listing,path,position) VALUES(:i,:p,:pos)",
                    i=i,
                    p=path.name,
                    pos=start_pos + idx,
                )
    except Exception:
        for path in files:
            path.unlink(missing_ok=True)
        raise
    return {"id": i}


@app.post("/listings/{i}/status")
def change_status(i: ID, data: StatusChange, u=Me):
    with engine.begin() as c:
        item = lock(c, i, u)
        cur = item["status"]
        act = data.action
        if act == "deactivate":
            if cur != "AVAILABLE":
                raise HTTPException(409, "Only available listings can be deactivated")
            run(c, "UPDATE listings SET status='INACTIVE' WHERE id=:i", i=i)
        elif act in ("activate", "publish", "renew", "relist"):
            if act == "publish" and cur != "DRAFT":
                raise HTTPException(409, "Only drafts can be published")
            if act == "activate" and cur not in ("INACTIVE", "EXPIRED"):
                raise HTTPException(
                    409, "Only inactive or expired listings can be activated"
                )
            if act == "relist" and cur != "SOLD":
                raise HTTPException(409, "Only sold listings can be relisted")
            if act == "renew" and cur not in ("AVAILABLE", "EXPIRED", "INACTIVE"):
                raise HTTPException(409, "Cannot renew reserved or sold listing")
            count = one(c, "SELECT count(*) AS n FROM images WHERE listing=:i", i=i)[
                "n"
            ]
            if count == 0:
                raise HTTPException(422, "Add at least one photo before publishing")
            run(
                c,
                "UPDATE listings SET status='AVAILABLE', expires_at=now()+interval '30 days' WHERE id=:i",
                i=i,
            )
    return True


@app.get("/images/{name}")
def image(name: str):
    if not re.fullmatch("[a-f0-9]{32}[.]jpg", name):
        raise HTTPException(404, "Invalid image")
    with engine.connect() as c:
        one(
            c,
            "SELECT path FROM images JOIN listings ON listings.id=listing WHERE path=:p AND NOT hidden",
            p=name,
        )
    return FileResponse(root / name)


@app.get("/categories")
def categories():
    with engine.connect() as c:
        return rows(c, "SELECT * FROM categories ORDER BY id")


select = """SELECT l.*,u.name AS owner,u.avatar AS owner_avatar,u.created_at AS owner_since,
CASE WHEN u.privacy_hide_city THEN '' ELSE u.city END AS owner_city,
k.name AS kind,
EXISTS(SELECT 1 FROM images WHERE listing=l.id AND synthetic) AS synthetic,
ARRAY(SELECT path FROM images WHERE listing=l.id ORDER BY position,id) AS photos
FROM listings l JOIN users u ON seller=u.id JOIN categories k ON category=k.id """


@app.get("/listings/suggest")
def suggest(q: str = Query("", max_length=100)):
    term = q.strip()
    if len(term) < 2:
        return []
    with engine.connect() as c:
        titles = rows(
            c,
            """SELECT DISTINCT title AS label, 'item' AS kind, id
            FROM listings
            WHERE NOT hidden AND status='AVAILABLE' AND strpos(lower(title), lower(:q))>0
            ORDER BY id DESC LIMIT 6""",
            q=term,
        )
        cities = rows(
            c,
            """SELECT DISTINCT city AS label, 'city' AS kind, NULL::int AS id
            FROM listings
            WHERE NOT hidden AND status='AVAILABLE' AND strpos(lower(city), lower(:q))>0
            LIMIT 3""",
            q=term,
        )
        return titles + cities


@app.get("/listings/analytics")
def seller_analytics(u=Me):
    with engine.connect() as c:
        summary = one(
            c,
            """SELECT
            count(*) FILTER (WHERE NOT hidden AND status='AVAILABLE') AS active,
            count(*) FILTER (WHERE NOT hidden AND status='DRAFT') AS drafts,
            count(*) FILTER (WHERE NOT hidden AND status='RESERVED') AS reserved,
            count(*) FILTER (WHERE NOT hidden AND status='SOLD') AS sold,
            count(*) FILTER (WHERE NOT hidden AND status IN ('INACTIVE','EXPIRED')) AS inactive,
            coalesce(sum(views) FILTER (WHERE NOT hidden), 0) AS total_views,
            (SELECT count(*) FROM favourites f JOIN listings l2 ON l2.id=f.listing WHERE l2.seller=:uid AND NOT l2.hidden) AS total_favourites,
            (SELECT count(*) FROM offers o JOIN listings l3 ON l3.id=o.listing WHERE l3.seller=:uid AND o.status IN ('PENDING','COUNTERED')) AS open_offers
            FROM listings WHERE seller=:uid""",
            uid=u["id"],
        )
        top = rows(
            c,
            """SELECT l.id, l.title, l.status, l.price, l.views,
            (SELECT count(*) FROM favourites f WHERE f.listing=l.id) AS favourites,
            (SELECT count(*) FROM offers o WHERE o.listing=l.id) AS offers,
            (SELECT count(*) FROM conversations cv WHERE cv.listing=l.id) AS chats
            FROM listings l WHERE l.seller=:uid AND NOT l.hidden
            ORDER BY l.views DESC, l.id DESC LIMIT 10""",
            uid=u["id"],
        )
        return {"summary": summary, "listings": top}


@app.get("/listings/{i}")
def detail(i: ID, req: Request):
    viewer = identify(req.cookies.get("sid", ""))
    with engine.begin() as c:
        row = one(c, select + "WHERE l.id=:i AND NOT l.hidden", i=i)
        if row["status"] in ("DRAFT", "INACTIVE", "EXPIRED") and (
            not viewer or (viewer["id"] != row["seller"] and not viewer["admin"])
        ):
            raise HTTPException(404, "Resource unavailable or private")
        if not viewer or viewer["id"] != row["seller"]:
            run(c, "UPDATE listings SET views=views+1 WHERE id=:i", i=i)
            row["views"] += 1
        row["owner_active_count"] = one(
            c,
            "SELECT count(*) AS n FROM listings WHERE seller=:s AND status='AVAILABLE' AND NOT hidden",
            s=row["seller"],
        )["n"]
        return row


@app.get("/listings/{i}/related")
def related(i: ID):
    with engine.connect() as c:
        base_item = one(
            c,
            "SELECT id,category,city FROM listings WHERE id=:i AND NOT hidden",
            i=i,
        )
        return rows(
            c,
            select
            + """WHERE NOT l.hidden AND l.status='AVAILABLE' AND l.id<>:i AND l.category=:cat
            ORDER BY (CASE WHEN lower(l.city)=lower(:city) THEN 0 ELSE 1 END), l.id DESC LIMIT 4""",
            i=i,
            cat=base_item["category"],
            city=base_item["city"],
        )


@app.get("/listings")
def browse(
    req: Request,
    q: str = Query("", max_length=100),
    city: str = Query("", max_length=60),
    state: str = Query("", max_length=60),
    subcategory: str = Query("", max_length=60),
    condition: str = Query("", max_length=20),
    negotiable: bool | None = None,
    sort: Literal["newest", "price_asc", "price_desc", "distance"] = "newest",
    status: str = Query("", max_length=20),
    category: int = Query(0, ge=0, le=2147483647),
    low: int = Query(0, ge=0, le=999999999),
    high: int = Query(999999999, ge=0, le=999999999),
    lat: float | None = Query(None, ge=-90, le=90),
    lon: float | None = Query(None, ge=-180, le=180),
    radius_km: int | None = Query(None, ge=1, le=500),
    page: int = Query(1, ge=1, le=100000),
    scope: Literal["all", "mine", "saved"] = "all",
):
    if low > high or "\x00" in q + city + state + subcategory:
        raise HTTPException(422, "Check price range and filters")
    viewer = identify(req.cookies.get("sid", ""))
    if scope != "all":
        uid = user(req)["id"]
    else:
        uid = viewer["id"] if viewer else 0
    has_geo = lat is not None and lon is not None
    dist_expr = (
        """round((6371.0 * acos(least(1.0, greatest(-1.0,
            cos(radians(:ulat)) * cos(radians(l.lat)) * cos(radians(l.lon) - radians(:ulon))
            + sin(radians(:ulat)) * sin(radians(l.lat))
        ))))::numeric, 1)::float"""
        if has_geo
        else "NULL::float"
    )
    order = {
        "newest": "l.id DESC",
        "price_asc": "l.price ASC, l.id DESC",
        "price_desc": "l.price DESC, l.id DESC",
        "distance": (
            f"{dist_expr} ASC NULLS LAST, l.id DESC" if has_geo else "l.id DESC"
        ),
    }[sort]
    geo_filter = (
        f"AND l.lat IS NOT NULL AND l.lon IS NOT NULL AND ({dist_expr}) <= :rad"
        if (has_geo and radius_km is not None)
        else ""
    )
    with engine.connect() as c:
        items = rows(
            c,
            f"""SELECT l.*,u.name AS owner,u.avatar AS owner_avatar,u.created_at AS owner_since,
            CASE WHEN u.privacy_hide_city THEN '' ELSE u.city END AS owner_city,
            k.name AS kind,
            EXISTS(SELECT 1 FROM images WHERE listing=l.id AND synthetic) AS synthetic,
            ARRAY(SELECT path FROM images WHERE listing=l.id ORDER BY position,id) AS photos,
            {dist_expr} AS distance_km
            FROM listings l JOIN users u ON seller=u.id JOIN categories k ON category=k.id
            WHERE NOT l.hidden AND NOT u.suspended
        AND (:cat=0 OR l.category=:cat)
        AND (:sub='' OR lower(l.subcategory)=lower(:sub))
        AND (:cond='' OR l.condition=:cond)
        AND (CAST(:neg AS boolean) IS NULL OR l.negotiable=CAST(:neg AS boolean))
        AND strpos(lower(l.title||' '||l.description||' '||l.locality),lower(:q))>0
        AND (:city='' OR lower(l.city)=lower(:city))
        AND (:st='' OR lower(l.state)=lower(:st))
        AND l.price BETWEEN :low AND :high
        {geo_filter}
        AND (
            (:scope='all' AND l.status IN ('AVAILABLE','RESERVED','SOLD') AND (:uid=0 OR NOT EXISTS(SELECT 1 FROM user_blocks WHERE blocker=:uid AND blocked=l.seller)))
            OR (:scope='mine' AND l.seller=:uid AND (:status='' OR l.status=:status))
            OR (:scope='saved' AND l.status IN ('AVAILABLE','RESERVED','SOLD') AND EXISTS(SELECT 1 FROM favourites WHERE uid=:uid AND listing=l.id))
        )
        ORDER BY {order} LIMIT 13 OFFSET :offset""",
            cat=category,
            sub=subcategory.strip(),
            cond=condition.strip(),
            neg=negotiable,
            q=q.strip(),
            city=city.strip(),
            st=state.strip(),
            low=low,
            high=high,
            ulat=lat,
            ulon=lon,
            rad=radius_km,
            scope=scope,
            status=status.strip().upper(),
            uid=uid,
            offset=(page - 1) * 12,
        )
        return {"items": items[:12], "more": len(items) > 12}
