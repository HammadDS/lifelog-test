"""look backs over any range of days

Revision ID: c7ea76a65552
Revises: e4774ce1ed84
Create Date: 2026-10-22 18:26:32.336120

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c7ea76a65552'
down_revision: Union[str, Sequence[str], None] = 'e4774ce1ed84'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """A look back covers first_day to last_day; every existing one is a Monday-to-Sunday week.
    Schema and data in one step on purpose: one small row per person per week, and last_day can't be NOT NULL
    until it is filled."""
    op.alter_column('reflections', 'week', new_column_name='first_day')
    op.add_column('reflections', sa.Column('last_day', sa.Date(), nullable=True))
    op.execute("UPDATE reflections SET last_day = first_day + 6")
    op.alter_column('reflections', 'last_day', nullable=False)
    op.drop_constraint(op.f('reflections_user_id_week_key'), 'reflections', type_='unique')
    op.create_unique_constraint(op.f('reflections_user_id_first_day_last_day_key'), 'reflections',
                                ['user_id', 'first_day', 'last_day'])


def downgrade() -> None:
    """Back to weeks: look backs over other ranges can't be kept."""
    op.drop_constraint(op.f('reflections_user_id_first_day_last_day_key'), 'reflections', type_='unique')
    op.execute("DELETE FROM reflections WHERE last_day <> first_day + 6 OR EXTRACT(ISODOW FROM first_day) <> 1")
    op.drop_column('reflections', 'last_day')
    op.alter_column('reflections', 'first_day', new_column_name='week')
    op.create_unique_constraint(op.f('reflections_user_id_week_key'), 'reflections', ['user_id', 'week'])
