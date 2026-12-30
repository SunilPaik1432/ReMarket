import os
import tempfile
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config

# A fresh, random schema for this process. Search path excludes public.
schema = "test_" + uuid4().hex
url = os.environ["DATABASE_URL"]
assert url.startswith("postgresql+psycopg://") and os.environ["APP_ENV"] == "demo"
files = tempfile.TemporaryDirectory()
os.environ["UPLOAD_DIR"] = files.name
os.environ["PGOPTIONS"] = "-c search_path=" + schema


@pytest.fixture(scope="session", autouse=True)
def database():
    from db import engine
    from seed import seed

    assert engine.dialect.name == "postgresql"
    with engine.begin() as c:
        c.exec_driver_sql("CREATE SCHEMA " + schema)
        assert c.exec_driver_sql("SELECT current_schema()").scalar() == schema
    try:
        command.upgrade(Config("alembic.ini"), "head")
        seed()
        yield
    finally:
        with engine.begin() as c:
            c.exec_driver_sql("DROP SCHEMA " + schema + " CASCADE")
        engine.dispose()
        files.cleanup()


@pytest.fixture(autouse=True)
def reset_limits():
    from db import engine, run

    with engine.begin() as c:
        run(c, "DELETE FROM rate_limits")
