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

```sh
npm run typecheck
.venv/bin/python -m pytest -q
```

The initial projects are the passive 13S9P baseline, forced-air 13S9P Option A and passive 15S13P LFP Option B. Configure a design, simulate, inspect guardrails, compare all three under common conditions and export the traceability report. The separate PyBaMM study uses LG M50 Chen2020 parameters. Imported cell specifications, resistance, OCV, cooling and pricing retain their individual provenance.

New project includes **Curved scooter pack**, **Solar module stack** and **Solar rack system** templates. Curved packs expose centreline length, width and bend in Geometry and enclosure, with automatic placement and fit checks. Solar projects expose rack/stack counts, levels, module spacing and series/parallel strings in Solar system layout. Switch between **Module cells** and **Rack overview** above the viewport. Rack totals and arrangement are saved and included in reports; simulations resolve one representative module. See `docs/layouts.md` for the model boundary and verification commands.

These are reduced-order engineering estimates. Physical validation and calibration remain pending. See `docs` for interfaces, model assumptions and verification evidence.

Results opens on **Overview**, with six summary cards and eight recorded-data visualizations: thermal profile, terminal power, SOC, cumulative energy, electrical-group cell temperature map, temperature histogram, controller timeline and energy totals. Charts share the playback cursor; map and histogram selection links to the matching module. **Signals** retains the detailed traces, temperature scales and probe controls, with additional Power and Spread options. Use `npm run test:diagnostics` for the numerical visualization checks.

**Compare** accepts 2–4 saved designs. Choose the active project as the common experiment/requirements reference, select the candidates, and run the comparison. Temperature, SOC and terminal-power overlays use recorded elapsed time; delta cards use the first selected candidate. The original source revisions remain unchanged. **Use proposal designs** selects the initial three candidates. Generated comparison studies retain their source IDs, revisions and hashes, including after reload.

**Results → Validation** and **Traceability** expose recomputed run audits, parameter evidence categories, physical-calibration boundaries, and an on-demand four-check synthetic numerical benchmark suite. Download the validation JSON or export a report containing the run audits, parameter categories and source lineage. Use `npm run test:credibility` and `VOLTTWIN_CUSTOM_COMPARISON=1 npm run test:e2e` for the new comparison/validation acceptance checks.

## Regenerate the homepage sample

The homepage charts and playback use [`studio-sample.json`](apps/web/src/home/studio-sample.json), a snapshot of the network solver run on the saved `baseline`, `option-a` and `option-b` presets in `data/presets`. The current presets use a 35 °C ambient and a 1C charge.

- The baseline includes a top-view cell grid and sampled frames with elapsed time in minutes, state of charge, pack current, and cell temperatures. The temperature arrays follow the cell grid order.
- Each design includes its topology, cell and cooling configuration, peak temperature and cell, maximum temperature spread, charge time, reference mass, nominal voltage, usable energy, accepted energy, cell resistive loss, auxiliary energy and heat balance. The script uses the reference masses recorded in [the model documentation](docs/models.md).
- The shared limits come from the baseline preset and cover charge time, mass, peak temperature, minimum usable energy and the nominal-voltage range.

Regenerate after solver or preset changes. From the repository root, set up the Python environment with `uv sync --frozen` if needed, then run the generator.

```sh
.venv/bin/python scripts/home_sample.py apps/web/src/home/studio-sample.json
```

The script overwrites the sample JSON and prints each design's peak temperature and charge time. Review the generated diff before committing a sample refresh.

## Deploy

- **Hugging Face Space (primary, free):** the `Dockerfile` builds the web app and runs the API on port 7860 in one container. After `uvx --from huggingface_hub hf auth login` (Write token), run `uv run --no-project --with huggingface_hub python scripts/deploy_hf_space.py` to create or update `<user>/volttwin`; it uploads only the files the container needs. Runs are kept in `/tmp`, so they reset when the Space restarts; the presets reload on start.
- **Vercel (optional front door):** `vercel.json` builds `dist/` and rewrites `/api/*` to `https://volttwin-api-production.up.railway.app` (Railway, built from the `Dockerfile`), keeping the browser same-origin.
- **Render (alternative):** `render.yaml` runs the API as a Python service with a disk at `/data`.
- Python dependencies come from `requirements.txt` (`uv export --frozen --no-dev --no-hashes --no-emit-project -o requirements.txt`).
