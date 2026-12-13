"""Exercise real HTTP handlers, isolated SQLite files and supervised Python solver processes."""
import csv
import io
import time
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy

import pytest
from fastapi.testclient import TestClient

from packages.domain import preflight, presets, seed_presets
from services.api.main import create_app
from services.api.storage import Store


def until(client, job_id, statuses, timeout=45):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        job = client.get(f"/api/runs/{job_id}").json()
        if job["status"] in statuses:
            return job
        time.sleep(.04)
    pytest.fail(f"Run {job_id} failed to reach {statuses}; last state {job}")


def run(client, project, **kwargs):
    response = client.post("/api/runs", json={"projectId": project["id"], "revision": project["revision"],
                                             "engine": "network", **kwargs})
    assert response.status_code == 202, response.text
    return response.json()


def test_seed_import_persistence_revisions_and_conflict(tmp_path):
    with TestClient(create_app(tmp_path)) as client:
        assert client.get("/api/health").json()["status"] == "ok"
        assert client.get("/api/capabilities").json()["maxWorkers"] == 2
        projects = client.get("/api/projects").json()
        assert [p["id"] for p in projects] == ["baseline", "option-a", "option-b", "final-pick"]
        for project in projects:
            assert client.post("/api/preflight", json={"design": project["design"]}).json()["valid"]
        design = deepcopy(projects[0]["design"])
        design["name"] = "Independent review module"
        new = client.post("/api/projects", json={"design": design})
        assert new.status_code == 201
        new = new.json()
        assert new["designHash"] == projects[0]["designHash"]
        assert client.put(f"/api/projects/{new['id']}", json={"revision": 1, "design": design}).json()["revision"] == 1
        def change(ambient):
            edited = deepcopy(design)
            edited["scenario"]["ambientC"] = ambient
            return client.put(f"/api/projects/{new['id']}", json={"revision": 1, "design": edited})
        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(change, [26, 37]))
        assert sorted(r.status_code for r in responses) == [200, 409]
        current = next(r.json() for r in responses if r.status_code == 200)
        assert current["revision"] == 2 and current["designHash"] != new["designHash"]
        assert client.get(f"/api/projects/{new['id']}/revisions/1").json() == new
        assert client.get("/api/projects/baseline").json() == projects[0]
        assert client.post("/api/runs", json={"projectId": new["id"], "revision": 1}).status_code == 409
    with TestClient(create_app(tmp_path)) as client:
        assert client.get(f"/api/projects/{new['id']}").json() == current
        assert len(client.get("/api/projects").json()) == 5


def test_malformed_and_unsolvable_inputs_are_distinct(tmp_path):
    with TestClient(create_app(tmp_path)) as client:
        design = client.get("/api/projects/baseline").json()["design"]
        broken = dict(design, schemaVersion=9)
        assert client.post("/api/projects", json={"design": broken}).status_code == 422
        assert client.post("/api/preflight", content=b"x"*(2*1024*1024+1)).status_code == 413
        assert client.get("/api/nonexistent").status_code == 404
        # A geometrically valid editable draft can have a broken electrical assignment.
        design["cells"][0]["polarity"] = -1
        draft = client.post("/api/projects", json={"design": design}).json()
        result = client.post("/api/preflight", json={"design": draft["design"]}).json()
        assert not result["valid"] and result["errors"]
        response = client.post("/api/runs", json={"projectId": draft["id"], "revision": 1})
        assert response.status_code == 422 and "Preflight failed" in response.text


def test_real_worker_chunks_csv_cache_and_immutable_sweep(tmp_path):
    with TestClient(create_app(tmp_path)) as client:
        p = client.get("/api/projects/baseline").json()
        sc = {**p["design"]["scenario"], "name": "API fixture · 62 s discharge",
              "steps": [{"kind": "discharge", "durationS": 62, "rateC": .15}], "initialSoc": .7,
              "sampleS": 1, "maxStepS": .5}
        job = run(client, p, scenario=sc)
        finished = until(client, job["id"], {"succeeded", "failed", "terminated-by-limit"})
        assert finished["status"] == "succeeded", finished["message"]
        assert finished["progressS"] == pytest.approx(62)
        path = f"/api/runs/{job['id']}"
        record = client.get(path + "/result").json()
        frames = record["result"]["frames"]
        assert len(frames) == 63
        assert len(frames[-1]["tempC"]) == len(record["result"]["cellIds"]) == 117
        assert frames[-1]["deliveredWh"] > 0
        assert record["design"]["scenario"] == sc
        assert record["job"]["designHash"] != p["designHash"]
        assert client.get("/api/projects/baseline").json() == p
        assert record["result"]["modelFingerprint"] == finished["modelFingerprint"]
        meta = client.get(path + "/metadata").json()
        assert "frames" not in meta["result"] and meta["sampleCount"] == len(frames)
        chunk = client.get(path + "/frames?offset=19&limit=31").json()
        assert chunk["frames"] == frames[19:50] and chunk["total"] == len(frames)
        assert client.get(path + "/frames?offset=200&limit=8").json()["frames"] == []
        assert client.get(path + "/frames?limit=9000").status_code == 422
        csv_file = client.get(path + "/export.csv?cellId=C001")
        parsed = list(csv.DictReader(io.StringIO(csv_file.text)))
        assert len(parsed) == len(frames)
        assert float(parsed[-1]["time_s"]) == frames[-1]["t"]
        index = record["result"]["cellIds"].index("C001")
        assert float(parsed[-1]["cell_temp_C_C001"]) == frames[-1]["tempC"][index]
        assert csv_file.headers["x-volttwin-design-hash"] == job["designHash"]
        assert client.get(path + "/export.csv?cellId=missing").status_code == 422
        cached = run(client, p, scenario=sc)
        assert cached["status"] == "succeeded" and cached["reusedFrom"] == job["id"]
        assert client.get(f"/api/runs/{cached['id']}/result").json()["result"]["frames"] == frames
        changed = deepcopy(p["design"])
        changed["scenario"]["ambientC"] = 22
        assert client.put("/api/projects/baseline", json={"revision": 1, "design": changed}).status_code == 200
        assert client.get(path + "/result").json()["design"]["scenario"] == sc
    with TestClient(create_app(tmp_path)) as client:
        assert client.get(path + "/metadata").json()["result"]["designHash"] == job["designHash"]


def test_cancellation_stops_process_and_removes_queued_work(tmp_path):
    app = create_app(tmp_path, max_workers=1)
    with TestClient(app) as client:
        p = client.get("/api/projects/baseline").json()
        slow = {**p["design"]["scenario"], "maxStepS": .11}
        active = run(client, p, scenario=slow, force=True)
        until(client, active["id"], {"running"})
        with app.state.jobs.lock:
            process = app.state.jobs.children[active["id"]][0]
        queued = run(client, p, scenario=slow, force=True)
        assert client.post(f"/api/runs/{queued['id']}/cancel").json()["status"] == "cancelled"
        assert client.post(f"/api/runs/{active['id']}/cancel").json()["status"] == "cancelled"
        assert process.poll() is not None
        assert client.get(f"/api/runs/{queued['id']}/result").status_code == 409
        assert client.post(f"/api/runs/{active['id']}/cancel").json()["status"] == "cancelled"


def test_interrupted_jobs_and_single_dispatcher(tmp_path):
    store = Store(tmp_path)
    store.initialize(presets())
    p = store.project("baseline")
    checks = preflight(p["design"])
    job = store.enqueue(p, p["design"], checks, "network", "restart-test")
    assert store.claim() == job["id"]
    queued = store.enqueue(p, p["design"], checks, "network", "restart-test", force=True)
    with TestClient(create_app(tmp_path)) as client:
        for record in [job, queued]:
            restored = client.get(f"/api/runs/{record['id']}").json()
            assert restored["status"] == "failed" and "Interrupted" in restored["message"]
            assert client.get(f"/api/runs/{record['id']}/result").status_code == 409
        with pytest.raises(RuntimeError, match="already has a VoltTwin server"):
            with TestClient(create_app(tmp_path)):
                pass
        assert client.get("/api/health").json()["status"] == "ok"


def test_timeout_releases_capacity(tmp_path):
    with TestClient(create_app(tmp_path, max_workers=1, timeout_s=.02)) as client:
        p = client.get("/api/projects/baseline").json()
        job = run(client, p, force=True)
        state = until(client, job["id"], {"failed", "succeeded"})
        assert state["status"] == "failed" and "wall-time" in state["message"]
        assert client.get(f"/api/runs/{job['id']}/result").status_code == 409


def test_new_presets_reach_existing_workspaces_once(tmp_path):
    # A workspace seeded before the final pick existed, with an edited baseline.
    store = Store(tmp_path)
    store.initialize(presets())
    base = store.project("baseline")
    edited = deepcopy(base["design"])
    edited["scenario"]["ambientC"] = 30
    store.save("baseline", 1, edited)
    assert [p["id"] for p in store.projects()] == ["baseline", "option-a", "option-b"]
    store.initialize(seed_presets())
    ids = [p["id"] for p in store.projects()]
    assert ids == ["baseline", "option-a", "option-b", "final-pick"]
    assert store.project("baseline")["revision"] == 2
    final = store.project("final-pick")["design"]
    assert final["series"] == 13 and final["parallel"] == 11 and len(final["cells"]) == 143
    store.initialize(seed_presets())
    assert [p["id"] for p in store.projects()] == ids
