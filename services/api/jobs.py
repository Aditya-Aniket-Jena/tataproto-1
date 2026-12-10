"""A single local dispatcher supervises at most two independent solver processes."""
from __future__ import annotations

import hashlib
import importlib.metadata
import logging
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

from .storage import Store

ROOT = Path(__file__).resolve().parents[2]
LOG = logging.getLogger(__name__)


def engine_fingerprint(engine: str) -> str:
    # Bust cached evidence after the domain compiler, solver, numerical stack, or run format changes.
    digest = hashlib.sha256(b"volttwin-job-format:1")
    for folder in (ROOT / "services/simulation", ROOT / "packages/domain"):
        for file in sorted(folder.rglob("*.py")):
            digest.update(file.relative_to(ROOT).as_posix().encode())
            digest.update(file.read_bytes())
    digest.update(Path(__file__).with_name("worker.py").read_bytes())
    digest.update(sys.version.encode())
    digest.update(engine.encode())
    packages = ["numpy", "scipy"] + (["pybamm", "pybammsolvers", "casadi"] if engine == "pybamm" else [])
    for package in packages:
        try:
            version = importlib.metadata.version(package)
        except importlib.metadata.PackageNotFoundError:
            version = "unavailable"
        digest.update(f"{package}:{version}".encode())
    return digest.hexdigest()


def terminate(process: subprocess.Popen) -> None:
    if process.poll() is not None:
        return
    process.terminate()
    try:
        process.wait(timeout=0.8)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=3)


class JobManager:
    def __init__(self, store: Store, max_workers=2, timeout_s=240):
        if not 1 <= max_workers <= 2:
            raise ValueError("Local execution supports one or two workers.")
        self.store = store
        self.max_workers = max_workers
        self.timeout_s = timeout_s
        self.children: dict[str, tuple[subprocess.Popen, float]] = {}
        self.lock = threading.Lock()
        self.wake = threading.Event()
        self.closing = threading.Event()
        self.thread: threading.Thread | None = None
        self.lease = None

    def _take_lease(self):
        self.store.directory.mkdir(parents=True, exist_ok=True)
        lease = (self.store.directory / "dispatcher.lock").open("a+b")
        try:
            if os.name == "nt":
                import msvcrt
                if not lease.tell():
                    lease.write(b"0")
                    lease.flush()
                lease.seek(0)
                msvcrt.locking(lease.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(lease, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            lease.close()
            raise RuntimeError("This data directory already has a VoltTwin server. Use a separate directory or one API worker.") from None
        self.lease = lease

    def start(self, seeds):
        self._take_lease()
        try:
            self.store.initialize(seeds)
            self.store.interrupted()
            self.thread = threading.Thread(target=self._dispatch, name="volttwin-dispatcher", daemon=True)
            self.thread.start()
        except BaseException:
            self.lease.close()
            raise

    def shutdown(self):
        self.closing.set()
        self.wake.set()
        if self.thread:
            self.thread.join()
        with self.lock:
            self.store.interrupted()
            for process, _ in self.children.values():
                terminate(process)
            self.children.clear()
        if self.lease:
            self.lease.close()
            self.lease = None

    def _launch(self, run_id):
        env = os.environ.copy()
        env.update({"PYBAMM_DISABLE_TELEMETRY": "true", "OPENBLAS_NUM_THREADS": "1",
                    "OMP_NUM_THREADS": "1", "MKL_NUM_THREADS": "1", "VECLIB_MAXIMUM_THREADS": "1"})
        process = subprocess.Popen([sys.executable, "-m", "services.api.worker", str(self.store.directory),
                                    run_id, str(os.getpid())], cwd=ROOT, stdin=subprocess.DEVNULL,
                                   env=env, close_fds=True)
        self.children[run_id] = (process, time.monotonic())

    def _dispatch(self):
        while not self.closing.is_set():
            self.wake.clear()
            try:
                with self.lock:
                    for run_id, (process, start) in list(self.children.items()):
                        if process.poll() is not None:
                            self.children.pop(run_id)
                            if self.store.job(run_id)["status"] == "running":
                                self.store.stop(run_id, "failed", "Solver process stopped before recording a result.")
                        elif time.monotonic() - start > self.timeout_s:
                            terminate(process)
                            self.store.stop(run_id, "failed", "Solver exceeded the wall-time limit. Reduce the study size.")
                            self.children.pop(run_id)
                    while not self.closing.is_set() and len(self.children) < self.max_workers:
                        run_id = self.store.claim()
                        if run_id is None:
                            break
                        try:
                            self._launch(run_id)
                        except OSError:
                            LOG.exception("Could not start solver process")
                            self.store.stop(run_id, "failed", "Could not start a solver worker.")
            except Exception:
                LOG.exception("Solver dispatcher could not complete a scheduling cycle")
            self.wake.wait(0.12 if self.children else 2)

    def cancel(self, run_id):
        with self.lock:
            previous = self.store.request_cancel(run_id)
            if previous == "running":
                item = self.children.pop(run_id, None)
                if item:
                    process, _ = item
                    # Give a cooperative solver a short opportunity to preserve its completed frames.
                    try:
                        process.wait(timeout=0.16)
                    except subprocess.TimeoutExpired:
                        terminate(process)
                self.store.stop(run_id, "cancelled", "Cancelled by user. Solver process stopped.")
            job = self.store.job(run_id)
        self.wake.set()
        return job
