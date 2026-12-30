from alembic import op

revision = "004"
down_revision = "003"


def upgrade():
    op.execute("""
    ALTER TABLE users
        ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
        ADD COLUMN bio varchar(500) NOT NULL DEFAULT '',
        ADD COLUMN city varchar(60) NOT NULL DEFAULT '',
        ADD COLUMN state varchar(60) NOT NULL DEFAULT '',
        ADD COLUMN avatar text,
        ADD COLUMN privacy_hide_city boolean NOT NULL DEFAULT false,
        ADD COLUMN suspended boolean NOT NULL DEFAULT false,
        ADD COLUMN suspended_reason varchar(300) NOT NULL DEFAULT '';

    ALTER TABLE listings DROP CONSTRAINT listings_status_check;
    ALTER TABLE listings
        ADD COLUMN subcategory varchar(60) NOT NULL DEFAULT '',
        ADD COLUMN state varchar(60) NOT NULL DEFAULT '',
        ADD COLUMN locality varchar(80) NOT NULL DEFAULT '',
        ADD COLUMN negotiable boolean NOT NULL DEFAULT true,
        ADD COLUMN usage_age varchar(80) NOT NULL DEFAULT '',
        ADD COLUMN defects varchar(500) NOT NULL DEFAULT '',
        ADD COLUMN specs jsonb NOT NULL DEFAULT '{}'::jsonb,
        ADD COLUMN views integer NOT NULL DEFAULT 0,
        ADD COLUMN expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
        ADD CONSTRAINT listings_status_check CHECK (status IN ('DRAFT','AVAILABLE','RESERVED','SOLD','INACTIVE','EXPIRED'));

    ALTER TABLE images ADD COLUMN position integer NOT NULL DEFAULT 0;

    ALTER TABLE offers DROP CONSTRAINT offers_status_check;
    DROP INDEX IF EXISTS active_bid;
    ALTER TABLE offers
        ADD COLUMN note varchar(300) NOT NULL DEFAULT '',
        ADD COLUMN counter_amount bigint CHECK (counter_amount IS NULL OR counter_amount BETWEEN 1 AND 999999999),
        ADD COLUMN counter_by int REFERENCES users,
        ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
        ADD CONSTRAINT offers_status_check CHECK (status IN ('PENDING','COUNTERED','ACCEPTED','REJECTED','WITHDRAWN','CLOSED'));
    CREATE UNIQUE INDEX active_bid ON offers(listing,buyer) WHERE status IN ('PENDING','COUNTERED');

    CREATE TABLE offer_events(
        id serial PRIMARY KEY,
        offer int NOT NULL REFERENCES offers,
        actor int NOT NULL REFERENCES users,
        event_type text NOT NULL CHECK (event_type IN ('CREATED','COUNTERED','ACCEPTED','REJECTED','WITHDRAWN','CLOSED')),
        amount bigint,
        note varchar(300) NOT NULL DEFAULT '',
        created timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX offer_events_offer_idx ON offer_events(offer, id);

    ALTER TABLE conversations
        ADD COLUMN buyer_read_id int NOT NULL DEFAULT 0,
        ADD COLUMN seller_read_id int NOT NULL DEFAULT 0;

    ALTER TABLE reports
        ADD COLUMN status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','RESOLVED','DISMISSED')),
        ADD COLUMN resolution_note varchar(500) NOT NULL DEFAULT '',
        ADD COLUMN resolved_by int REFERENCES users,
        ADD COLUMN resolved_at timestamptz;

    CREATE TABLE user_blocks(
        blocker int NOT NULL REFERENCES users,
        blocked int NOT NULL REFERENCES users,
        created timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY(blocker, blocked),
        CHECK (blocker <> blocked)
    );

    CREATE TABLE user_reports(
        id serial PRIMARY KEY,
        reported_user int NOT NULL REFERENCES users,
        reporter int NOT NULL REFERENCES users,
        reason varchar(500) NOT NULL,
        status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','RESOLVED','DISMISSED')),
        resolution_note varchar(500) NOT NULL DEFAULT '',
        resolved_by int REFERENCES users,
        resolved_at timestamptz,
        created timestamptz NOT NULL DEFAULT now(),
        UNIQUE(reported_user, reporter)
    );

    CREATE TABLE notifications(
        id serial PRIMARY KEY,
        uid int NOT NULL REFERENCES users,
        kind text NOT NULL,
        title varchar(140) NOT NULL,
        body varchar(400) NOT NULL DEFAULT '',
        link varchar(200) NOT NULL DEFAULT '',
        read boolean NOT NULL DEFAULT false,
        created timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX notifications_uid_idx ON notifications(uid, read, id DESC);

    CREATE TABLE audit_logs(
        id serial PRIMARY KEY,
        actor int NOT NULL REFERENCES users,
        action text NOT NULL,
        target_type text NOT NULL,
        target_id int NOT NULL,
        details varchar(500) NOT NULL DEFAULT '',
        created timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX audit_logs_idx ON audit_logs(id DESC);
    """)


def downgrade():
    op.execute("""
    DROP TABLE IF EXISTS audit_logs, notifications, user_reports, user_blocks, offer_events;
    ALTER TABLE reports
        DROP COLUMN IF EXISTS resolved_at,
        DROP COLUMN IF EXISTS resolved_by,
        DROP COLUMN IF EXISTS resolution_note,
        DROP COLUMN IF EXISTS status;
    ALTER TABLE conversations
        DROP COLUMN IF EXISTS seller_read_id,
        DROP COLUMN IF EXISTS buyer_read_id;
    DROP INDEX IF EXISTS active_bid;
    ALTER TABLE offers DROP CONSTRAINT IF EXISTS offers_status_check;
    ALTER TABLE offers
        DROP COLUMN IF EXISTS updated_at,
        DROP COLUMN IF EXISTS counter_by,
        DROP COLUMN IF EXISTS counter_amount,
        DROP COLUMN IF EXISTS note,
        ADD CONSTRAINT offers_status_check CHECK (status IN ('PENDING','ACCEPTED','REJECTED','CLOSED'));
    CREATE UNIQUE INDEX active_bid ON offers(listing,buyer) WHERE status='PENDING';
    ALTER TABLE images DROP COLUMN IF EXISTS position;
    ALTER TABLE listings DROP CONSTRAINT IF EXISTS listings_status_check;
    ALTER TABLE listings
        DROP COLUMN IF EXISTS expires_at,
        DROP COLUMN IF EXISTS views,
        DROP COLUMN IF EXISTS specs,
        DROP COLUMN IF EXISTS defects,
        DROP COLUMN IF EXISTS usage_age,
        DROP COLUMN IF EXISTS negotiable,
        DROP COLUMN IF EXISTS locality,
        DROP COLUMN IF EXISTS state,
        DROP COLUMN IF EXISTS subcategory,
        ADD CONSTRAINT listings_status_check CHECK (status IN ('AVAILABLE','RESERVED','SOLD'));
    ALTER TABLE users
        DROP COLUMN IF EXISTS suspended_reason,
        DROP COLUMN IF EXISTS suspended,
        DROP COLUMN IF EXISTS privacy_hide_city,
        DROP COLUMN IF EXISTS avatar,
        DROP COLUMN IF EXISTS state,
        DROP COLUMN IF EXISTS city,
        DROP COLUMN IF EXISTS bio,
        DROP COLUMN IF EXISTS created_at;
    """)
