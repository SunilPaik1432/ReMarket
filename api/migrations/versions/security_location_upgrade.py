from alembic import op

revision = "005"
down_revision = "004"


def upgrade():
    op.execute("""
    ALTER TABLE users
        ADD COLUMN email_verified boolean NOT NULL DEFAULT false;
    UPDATE users SET email_verified = true WHERE email LIKE '%@remarket.example.com';

    CREATE TABLE auth_tokens(
        digest text PRIMARY KEY,
        uid int NOT NULL REFERENCES users ON DELETE CASCADE,
        purpose text NOT NULL CHECK (purpose IN ('verify','reset')),
        expires timestamptz NOT NULL,
        used_at timestamptz
    );
    CREATE INDEX auth_tokens_uid_idx ON auth_tokens(uid, purpose);

    ALTER TABLE listings
        ADD COLUMN lat double precision,
        ADD COLUMN lon double precision;

    CREATE TABLE rate_limits(
        k text PRIMARY KEY,
        count int NOT NULL,
        window_start timestamptz NOT NULL
    );
    """)


def downgrade():
    op.execute("""
    DROP TABLE IF EXISTS rate_limits, auth_tokens;
    ALTER TABLE listings
        DROP COLUMN IF EXISTS lon,
        DROP COLUMN IF EXISTS lat;
    ALTER TABLE users
        DROP COLUMN IF EXISTS email_verified;
    """)
