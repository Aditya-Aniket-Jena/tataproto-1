"""One immutable job per Python process. The worker never binds a network socket."""
from __future__ import annotations

import logging
import math
import os
import re
import sys
import threading
import time
from pathlib import Path

from .storage import Store


def run(data_dir: Path, run_id: str, parent_pid: int):
    store = Store(data_dir)
    done = threading.Event()

    def watch_parent():
        while not done.wait(1.0):
            if os.getppid() != parent_pid:
                # An opaque numerical solver cannot poll cancellation while the host is gone.
                os._exit(1)

    threading.Thread(target=watch_parent, daemon=True).start()
    last_progress = -float("inf")
    last_check = -float("inf")
    stopped = False

    def progress(seconds):
        nonlocal last_progress
        seconds = float(seconds)
        if not math.isfinite(seconds) or seconds < 0:
            raise ValueError("The solver reported an invalid simulated time.")
        stamp = time.monotonic()
        if stamp - last_progress >= 0.15:
            store.progress(run_id, seconds)
            last_progress = stamp

    def cancelled():
        nonlocal last_check, stopped
        stamp = time.monotonic()
        if not stopped and stamp - last_check >= 0.07:
            stopped = store.cancelled(run_id)
            last_check = stamp
        return stopped

    try:
        from services.simulation import run_network, run_pybamm
        design, engine = store.inputs(run_id)
        if cancelled():
            return
        solver = run_pybamm if engine == "pybamm" else run_network
        result = solver(design, progress=progress, cancelled=cancelled)
        store.finish(run_id, result)
    except Exception as exc:
        logging.exception("Numerical run %s failed", run_id)
        # Unexpected tracebacks belong to the server log. Known model validation messages are actionable.
        message = str(exc).strip()
        if isinstance(exc, ValueError) and message and not re.search(r'(?:/[^\s/]+/|[A-Za-z]:[\\/])', message):
            detail = message[:400]
        else:
            detail = "Numerical integration failed. Inspect the preflight, parameters and protocol."
        if store.cancelled(run_id):
            store.stop(run_id, "cancelled", "Cancelled during calculation.")
        else:
            store.stop(run_id, "failed", detail)
    finally:
        done.set()


if __name__ == "__main__":
    run(Path(sys.argv[1]), sys.argv[2], int(sys.argv[3]))
