"""Reuse the standalone workbook reader shipped with every app."""

from importlib.util import module_from_spec, spec_from_file_location

from app.config import SKELETON

# Only load this fixed, packaged module. Never import the generated app or modify sys.path.
spec = spec_from_file_location("shared_xlsx", SKELETON / "backend/app/xlsx.py")
reader = module_from_spec(spec)
spec.loader.exec_module(reader)
router = reader.router
