from typing import Literal

from fastapi import FastAPI

app = FastAPI(title="Project Builder", version="0.1.0")


@app.get("/health")
@app.get("/api/health")
def health() -> dict[str, Literal["ok"]]:
    """Check the API process without requiring PostgreSQL."""
    return {"status": "ok"}
