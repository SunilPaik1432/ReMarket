from alembic import op

revision = "003"
down_revision = "002"


def conditions(values):
    op.execute("ALTER TABLE listings DROP CONSTRAINT listings_condition_check")
    op.execute(
        "ALTER TABLE listings ADD CONSTRAINT listings_condition_check CHECK (condition IN ("
        + values
        + "))"
    )


def upgrade():
    op.execute("ALTER TABLE listings ADD COLUMN demo_key smallint UNIQUE")
    op.execute("ALTER TABLE images ADD COLUMN synthetic boolean NOT NULL DEFAULT false")
    conditions("'Like new','Good','Fair','Poor'")
    op.execute(
        "INSERT INTO categories(name) VALUES ('Vehicles'), ('Appliances') ON CONFLICT DO NOTHING"
    )


def downgrade():
    # Refuse a lossy downgrade when production listings use the new vocabulary.
    conditions("'Like new','Good','Fair'")
    op.execute("DELETE FROM categories WHERE name IN ('Vehicles','Appliances')")
    op.execute("ALTER TABLE images DROP COLUMN synthetic")
    op.execute("ALTER TABLE listings DROP COLUMN demo_key")
