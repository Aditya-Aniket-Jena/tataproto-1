# VoltTwin Studio

Local battery-module workbench with editable 3D geometry, a transient electrical/thermal network, protection controls, saved simulation jobs, comparisons and a separate PyBaMM reference-cell experiment.

## Run

Requires Node 20+ and Python 3.12–3.14. From this directory run the following commands.

```sh
npm ci
uv sync --frozen
npm run build
PYBAMM_DISABLE_TELEMETRY=true .venv/bin/python -m uvicorn services.api.main:app --host 127.0.0.1 --port 8766
```

Open http://127.0.0.1:8766. Local projects and runs persist in `.volttwin`. Use `VOLTTWIN_DATA_DIR` to select an independent workspace. Run one API process, which supervises bounded solver workers.

## Deploy

- **Hugging Face Space (primary, free):** the `Dockerfile` builds the web app and runs the API on port 7860 in one container. After `uvx --from huggingface_hub hf auth login` (Write token), run `uv run --no-project --with huggingface_hub python scripts/deploy_hf_space.py` to create or update `<user>/volttwin`; it uploads only the files the container needs. Runs are kept in `/tmp`, so they reset when the Space restarts; the presets reload on start.
- **Vercel (optional front door):** `vercel.json` builds `dist/` and rewrites `/api/*` to `https://gunjanshrivastava-volttwin.hf.space`, keeping the browser same-origin.
- **Render (alternative):** `render.yaml` runs the API as a Python service with a disk at `/data`.
- Python dependencies come from `requirements.txt` (`uv export --frozen --no-dev --no-hashes --no-emit-project -o requirements.txt`).
