from alembic import op

revision = "002"
down_revision = "001"


def upgrade():
    op.execute("ALTER TABLE listings ADD COLUMN deleted_at timestamptz")
    op.execute("ALTER TABLE listings ADD CHECK (deleted_at IS NULL OR hidden)")


def downgrade():
    op.execute("ALTER TABLE listings DROP COLUMN deleted_at")
