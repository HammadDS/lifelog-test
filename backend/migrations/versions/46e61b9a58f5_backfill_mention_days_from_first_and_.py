"""backfill mention days from first and last mentioned

Revision ID: 46e61b9a58f5
Revises: 2b51209932af
Create Date: 2026-10-22 16:38:46.210828

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '46e61b9a58f5'
down_revision: Union[str, Sequence[str], None] = '2b51209932af'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Interests from before mention days were kept: the first and last days they came up are all that's known."""
    op.execute("""
        INSERT INTO mentions (interest_id, day)
        SELECT i.id, (t.at AT TIME ZONE u.timezone)::date
        FROM interests i JOIN users u ON u.id = i.user_id, LATERAL (VALUES (i.first_seen), (i.last_mentioned)) t(at)
        ON CONFLICT DO NOTHING
    """)


def downgrade() -> None:
    """Nothing to undo: the schema migration before this one drops the table."""
