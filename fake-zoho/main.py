"""Fake Zoho: a tiny local imitation of the Zoho APIs that LK Ticket Hub calls.

It exists so we can build and test every slice without touching real Zoho
(ADR-0003). It is NEVER deployed: only local dev, CI and end-to-end tests use it.

Each Stage 4 slice adds the endpoints it needs. See README.md for the list.

Run locally:  uv run uvicorn main:app --port 8001 --reload
"""

from fastapi import FastAPI

app = FastAPI(title="Fake Zoho (development only)", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "fake-zoho"}
