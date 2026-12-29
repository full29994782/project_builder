import os
from pathlib import Path

from alembic import context
from alembic.util import CommandError
from dotenv import load_dotenv
from sqlalchemy import create_engine, pool

from app.models import Base


def run_offline() -> None:
    # Generate PostgreSQL SQL without reading credentials or opening a socket.
    context.configure(
        dialect_name="postgresql", target_metadata=Base.metadata, literal_binds=True
    )
    with context.begin_transaction():
        context.run_migrations()


def run_online() -> None:
    if "DATABASE_URL" not in os.environ:
        load_dotenv(Path(__file__).resolve().parents[1] / ".env")
    url = os.getenv("DATABASE_URL")
    if not url:
        raise CommandError(
            "Set DATABASE_URL in the shell or backend/.env. See docs/DATABASE.md."
        )

    engine = create_engine(url, poolclass=pool.NullPool, hide_parameters=True)
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=Base.metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_offline()
else:
    run_online()
