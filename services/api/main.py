"""Same-origin local VoltTwin API and static application."""
from __future__ import annotations

import csv
from copy import deepcopy
import importlib.metadata
import importlib.util
import io
import math
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, ConfigDict, Field
from starlette.middleware.gzip import GZipMiddleware

from packages.domain import catalogue, preflight, seed_presets, validate_design
from .jobs import JobManager, ROOT, engine_fingerprint
from .storage import ApiError, MAX_FINISHED, MAX_PENDING, Store, design_hash

VERSION = "1.0.0"
MAX_BODY = 2 * 1024 * 1024
MAX_NODE_SAMPLES = 650_000


class BodyLimit:
    """Bound JSON imports even for requests without a Content-Length header."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] not in {"POST", "PUT", "PATCH"}:
            return await self.app(scope, receive, send)
        headers = dict(scope["headers"])
        failure = JSONResponse({"detail": "Input exceeds the 2 MiB request limit."}, status_code=413)
        try:
            declared = int(headers.get(b"content-length", 0))
        except ValueError:
            return await JSONResponse({"detail": "Invalid Content-Length."}, status_code=400)(scope, receive, send)
        if declared > MAX_BODY:
            return await failure(scope, receive, send)
        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            if len(body) + len(chunk) > MAX_BODY:
                return await failure(scope, receive, send)
            body.extend(chunk)
            if not message.get("more_body"):
                break
        sent = False

        async def replay():
            nonlocal sent
            if sent:
                return await receive()
            sent = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        return await self.app(scope, replay, send)


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class DesignInput(Input):
    design: dict[str, Any]


Revision = Annotated[int, Field(strict=True, ge=1)]


class SaveInput(DesignInput):
    revision: Revision


class ComparisonCandidate(Input):
    projectId: Annotated[str, Field(min_length=1,max_length=80)]
    revision: Revision


class ComparisonInput(Input):
    referenceProjectId: Annotated[str, Field(min_length=1,max_length=80)]
    referenceRevision: Revision
    candidates: Annotated[list[ComparisonCandidate],Field(min_length=2,max_length=4)]


class RunInput(Input):
    projectId: Annotated[str, Field(min_length=1, max_length=80)]
    revision: Revision
    engine: Literal["network", "pybamm"] = "network"
    scenario: dict[str, Any] | None = None
    force: bool = False


class ProjectOut(BaseModel):
    id: str
    revision: int
    designHash: str
    design: dict[str, Any]


class JobOut(BaseModel):
    id: str
    projectId: str
    revision: int
    designHash: str
    scenarioHash: str
    engine: Literal["network", "pybamm"]
    status: Literal["queued", "running", "succeeded", "terminated-by-limit", "failed", "cancelled"]
    progressS: float
    message: str
    createdAt: str
    startedAt: str | None
    finishedAt: str | None
    modelFingerprint: str
    reusedFrom: str | None


def checked(design, *, compile_model=False):
    try:
        return preflight(design) if compile_model else validate_design(design)
    except (ValueError, OverflowError, TypeError, KeyError) as exc:
        detail = str(exc)[:500] if isinstance(exc, ValueError) else "A design field has an invalid type or range."
        raise ApiError(422, detail) from None


def capabilities(workers):
    from services import simulation
    network = callable(getattr(simulation, "run_network", None))
    pybamm = callable(getattr(simulation, "run_pybamm", None)) and importlib.util.find_spec("pybamm") is not None
    return {"schemaVersion": 1, "network": network, "pybamm": pybamm,
            "pybammVersion": importlib.metadata.version("pybamm") if pybamm else None,
            "maxWorkers": workers, "maxPending": MAX_PENDING, "retainedRuns": MAX_FINISHED,
            "referenceCell": "LG M50 / Chen2020", "storage": "SQLite", "apiVersion": VERSION}


CSV_FIELDS = {
    "time_s": "t", "pack_voltage_V": "voltageV", "pack_current_A": "currentA",
    "requested_current_A": "requestedA", "mean_soc_fraction": "soc", "min_temp_C": "minC",
    "mean_temp_C": "meanC", "max_temp_C": "maxC", "heat_generation_W": "heatW",
    "delivered_Wh": "deliveredWh", "accepted_Wh": "acceptedWh", "auxiliary_Wh": "auxWh",
    "bms_state": "bms", "protocol_step": "step",
}


def csv_export(store, run_id, cell_id):
    record = store.record(run_id, with_frames=False)
    cell_ids = record["result"]["cellIds"]
    if cell_id is not None and cell_id not in cell_ids:
        raise ApiError(422, "Selected cell is absent from this run snapshot.")
    i = cell_ids.index(cell_id) if cell_id else None
    stream = store.iter_frames(run_id)
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    try:
        first = next(stream, None)
        probes = list(first["probesC"]) if first else []
        headers = list(CSV_FIELDS) + [f"probe_temp_C_{probe}" for probe in probes]
        if i is not None:
            headers += [f"{measure}_{cell_id}" for measure in ("cell_temp_C", "cell_soc_fraction", "cell_voltage_V", "cell_current_A")]
        writer.writerow(headers)
        def row(frame):
            values = [frame[key] for key in CSV_FIELDS.values()] + [frame["probesC"].get(p) for p in probes]
            if i is not None:
                values.extend(frame[key][i] for key in ("tempC", "cellSoc", "cellV", "cellA"))
            return values
        if first:
            writer.writerow(row(first))
        writer.writerows(row(frame) for frame in stream)
    finally:
        stream.close()
    return Response(output.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="volttwin-{run_id}.csv"',
                             "X-VoltTwin-Design-Hash": record["job"]["designHash"]})


def create_app(data_dir: Path | str | None = None, *, max_workers=2, timeout_s=240) -> FastAPI:
    @asynccontextmanager
    async def lifespan(instance):
        # Resolve the environment per startup so a test or second installation can select its own data.
        store = Store(Path(data_dir or os.environ.get("VOLTTWIN_DATA_DIR", ROOT / ".volttwin")))
        manager = JobManager(store, max_workers, timeout_s)
        manager.start(seed_presets())
        instance.state.store, instance.state.jobs = store, manager
        try:
            yield
        finally:
            manager.shutdown()

    api = FastAPI(title="VoltTwin Studio", version=VERSION, lifespan=lifespan,
                  telemetry={"tracing": False, "metrics": False, "logs": False, "operation_spans": False},
                  description="Local immutable design revisions, engineering preflight and solver job records.")
    api.add_middleware(GZipMiddleware, minimum_size=2048, compresslevel=3)
    api.add_middleware(BodyLimit)

    @api.exception_handler(ApiError)
    async def api_error(request, exc):
        return JSONResponse({"detail": exc.message}, status_code=exc.status)

    @api.exception_handler(RequestValidationError)
    async def input_error(request, exc):
        # Rendering submitted values could echo non-finite invalid JSON on an error path.
        issues = [".".join(map(str, e["loc"])) + " — " + e["msg"] for e in exc.errors()[:8]]
        return JSONResponse({"detail": "Invalid request. " + " ".join(issues)}, status_code=422)

    @api.get("/api/health")
    def health():
        return {"status": "ok", "schemaVersion": 1, "version": VERSION}

    @api.get("/api/capabilities")
    def get_capabilities():
        return capabilities(max_workers)

    @api.get("/api/catalogue")
    def get_catalogue() -> list[dict]:
        return catalogue()

    @api.get("/api/projects", response_model=list[ProjectOut])
    def get_projects(request: Request):
        return request.app.state.store.projects()

    @api.get("/api/projects/{project_id}", response_model=ProjectOut)
    def get_project(project_id: str, request: Request):
        return request.app.state.store.project(project_id)

    @api.get("/api/projects/{project_id}/revisions/{revision}", response_model=ProjectOut)
    def get_revision(project_id: str, revision: int, request: Request):
        return request.app.state.store.project(project_id, revision)

    @api.post("/api/projects", response_model=ProjectOut, status_code=201)
    def create_project(body: DesignInput, request: Request):
        checked(body.design)
        return request.app.state.store.new(body.design)

    @api.put("/api/projects/{project_id}", response_model=ProjectOut)
    def save_project(project_id: str, body: SaveInput, request: Request):
        checked(body.design)
        return request.app.state.store.save(project_id, body.revision, body.design)

    @api.post("/api/preflight")
    def get_preflight(body: DesignInput) -> dict:
        return checked(body.design, compile_model=True)

    @api.post("/api/comparison-projects", response_model=list[ProjectOut])
    def comparison_projects(body: ComparisonInput, request: Request):
        store=request.app.state.store
        reference=store.project(body.referenceProjectId)
        if reference["revision"]!=body.referenceRevision:
            raise ApiError(409,"The reference design changed. Reload it before comparing.")
        ids=[c.projectId for c in body.candidates]
        if len(ids)!=len(set(ids)):
            raise ApiError(422,"Select distinct comparison designs.")
        snapshots=[]
        for candidate in body.candidates:
            source=store.project(candidate.projectId)
            if source["revision"]!=candidate.revision:
                raise ApiError(409,"A selected source design changed. Reopen it before comparing.")
            if source["design"].get("comparisonSource"):
                raise ApiError(422,"Select original saved designs rather than generated comparison studies.")
            snapshot=deepcopy(source["design"])
            common=reference["design"]
            if snapshot.get("rack") and common["profile"]!="solar":
                raise ApiError(422,"A solar rack cannot use vehicle requirements. Use a stationary comparison reference.")
            snapshot.update(profile=common["profile"],limits=deepcopy(common["limits"]),scenario=deepcopy(common["scenario"]),
                            name=source["design"]["name"][:175]+" · comparison",
                            comparisonSource=dict(projectId=source["id"],revision=source["revision"],designHash=source["designHash"]))
            report=checked(snapshot,compile_model=True)
            if not report["valid"]:
                raise ApiError(422,f'{source["design"]["name"]}: '+" ".join(report["errors"])[:700])
            snapshots.append(snapshot)
        # Validate every source before creating snapshots. Reuse exact immutable inputs only.
        existing=store.projects()
        return [next((p for p in existing if p["designHash"]==design_hash(d)),None) or store.new(d) for d in snapshots]

    @api.get("/api/validation/benchmarks")
    def validation_benchmarks():
        from services.simulation.verification import numerical_benchmarks
        return numerical_benchmarks(engine_fingerprint("network"))

    @api.post("/api/runs", response_model=JobOut, status_code=202)
    def create_run(body: RunInput, request: Request):
        store, manager = request.app.state.store, request.app.state.jobs
        project = store.project(body.projectId)
        if project["revision"] != body.revision:
            raise ApiError(409, f"Run requested revision {body.revision}, current revision is {project['revision']}.")
        design = project["design"] if body.scenario is None else {**project["design"], "scenario": body.scenario}
        compiled = checked(design, compile_model=True)
        if body.engine == "network":
            if not compiled["valid"]:
                raise ApiError(422, "Preflight failed. " + " ".join(compiled["errors"])[:800])
            scenario = design["scenario"]
            seconds = sum(step["durationS"] for step in scenario["steps"]) * scenario["repeats"]
            if (math.ceil(seconds / scenario["sampleS"])+1) * len(design["cells"]) > MAX_NODE_SAMPLES:
                raise ApiError(422, "Output is too large for a local run. Increase the sample interval or reduce the module.")
        if not capabilities(max_workers)[body.engine]:
            raise ApiError(503, f"The {body.engine} simulation engine is unavailable in this installation.")
        job = store.enqueue(project, design, compiled, body.engine, engine_fingerprint(body.engine), body.force)
        manager.wake.set()
        return job

    @api.get("/api/runs", response_model=list[JobOut])
    def get_jobs(request: Request, projectId: str | None = None):
        return request.app.state.store.jobs(projectId)

    @api.get("/api/runs/{run_id}", response_model=JobOut)
    def get_job(run_id: str, request: Request):
        return request.app.state.store.job(run_id)

    @api.post("/api/runs/{run_id}/cancel", response_model=JobOut)
    def cancel(run_id: str, request: Request):
        return request.app.state.jobs.cancel(run_id)

    @api.get("/api/runs/{run_id}/result")
    def result(run_id: str, request: Request) -> dict:
        return request.app.state.store.record(run_id)

    @api.get("/api/runs/{run_id}/metadata")
    def metadata(run_id: str, request: Request) -> dict:
        return request.app.state.store.record(run_id, with_frames=False)

    @api.get("/api/runs/{run_id}/frames")
    def frame_chunk(run_id: str, request: Request, offset: Annotated[int, Query(ge=0)]=0,
                    limit: Annotated[int, Query(ge=1, le=256)]=48) -> dict:
        return request.app.state.store.frames(run_id, offset, limit)

    @api.get("/api/runs/{run_id}/export.csv")
    def download_csv(run_id: str, request: Request, cellId: str | None = None):
        return csv_export(request.app.state.store, run_id, cellId)

    @api.get("/{resource:path}", include_in_schema=False)
    def web(resource: str):
        if resource.split("/")[0] == "api":
            raise ApiError(404, "Unknown API route.")
        dist = (ROOT / "dist").resolve()
        path = (dist / resource).resolve()
        if not path.is_relative_to(dist):
            raise ApiError(404, "Asset does not exist.")
        if path.is_file():
            return FileResponse(path, headers={"Cache-Control": "no-cache" if path.suffix == ".html" else "public, max-age=3600"})
        if path.suffix:
            raise ApiError(404, "Asset does not exist.")
        if not (dist / "index.html").is_file():
            raise ApiError(503, "The API is running. Build the web application with npm run build.")
        return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})

    return api


app = create_app()
