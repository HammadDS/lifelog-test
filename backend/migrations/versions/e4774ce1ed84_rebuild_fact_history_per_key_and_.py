"""rebuild fact history per key and category

Revision ID: e4774ce1ed84
Revises: 159145aef316
Create Date: 2026-10-22 18:14:55.349999

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e4774ce1ed84'
down_revision: Union[str, Sequence[str], None] = '159145aef316'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Rows a different category had ended (a belief ending a fact under the same key) become current again: each row
    is history only if a later row with the same key and category replaced it."""
    op.execute("""
        UPDATE facts f SET valid_to = (
            SELECT min(g.learned_at) FROM facts g
            WHERE g.interest_id = f.interest_id AND g.key = f.key AND g.category = f.category
            AND (g.learned_at > f.learned_at OR (g.learned_at = f.learned_at AND g.id > f.id)))
    """)


def downgrade() -> None:
    """Nothing to undo: the history it rebuilt follows the rule the schema migration before it set."""
