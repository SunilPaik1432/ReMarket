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

from auth import Input, Me, app, user
from db import engine, one, rows, run

ID = Annotated[int, Param(gt=0, le=2147483647)]
Money = Annotated[int, Field(gt=0, le=999999999, strict=True)]
root = Path(os.getenv("UPLOAD_DIR", "uploads"))
root.mkdir(exist_ok=True, parents=True)


class Item(Input):
    title: str = Field(min_length=3, max_length=100)
    description: str = Field(min_length=5, max_length=2000)
    category: int = Field(gt=0, le=2147483647, strict=True)
    condition: Literal["Like new", "Good", "Fair", "Poor"]
    city: str = Field(min_length=2, max_length=60)
    price: Money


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
    data: Annotated[str, Form(max_length=20000)],
    photos: Annotated[list[UploadFile] | None, File()] = None,
    i: int | None = None,
    u=Me,
):
    try:
        item = Item.model_validate_json(data)
    except ValidationError as e:
        err = e.errors()[0]
        raise HTTPException(422, f"{err['loc']} {err['msg']}")
    if (not i and not photos) or len(photos or []) > 4:
        raise HTTPException(422, "Choose one to four photos")
    if i is not None and not 1 <= i <= 2147483647:
        raise HTTPException(422, "Invalid listing")
    images = [photo(f) for f in photos or []]
    files = []
    try:
        with engine.begin() as c:
            if i:
                available(lock(c, i, u))
                run(
                    c,
                    "UPDATE listings SET title=:title,description=:description,city=:city,condition=:condition,category=:category,price=:price WHERE id=:i",
                    i=i,
                    **item.model_dump(),
                )
                if images:
                    run(c, "DELETE FROM images WHERE listing=:i", i=i)
            else:
                i = one(
                    c,
                    "INSERT INTO listings(seller,title,description,city,condition,category,price) VALUES(:uid,:title,:description,:city,:condition,:category,:price) RETURNING id",
                    uid=u["id"],
                    **item.model_dump(),
                )["id"]
            for image in images:
                path = root / (uuid4().hex + ".jpg")
                files.append(path)
                image.save(path, quality=87)
                run(
                    c,
                    "INSERT INTO images(listing,path) VALUES(:i,:p)",
                    i=i,
                    p=path.name,
                )
    except Exception:
        for path in files:
            path.unlink(missing_ok=True)
        raise
    return {"id": i}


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


select = """SELECT l.*,u.name AS owner,k.name AS kind,
EXISTS(SELECT 1 FROM images WHERE listing=l.id AND synthetic) AS synthetic,
ARRAY(SELECT path FROM images WHERE listing=l.id ORDER BY id) AS photos
FROM listings l JOIN users u ON seller=u.id JOIN categories k ON category=k.id """


@app.get("/listings/{i}")
def detail(i: ID):
    with engine.connect() as c:
        return one(c, select + "WHERE l.id=:i AND NOT hidden", i=i)


@app.get("/listings")
def browse(
    req: Request,
    q: str = Query("", max_length=100),
    city: str = Query("", max_length=60),
    category: int = Query(0, ge=0, le=2147483647),
    low: int = Query(0, ge=0, le=999999999),
    high: int = Query(999999999, ge=0, le=999999999),
    page: int = Query(1, ge=1, le=100000),
    scope: Literal["all", "mine", "saved"] = "all",
):
    if low > high or "\x00" in q + city:
        raise HTTPException(422, "Check price range and filters")
    uid = user(req)["id"] if scope != "all" else 0
    with engine.connect() as c:
        items = rows(
            c,
            select
            + """WHERE NOT hidden AND (:cat=0 OR category=:cat)
        AND strpos(lower(l.title||' '||l.description),lower(:q))>0
        AND (:city='' OR lower(city)=lower(:city)) AND price BETWEEN :low AND :high
        AND (:scope='all' OR (:scope='mine' AND seller=:uid) OR (:scope='saved' AND EXISTS(SELECT FROM favourites WHERE uid=:uid AND listing=l.id)))
        ORDER BY l.id DESC LIMIT 13 OFFSET :offset""",
            cat=category,
            q=q.strip(),
            city=city.strip(),
            low=low,
            high=high,
            scope=scope,
            uid=uid,
            offset=(page - 1) * 12,
        )
        return {"items": items[:12], "more": len(items) > 12}
