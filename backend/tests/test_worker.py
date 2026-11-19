from app.worker import run


def test_worker_starts_and_stops_after_max_iterations() -> None:
    assert run(poll_seconds=0, max_iterations=2) == 2
