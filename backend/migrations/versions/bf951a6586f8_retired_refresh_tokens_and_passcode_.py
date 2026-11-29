"""retired refresh tokens and passcode misses per session

Revision ID: bf951a6586f8
Revises: a81d29560ec4
Create Date: 2026-11-29 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'bf951a6586f8'
down_revision: Union[str, Sequence[str], None] = 'a81d29560ec4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('retired_tokens',
    sa.Column('token_hash', sa.String(length=64), nullable=False),
    sa.Column('session_id', sa.String(length=36), nullable=False),
    sa.ForeignKeyConstraint(['session_id'], ['sessions.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('token_hash')
    )
    op.create_index(op.f('ix_retired_tokens_session_id'), 'retired_tokens', ['session_id'], unique=False)
    # Sessions so far kept only the last token they rotated past.
    op.execute("INSERT INTO retired_tokens (token_hash, session_id) "
               "SELECT previous_hash, id FROM sessions WHERE previous_hash IS NOT NULL")
    op.add_column('sessions', sa.Column('pin_failures', sa.Integer(), server_default='0', nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('sessions', 'pin_failures')
    op.drop_index(op.f('ix_retired_tokens_session_id'), table_name='retired_tokens')
    op.drop_table('retired_tokens')
