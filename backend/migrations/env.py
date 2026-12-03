from alembic import context
from sentinel.db import Base, primary

with primary.begin() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
