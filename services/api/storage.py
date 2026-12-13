"""Transactional revision storage and compressed simulation evidence."""
from __future__ import annotations

import hashlib
import json
import sqlite3
import uuid
import zlib
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator


class ApiError(Exception):
    def __init__(self, status: int, message: str):
        self.status, self.message = status, message
        super().__init__(message)


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def json_bytes(value) -> bytes:
    return json.dumps(value, allow_nan=False, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def pack(value) -> bytes:
    return zlib.compress(json_bytes(value), level=3)


def unpack(blob):
    return json.loads(zlib.decompress(blob))


def normalized(value):
    # JavaScript serializes 35.0 as 35. Persist the same numerical fingerprint after a round trip.
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, list):
        return [normalized(item) for item in value]
    if isinstance(value, dict):
        return {key: normalized(item) for key, item in value.items()}
    return value


def fingerprint(value) -> str:
    return hashlib.sha256(json_bytes(normalized(value))).hexdigest()


def design_hash(design: dict) -> str:
    values = {key: value for key, value in design.items() if key != "name"}
    values["scenario"] = {k: v for k, v in values["scenario"].items() if k != "name"}
    return fingerprint(values)


def scenario_hash(scenario: dict) -> str:
    return fingerprint({k: v for k, v in scenario.items() if k != "name"})


SCHEMA = """
CREATE TABLE IF NOT EXISTS project(
 id TEXT PRIMARY KEY, revision INTEGER NOT NULL, created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS revision(
 project_id TEXT NOT NULL REFERENCES project(id), number INTEGER NOT NULL,
 design_hash TEXT NOT NULL, design BLOB NOT NULL, created TEXT NOT NULL,
 PRIMARY KEY(project_id, number)
);
CREATE TABLE IF NOT EXISTS artifact(
 id TEXT PRIMARY KEY, metadata BLOB NOT NULL, samples INTEGER NOT NULL, bytes INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS frame_chunk(
 artifact_id TEXT NOT NULL REFERENCES artifact(id) ON DELETE CASCADE, first_sample INTEGER NOT NULL,
 sample_count INTEGER NOT NULL, frames BLOB NOT NULL, PRIMARY KEY(artifact_id, first_sample)
);
CREATE TABLE IF NOT EXISTS job(
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL, revision INTEGER NOT NULL,
 design_hash TEXT NOT NULL, scenario_hash TEXT NOT NULL, engine TEXT NOT NULL,
 engine_fingerprint TEXT NOT NULL, cache_key TEXT NOT NULL,
 status TEXT NOT NULL, progress REAL NOT NULL DEFAULT 0, message TEXT NOT NULL,
 design BLOB NOT NULL, preflight BLOB NOT NULL, artifact_id TEXT REFERENCES artifact(id),
 reused_from TEXT, created TEXT NOT NULL, started TEXT, finished TEXT,
 cancel_requested INTEGER NOT NULL DEFAULT 0,
 FOREIGN KEY(project_id,revision) REFERENCES revision(project_id,number)
);
CREATE INDEX IF NOT EXISTS job_status ON job(status,created);
CREATE INDEX IF NOT EXISTS job_cache ON job(cache_key);
CREATE INDEX IF NOT EXISTS job_project ON job(project_id,created);
CREATE TABLE IF NOT EXISTS setting(key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""

ACTIVE = ("queued", "running")
TERMINAL = {"succeeded", "terminated-by-limit", "failed", "cancelled"}
CHUNK_SIZE = 24
MAX_PENDING = 16
MAX_FINISHED = 80
MAX_ARTIFACT_BYTES = 192 * 1024 * 1024


class Store:
    def __init__(self, data_dir: Path):
        self.directory = Path(data_dir).resolve()
        self.path = self.directory / "volttwin.sqlite3"

    @contextmanager
    def db(self, *, write=False) -> Iterator[sqlite3.Connection]:
        con = sqlite3.connect(self.path, timeout=15, isolation_level=None)
        con.row_factory = sqlite3.Row
        try:
            con.execute("PRAGMA foreign_keys=ON")
            if write:
                con.execute("BEGIN IMMEDIATE")
            yield con
            if write:
                con.commit()
        finally:
            con.close()

    def initialize(self, seeds: dict):
        self.directory.mkdir(parents=True, exist_ok=True)
        with self.db() as con:
            con.execute("PRAGMA journal_mode=WAL")
            con.executescript(SCHEMA)
        with self.db(write=True) as con:
            if not con.execute("SELECT 1 FROM setting WHERE key='seeded'").fetchone():
                for project_id, design in seeds.items():
                    self._new(con, project_id, design)
                    con.execute("INSERT OR IGNORE INTO setting VALUES (?, '1')", ("seeded:" + project_id,))
                con.execute("INSERT INTO setting VALUES ('seeded','1')")
            # Presets added after a workspace was first seeded are added once; existing projects are never touched.
            for project_id, design in seeds.items():
                key = "seeded:" + project_id
                if con.execute("SELECT 1 FROM setting WHERE key=?", (key,)).fetchone():
                    continue
                if not con.execute("SELECT 1 FROM project WHERE id=?", (project_id,)).fetchone():
                    self._new(con, project_id, design)
                con.execute("INSERT INTO setting VALUES (?, '1')", (key,))

    def _new(self, con, project_id, design):
        stamp = now()
        digest = design_hash(design)
        con.execute("INSERT INTO project VALUES (?,?,?)", (project_id, 1, stamp))
        con.execute("INSERT INTO revision VALUES (?,?,?,?,?)", (project_id, 1, digest, pack(design), stamp))
        return {"id": project_id, "revision": 1, "designHash": digest, "design": design}

    def new(self, design):
        with self.db(write=True) as con:
            return self._new(con, str(uuid.uuid4()), design)

    @staticmethod
    def _project(row):
        if row is None:
            raise ApiError(404, "Project or revision does not exist.")
        return {"id": row["project_id"], "revision": row["number"],
                "designHash": row["design_hash"], "design": unpack(row["design"])}

    def projects(self):
        with self.db() as con:
            rows = con.execute("""SELECT r.* FROM project p JOIN revision r
                ON r.project_id=p.id AND r.number=p.revision ORDER BY p.rowid""")
            return [self._project(row) for row in rows]

    def project(self, project_id, revision=None):
        with self.db() as con:
            if revision is None:
                row = con.execute("""SELECT r.* FROM project p JOIN revision r
                    ON r.project_id=p.id AND r.number=p.revision WHERE p.id=?""", (project_id,)).fetchone()
            else:
                row = con.execute("SELECT * FROM revision WHERE project_id=? AND number=?",
                                  (project_id, revision)).fetchone()
            return self._project(row)

    @staticmethod
    def require_current(con, project_id, expected):
        row = con.execute("SELECT revision FROM project WHERE id=?", (project_id,)).fetchone()
        if not row:
            raise ApiError(404, "Project does not exist.")
        if row["revision"] != expected:
            raise ApiError(409, f"Project is at revision {row['revision']}. Reopen it before saving or running.")

    def save(self, project_id, expected, design):
        blob, digest = pack(design), design_hash(design)
        with self.db(write=True) as con:
            self.require_current(con, project_id, expected)
            row = con.execute("SELECT design FROM revision WHERE project_id=? AND number=?",
                              (project_id, expected)).fetchone()
            # Formatting-only changes and repeated autosaves are idempotent.
            if unpack(row["design"]) != design:
                expected += 1
                con.execute("INSERT INTO revision VALUES (?,?,?,?,?)", (project_id, expected, digest, blob, now()))
                con.execute("UPDATE project SET revision=? WHERE id=?", (expected, project_id))
        return {"id": project_id, "revision": expected, "designHash": digest, "design": design}

    @staticmethod
    def _job(row):
        if row is None:
            raise ApiError(404, "Run does not exist.")
        return {"id": row["id"], "projectId": row["project_id"], "revision": row["revision"],
                "designHash": row["design_hash"], "scenarioHash": row["scenario_hash"], "engine": row["engine"],
                "status": row["status"], "progressS": row["progress"], "message": row["message"],
                "createdAt": row["created"], "startedAt": row["started"], "finishedAt": row["finished"],
                "modelFingerprint": row["engine_fingerprint"], "reusedFrom": row["reused_from"]}

    def enqueue(self, project, design, checks, engine, engine_fingerprint, force=False):
        digest = design_hash(design)
        scenario = scenario_hash(design["scenario"])
        key = fingerprint([digest, scenario, engine, engine_fingerprint])
        run_id, stamp = str(uuid.uuid4()), now()
        with self.db(write=True) as con:
            self.require_current(con, project["id"], project["revision"])
            if not force:
                active_match = con.execute("""SELECT * FROM job WHERE cache_key=? AND project_id=? AND revision=?
                    AND status IN ('queued','running') AND cancel_requested=0 ORDER BY rowid DESC LIMIT 1""",
                                           (key, project["id"], project["revision"])).fetchone()
                if active_match and unpack(active_match["design"]) == design:
                    return self._job(active_match)
            cached = None if force else con.execute("""SELECT * FROM job WHERE cache_key=? AND
                artifact_id IS NOT NULL AND status IN ('succeeded','terminated-by-limit')
                ORDER BY rowid DESC LIMIT 1""", (key,)).fetchone()
            active = con.execute("SELECT COUNT(*) FROM job WHERE status IN ('queued','running')").fetchone()[0]
            if not cached and active >= MAX_PENDING:
                raise ApiError(429, f"The local solver queue already holds {MAX_PENDING} jobs. Try again when one finishes.")
            con.execute("""INSERT INTO job(id,project_id,revision,design_hash,scenario_hash,engine,
                engine_fingerprint,cache_key,status,progress,message,design,preflight,artifact_id,reused_from,
                created,finished) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (run_id, project["id"], project["revision"], digest, scenario, engine, engine_fingerprint,
                 key, cached["status"] if cached else "queued", cached["progress"] if cached else 0,
                 "Reused recorded result for identical inputs and model." if cached else "Waiting for a solver worker.",
                 pack(design), pack(checks), cached["artifact_id"] if cached else None,
                 cached["artifact_id"] if cached else None, stamp, stamp if cached else None))
            if cached:
                self._prune(con)
            return self._job(con.execute("SELECT * FROM job WHERE id=?", (run_id,)).fetchone())

    def job(self, run_id):
        with self.db() as con:
            return self._job(con.execute("SELECT * FROM job WHERE id=?", (run_id,)).fetchone())

    def jobs(self, project_id=None):
        with self.db() as con:
            where = " WHERE project_id=?" if project_id else ""
            rows = con.execute("SELECT * FROM job" + where + " ORDER BY rowid DESC", (project_id,) if project_id else ())
            return [self._job(r) for r in rows]

    def claim(self):
        with self.db(write=True) as con:
            row = con.execute("SELECT id FROM job WHERE status='queued' ORDER BY rowid LIMIT 1").fetchone()
            if not row:
                return None
            con.execute("UPDATE job SET status='running',started=?,message=? WHERE id=?",
                        (now(), "Starting the numerical solver.", row["id"]))
            return row["id"]

    def inputs(self, run_id):
        with self.db() as con:
            row = con.execute("SELECT design,engine FROM job WHERE id=?", (run_id,)).fetchone()
            return unpack(row["design"]), row["engine"]

    def progress(self, run_id, seconds):
        with self.db(write=True) as con:
            con.execute("""UPDATE job SET progress=MAX(progress,?),message='Solving'
                           WHERE id=? AND status='running'""", (seconds, run_id))

    def cancelled(self, run_id):
        with self.db() as con:
            row = con.execute("SELECT status,cancel_requested FROM job WHERE id=?", (run_id,)).fetchone()
            return not row or row["status"] != "running" or bool(row["cancel_requested"])

    def request_cancel(self, run_id):
        with self.db(write=True) as con:
            row = con.execute("SELECT * FROM job WHERE id=?", (run_id,)).fetchone()
            job = self._job(row)
            if job["status"] == "queued":
                con.execute("UPDATE job SET cancel_requested=1,status='cancelled',finished=?,message=? WHERE id=?",
                            (now(), "Cancelled before execution.", run_id))
                self._prune(con)
            elif job["status"] == "running":
                con.execute("UPDATE job SET cancel_requested=1,message=? WHERE id=?",
                            ("Stopping the numerical solver.", run_id))
            return job["status"]

    def stop(self, run_id, status, message):
        with self.db(write=True) as con:
            con.execute("""UPDATE job SET status=?,finished=?,message=? WHERE id=? AND
                           status IN ('running','queued')""", (status, now(), message, run_id))
            self._prune(con)

    def interrupted(self):
        with self.db(write=True) as con:
            con.execute("""UPDATE job SET status='failed',finished=?,message=? WHERE status IN ('running','queued')""",
                        (now(), "Interrupted by server shutdown or restart. Start a new run to recompute."))
            self._prune(con)

    def finish(self, run_id, result):
        status = result["status"]
        if status not in TERMINAL:
            raise ValueError("Solver returned an unsupported final state.")
        frames = result["frames"]
        origin = self.job(run_id)
        computed_at = now()
        metadata = pack({**{k: v for k, v in result.items() if k != "frames"}, "calculation": {
            "runId": run_id, "projectId": origin["projectId"], "revision": origin["revision"],
            "startedAt": origin["startedAt"], "finishedAt": computed_at,
            "modelFingerprint": origin["modelFingerprint"]}})
        chunks = [(run_id, i, len(frames[i:i+CHUNK_SIZE]), pack(frames[i:i+CHUNK_SIZE]))
                  for i in range(0, len(frames), CHUNK_SIZE)]
        size = len(metadata) + sum(len(item[-1]) for item in chunks)
        if size > MAX_ARTIFACT_BYTES // 4:
            raise ValueError("Result exceeds the local per-run size bound. Increase the output interval.")
        with self.db(write=True) as con:
            row = con.execute("SELECT status,cancel_requested FROM job WHERE id=?", (run_id,)).fetchone()
            if not row or row["status"] != "running" or (row["cancel_requested"] and status != "cancelled"):
                return
            con.execute("INSERT INTO artifact VALUES (?,?,?,?)", (run_id, metadata, len(frames), size))
            con.executemany("INSERT INTO frame_chunk VALUES (?,?,?,?)", chunks)
            seconds = frames[-1]["t"] if frames else 0
            con.execute("UPDATE job SET status=?,progress=MAX(progress,?),message=?,artifact_id=?,finished=? WHERE id=?",
                        (status, seconds, result["reason"], run_id, now(), run_id))
            self._prune(con)

    @staticmethod
    def _prune(con):
        con.execute("""DELETE FROM job WHERE id IN (
            SELECT id FROM job WHERE status NOT IN ('queued','running') ORDER BY rowid DESC LIMIT -1 OFFSET ?)""",
                    (MAX_FINISHED,))
        con.execute("DELETE FROM artifact WHERE id NOT IN (SELECT artifact_id FROM job WHERE artifact_id IS NOT NULL)")
        total = con.execute("SELECT COALESCE(SUM(bytes),0) FROM artifact").fetchone()[0]
        while total > MAX_ARTIFACT_BYTES:
            row = con.execute("""SELECT a.id,a.bytes FROM artifact a JOIN job j ON j.artifact_id=a.id
                                 GROUP BY a.id ORDER BY MAX(j.rowid) LIMIT 1""").fetchone()
            con.execute("DELETE FROM job WHERE artifact_id=?", (row["id"],))
            con.execute("DELETE FROM artifact WHERE id=?", (row["id"],))
            total -= row["bytes"]

    @staticmethod
    def _artifact(con, run_id):
        row = con.execute("""SELECT j.*,a.metadata,a.samples FROM job j LEFT JOIN artifact a ON a.id=j.artifact_id
                             WHERE j.id=?""", (run_id,)).fetchone()
        if row is None:
            raise ApiError(404, "Run does not exist.")
        if row["artifact_id"] is None:
            raise ApiError(409, "No recorded solver result is available. " + row["message"])
        return row

    @staticmethod
    def _frames(con, artifact_id, offset, limit):
        rows = con.execute("""SELECT first_sample,frames FROM frame_chunk WHERE artifact_id=? AND
            first_sample<? AND first_sample+sample_count>? ORDER BY first_sample""",
                           (artifact_id, offset + limit, offset))
        frames = []
        for row in rows:
            first = row["first_sample"]
            frames.extend(unpack(row["frames"])[max(0, offset-first):offset+limit-first])
        return frames

    def frames(self, run_id, offset, limit):
        with self.db() as con:
            con.execute("BEGIN")
            row = self._artifact(con, run_id)
            return {"offset": offset, "limit": limit, "total": row["samples"],
                    "cellIds": unpack(row["metadata"])["cellIds"],
                    "frames": self._frames(con, row["artifact_id"], offset, limit)}

    def record(self, run_id, with_frames=True):
        with self.db() as con:
            con.execute("BEGIN")
            row = self._artifact(con, run_id)
            meta, design = unpack(row["metadata"]), unpack(row["design"])
            meta.update({"designHash": row["design_hash"], "scenarioHash": row["scenario_hash"],
                         "inputRevision": row["revision"], "modelFingerprint": row["engine_fingerprint"],
                         "seed": design["scenario"]["seed"], "sampleCount": row["samples"],
                         "createdAt": row["created"], "startedAt": row["started"], "finishedAt": row["finished"],
                         "computedRunId": row["artifact_id"]})
            if with_frames:
                meta["frames"] = self._frames(con, row["artifact_id"], 0, row["samples"])
            return {"job": self._job(row), "design": design, "preflight": unpack(row["preflight"]),
                    "result": meta, "sampleCount": row["samples"]}

    def iter_frames(self, run_id):
        """Take a read snapshot for streaming exports while writers continue in WAL mode."""
        with self.db() as con:
            con.execute("BEGIN")
            row = self._artifact(con, run_id)
            chunks = con.execute("SELECT frames FROM frame_chunk WHERE artifact_id=? ORDER BY first_sample",
                                 (row["artifact_id"],))
            for chunk in chunks:
                yield from unpack(chunk["frames"])
