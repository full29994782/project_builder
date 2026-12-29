"""Add local authentication and the initial administrator."""

import secrets

import bcrypt
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import insert

revision = "0002"
down_revision = "0001"

users = sa.table(
    "users",
    sa.column("username", sa.String(50)),
    sa.column("password", sa.String(255)),
    sa.column("role", sa.String(20)),
    sa.column("must_change_password", sa.Boolean),
)


def seed_admin() -> None:
    # Alembic renders the freshly salted hash as a literal in offline SQL.
    password = bcrypt.hashpw(b"admin123", bcrypt.gensalt()).decode("ascii")
    op.execute(
        insert(users)
        .values(username="admin", password=password, role="admin", must_change_password=True)
        .on_conflict_do_nothing(index_elements=["username"])
    )


def upgrade() -> None:
    op.alter_column("users", "email", nullable=True)
    op.add_column("users", sa.Column("username", sa.String(50)))
    op.add_column("users", sa.Column("password", sa.String(255)))
    op.add_column("users", sa.Column("role", sa.String(20), nullable=False, server_default="user"))
    op.add_column("users", sa.Column("is_active", sa.Boolean, nullable=False, server_default=sa.true()))
    op.add_column("users", sa.Column("must_change_password", sa.Boolean, nullable=False, server_default=sa.false()))
    op.add_column("users", sa.Column("token_version", sa.Integer, nullable=False, server_default="0"))

    # 0001 had no credentials. Keep existing rows disabled until provisioned.
    disabled = bcrypt.hashpw(secrets.token_bytes(32), bcrypt.gensalt()).decode("ascii")
    op.execute(
        sa.text("UPDATE users SET username = 'user_' || id, password = :hash, is_active = false")
        .bindparams(hash=disabled)
    )
    op.alter_column("users", "username", nullable=False)
    op.alter_column("users", "password", nullable=False)
    op.create_unique_constraint("uq_users_username", "users", ["username"])
    seed_admin()


def downgrade() -> None:
    op.execute("DELETE FROM users WHERE username = 'admin' AND role = 'admin' AND must_change_password")
    # 0001 requires unique email addresses, including for a retained admin.
    op.execute("""
        DO $$
        DECLARE
            uid integer;
            address text;
        BEGIN
            FOR uid IN SELECT id FROM users WHERE email IS NULL LOOP
                address := 'user_' || uid || '@example.invalid';
                WHILE EXISTS (SELECT FROM users WHERE email = address) LOOP
                    address := '_' || address;
                END LOOP;
                UPDATE users SET email = address WHERE id = uid;
            END LOOP;
        END $$
    """)
    op.alter_column("users", "email", nullable=False)
    op.drop_constraint("uq_users_username", "users", type_="unique")
    for column in ("token_version", "must_change_password", "is_active", "role", "password", "username"):
        op.drop_column("users", column)
