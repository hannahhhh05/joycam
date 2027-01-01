from alembic import context

from joycam import models  # noqa: F401  (registers the tables)
from joycam.config import get_settings
from joycam.db import Base, make_engine

engine = make_engine(get_settings().database_url)
with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata, render_as_batch=engine.dialect.name == "sqlite")
    with context.begin_transaction():
        context.run_migrations()
