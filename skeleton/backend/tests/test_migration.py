import io
import re
from pathlib import Path
from unittest import TestCase

import bcrypt
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory


class MigrationTest(TestCase):
    def test_offline_auth_revision(self):
        output = io.StringIO()
        config = Config(Path(__file__).resolve().parents[1] / "alembic.ini", output_buffer=output)
        self.assertEqual(ScriptDirectory.from_config(config).get_heads(), ["0002"])
        command.upgrade(config, "head", sql=True)
        sql = output.getvalue()
        # Keep the SQL and the hash out of test failure output.
        self.assertFalse("admin123" in sql)
        self.assertTrue("ON CONFLICT (username) DO NOTHING" in sql)
        seed = re.search(r"VALUES \('admin', '([^']+)', 'admin', true\)", sql)
        self.assertIsNotNone(seed)
        self.assertTrue(bcrypt.checkpw(b"admin123", seed[1].encode()))
        output.seek(0)
        output.truncate()
        command.downgrade(config, "0002:0001", sql=True)
        rollback = output.getvalue()
        self.assertIn("AND must_change_password", rollback)
        self.assertIn("ALTER COLUMN email SET NOT NULL", rollback)
        self.assertIn("DROP COLUMN password", rollback)
        self.assertIn("version_num='0001'", rollback)
