"""Background worker: retries Zoho sync jobs from the outbox table (ADR-0003).

Stage 3 skeleton: it only starts, checks configuration and logs a heartbeat.
The real outbox loop is built in slice S2.

Run locally:  uv run python -m app.worker
"""

import logging
import time

from app.config import get_settings

logger = logging.getLogger("app.worker")


def run(poll_seconds: float = 30.0, max_iterations: int | None = None) -> int:
    """Poll forever (or `max_iterations` times, for tests). Returns iterations completed."""
    settings = get_settings()
    logging.basicConfig(
        level=settings.log_level,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    logger.info("worker started (app_env=%s, zoho_mode=%s)", settings.app_env, settings.zoho_mode)

    done = 0
    while max_iterations is None or done < max_iterations:
        logger.info("heartbeat: outbox processing arrives in slice S2")
        done += 1
        if max_iterations is None or done < max_iterations:
            time.sleep(poll_seconds)
    return done


if __name__ == "__main__":
    run()
