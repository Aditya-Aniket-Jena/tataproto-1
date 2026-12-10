"""Run the production API and its real worker processes in an isolated, temporary database."""
import gzip
import json
import os
from pathlib import Path
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))


def collect(destination):
    with tempfile.TemporaryDirectory(prefix="volttwin-evidence-") as data_dir:
        os.environ["VOLTTWIN_DATA_DIR"] = data_dir
        os.environ["PYBAMM_DISABLE_TELEMETRY"] = "true"
        from fastapi.testclient import TestClient
        from services.api.main import app

        with TestClient(app) as client:
            sessions = []
            ids = ["baseline", "option-a", "option-b"]
            for identifier in ids:
                project = client.get("/api/projects/" + identifier).json()
                response = client.post("/api/runs", json={"projectId": identifier, "revision": project["revision"], "engine": "network"})
                response.raise_for_status()
                sessions.append(response.json()["id"])
            records = []
            for identifier, job_id in zip(ids, sessions):
                deadline = time.monotonic() + 150
                while time.monotonic() < deadline:
                    job = client.get("/api/runs/" + job_id).json()
                    if job["status"] not in ("queued", "running"):
                        break
                    time.sleep(.15)
                assert job["status"] == "succeeded", (identifier, job["status"], job["message"])
                response = client.get("/api/runs/" + job_id + "/result")
                response.raise_for_status()
                records.append(response.json())
            with gzip.open(destination, "wt", encoding="utf-8") as output:
                json.dump(records, output, allow_nan=False, separators=(",", ":"))


if __name__ == "__main__":
    collect(sys.argv[1])
