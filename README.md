<div align="center">

# ⚡ VoltTwin Studio

**Test a battery module before you build it.**

A browser-based digital twin that simulates every cell of a battery module (its current, its temperature and its battery-management limits) so you can see how a design really behaves before you order a prototype.

[![Live demo](https://img.shields.io/badge/Live_demo-open_the_app-0f9d76?style=for-the-badge)](https://volttwin-api-production.up.railway.app)
[![Watch the demo](https://img.shields.io/badge/YouTube-watch_the_3--min_demo-ff0000?style=for-the-badge&logo=youtube&logoColor=white)](https://www.youtube.com/watch?v=P4XG3iBHKmQ)

Our entry for **TELIPORT Season 4 (Tata Elxsi)**, Case Study 2: *Reusable Digital Platform for Designing Battery Energy System*<br>
**Team OceanX, NIT Raipur**: Aditya Aniket Jena · Gunjan Shrivastava · Himanshu Tripathi

</div>

---

## 🎬 Demo video

▶️ **https://www.youtube.com/watch?v=P4XG3iBHKmQ** · 🌐 **Live app:** https://volttwin-api-production.up.railway.app

---

## The problem

Simple hand maths says our baseline 117-cell pack charges in **60 minutes**. The per-cell twin says **124.5 minutes**.

In a battery, every decision pulls on the others. Charge faster and the pack gets hotter. The centre cells hit the 45 °C limit, the battery-management system (BMS) cuts the current, and a one-hour charge becomes two. Spreadsheets and single-cell models miss this, because it only shows up when the electrical, thermal and BMS behaviour are solved **together, cell by cell**.

## What VoltTwin does

One digital twin couples every subsystem, from the cell to the module to the system:

| | |
|---|---|
| 🔋 **Datasheet cells** | Real cell values (capacity, resistance, OCV, limits), each with its source recorded |
| 🧊 **3D module layout** | Series × parallel, enclosure, cooling and temperature probes, all editable in 3D |
| ⚙️ **Coupled solver** | Electrical network + thermal network + BMS control, solved **per cell**: a full CC–CV charge of 117 cells in under half a second |
| ✅ **Checks** | Interface checks before you run, and guardrails (time, mass, temperature, voltage) after |
| ⚖️ **Compare designs** | Run 2–4 designs under the same conditions; failed designs stay visible |
| 🧾 **Traceable evidence** | Every result keeps its run ID, inputs, revisions and hashes; export CSV and a report |

No paid licences: it runs in a browser, with a Python solver behind it.

---

## 📸 Screenshots

### Home page
| Light | Dark |
|---|---|
| ![Home page](docs/screenshots/01-home.png) | ![Home page, dark mode](docs/screenshots/02-home-dark.png) |

The home page opens with a **hero** overview and interactive module readout, continues into the scroll-scrubbed **studio walkthrough** (`configure → charge → compare → trace → export`), **What you get** (per-cell heat map, requirement margins and energy flow), interactive scooter and solar rack twins, **Model scope** (what is modelled and what is not), and **the original lid module** showing all 117 baseline cells coloured by end-of-charge temperature.

![Walkthrough on the home page](docs/screenshots/03-walkthrough-dark.png)

### Module workbench
Three ready-made designs: a passive **13S9P** baseline, a forced-air **Option A** and a **15S13P LFP Option B**. The inspector on the right sets the cell, the layout, the cooling and the limits.

![Module workbench](docs/screenshots/04-workbench.png)

### Interface checks, before you run
Preflight checks catch mistakes before any simulation, for example a requirement of 55 °C when the cell's datasheet limit is 45 °C.

![Interface checks](docs/screenshots/05-interface-checks.png)

### Every cell gets its own temperature
Press **Run simulation** and the 3D view colours each of the 117 cells by its temperature.

![Simulation results in 3D](docs/screenshots/06-simulation-3d.png)

### Results overview
Six summary cards and ten recorded-data visualizations — thermal profile, power demand, charge state (SOC), cumulative energy, electrical-group cell temperature map, temperature distribution histogram, **Cell temperature by position** (top-view physical layout), **Current sharing** (parallel branch currents), controller timeline and energy totals — all sharing one playback cursor.

![Results overview](docs/screenshots/07-results-overview.png)

### Full-screen 3D and exploded view
Orbit the module in full screen, zoom into one cell, and explode the assembly to see the cells, busbars, enclosure and probes.

![Exploded view](docs/screenshots/08-exploded-view.png)

### Compare designs
Pick 2–4 saved designs and run them under the same conditions. Overlays use recorded time, the indicator table marks each design feasible or infeasible, and the decision charts compare designs with a **Six-axis trade-off radar**, **Requirement margins** bars and a charge **Energy flow** breakdown.

| | |
|---|---|
| ![Compare designs](docs/screenshots/09-compare.png) | ![Comparison indicators](docs/screenshots/09b-compare-charts.png) |

### Traceability log
Follow any requirement from its inputs, through the models, to the recorded engineering check.

![Traceability log](docs/screenshots/10-traceability.png)

### A real design job: a curved scooter pack
Start from the **Curved scooter pack** template, set a 1 m centreline with a 60° bend, and all 117 cells repack along the arc.

![Curved scooter pack](docs/screenshots/11-curved-pack.png)

With **no cooling** it fails the 90-minute charge limit (124 min). Switch to **forced air** and run again: about 80 min, under 12 kg, 43 °C peak, **every check passes**.

| Forced-air run | Guardrails: all pass |
|---|---|
| ![Curved pack results](docs/screenshots/12-curved-pack-results.png) | ![Guardrails pass](docs/screenshots/13-guardrails-pass.png) |

### Same twin, solar storage
The **Solar rack system** template uses the same solver and the same checks: eight 16S4P LFP modules in racks, with one representative module simulated.

![Solar rack system](docs/screenshots/14-solar-rack.png)

---

## 🚀 Try it

### Option 1: use the live app (no install)
Open **https://volttwin-api-production.up.railway.app** and click **Open the studio**.

1. Pick **Baseline** under *Design variants* on the left.
2. Look at the **Checks** tab on the right to see the preflight warnings.
3. Click **Run simulation** (top right). Each cell turns a colour by temperature.
4. Scroll down to **Simulation results** for the charts, then open **Guardrails** to see pass/fail.
5. Click the full-screen button on the 3D view; drag to orbit, scroll to zoom, and press the layers button to explode it.
6. Open **Compare** → **Use proposal designs** → **Run comparison**.
7. Open **Traceability** and click any node to follow a requirement.
8. Try **New project** → *Curved scooter pack* or *Solar rack system*.

> The live demo is a shared prototype: runs are stored on the server and reset when it restarts.

### Option 2: run it on your computer

**You need:** [Node.js 20+](https://nodejs.org), [Python 3.12–3.14](https://www.python.org) and [uv](https://docs.astral.sh/uv/getting-started/installation/) (`pip install uv` works too).

```sh
# 1. Get the code
git clone https://github.com/HARSHCRR/tataproto-1.git
cd tataproto-1

# 2. Install the web and Python dependencies
npm ci
uv sync --frozen

# 3. Build the web app
npm run build

# 4. Start the server (it serves the app and runs the solver)
PYBAMM_DISABLE_TELEMETRY=true .venv/bin/python -m uvicorn services.api.main:app --host 127.0.0.1 --port 8766
```

5. Open **http://127.0.0.1:8766** in your browser.

On **Windows** (PowerShell), use these for step 4 instead:

```powershell
$env:PYBAMM_DISABLE_TELEMETRY = "true"
.venv\Scripts\python -m uvicorn services.api.main:app --host 127.0.0.1 --port 8766
```

Your projects and runs are saved in a `.volttwin` folder. Set `VOLTTWIN_DATA_DIR` to use a different folder. Run a single API process; it manages its own solver workers.

**Front-end development with hot reload:** keep the server above running, then `npm run dev` in a second terminal.

### Option 3: Docker
```sh
docker build -t volttwin .
docker run -p 7860:7860 volttwin
```
Then open http://localhost:7860.

---

## 🧪 Tests

```sh
npm run typecheck                     # TypeScript
.venv/bin/python -m pytest -q         # solver, API and contract tests
npm run test:layouts                  # layout geometry checks
npm run test:diagnostics              # numerical checks behind the results charts
npm run test:credibility              # comparison and validation checks
npm run test:e2e                      # end-to-end walkthrough in a browser
VOLTTWIN_CUSTOM_COMPARISON=1 npm run test:e2e   # adds the custom comparison flow
```

The solver tests check SOC and energy integration, Joule heating, parallel current balance, thermal energy conservation, a closed-form single-node transient, coolant heat transport, cut-offs, hysteresis and probe-ID mapping. They also run all three complete CC–CV designs and the PyBaMM reference study.

### Regenerate the homepage sample

The homepage charts and playback use [`studio-sample.json`](apps/web/src/home/studio-sample.json), a snapshot of the network solver run on the saved `baseline`, `option-a` and `option-b` presets in `data/presets`. The current presets use a 35 °C ambient and a 1C charge.

- The baseline includes a top-view cell grid and sampled frames with elapsed time in minutes, state of charge, pack current, and cell temperatures. The temperature arrays follow the cell grid order.
- Each design includes its topology, cell and cooling configuration, peak temperature and cell, maximum temperature spread, charge time, reference mass, nominal voltage, usable energy, accepted energy, cell resistive loss, auxiliary energy and heat balance. The script uses the reference masses recorded in [the model documentation](docs/models.md).
- The shared limits come from the baseline preset and cover charge time, mass, peak temperature, minimum usable energy and the nominal-voltage range.

Regenerate after solver or preset changes. From the repository root, set up the Python environment with `uv sync --frozen` if needed, then run the generator.

```sh
.venv/bin/python scripts/home_sample.py apps/web/src/home/studio-sample.json
```

The script overwrites the sample JSON and prints each design's peak temperature and charge time. Review the generated diff before committing a sample refresh.

---

## 📊 Results from the three starting designs

Common scenario: 35 °C ambient, 10 % → full charge at 1C, then constant voltage to C/20.

| Design | Mass | Peak temp | Charge time | Verdict |
|---|---:|---:|---:|---|
| Baseline, 13S9P NMC, passive | 10.39 kg | 43.96 °C | 124.5 min | ❌ too slow (90 min target) |
| Option A, 13S9P NMC, forced air | 10.87 kg | 43.10 °C | 82.0 min | ✅ meets time and 15 kg budget |
| Option B, 15S13P LFP, passive | 21.26 kg | 40.98 °C | 55.0 min | ❌ over the 15 kg mass budget |

A robustness study (±5 % cell variation over 50 seeds, plus an end-of-life case at 80 % capacity and 1.5× resistance) is in [docs/robustness](docs/robustness/README.md).

**Final pick: 13S11P forced air.** Option A (13S9P) drops to 1,498 Wh at end of life, below the 1,800 Wh minimum. Adding two parallel rows (143 cells, 13.06 kg, 2,289 Wh) passes all five limits, new and aged. It is in the app as the **Final pick · 13S11P forced air** project. Its end-of-life table, a 300-run Monte Carlo with tornado and ambient sweep, a 56-design search and fault cases are in [docs/annexure](docs/annexure/README.md); rerun them with `.venv/bin/python scripts/annexure_study.py`.

---

## 🏗️ How it's built

```
apps/web/            React + TypeScript + three.js front end (Vite)
packages/            shared domain logic and API contracts
services/api/        FastAPI server: projects, jobs, storage, solver workers
services/simulation/ electrical network, thermal network, BMS control, PyBaMM reference
data/presets/        starting designs and cell datasheets
tests/               Python and Node tests, end-to-end browser checks
docs/                model, assumptions, interfaces, validation and robustness notes
```

**The model, in short:** one electrical branch and one thermal node per physical cell. Cells form parallel groups in series (Kirchhoff current balance, so cells that differ can circulate current). The thermal network couples cell to cell, cell to air, cell to the enclosure, and the cooling boundary (passive, forced air, cold plate or liquid). It uses backward-Euler time steps with a sparse direct solve. The BMS warns, derates and cuts off on per-cell temperature and voltage, and runs CC → CV with taper. A separate **PyBaMM** single-particle study (LG M50, Chen2020 parameters) is the electrochemical reference.

Read more: [models](docs/models.md) (including the [heat balance and energy flow](docs/models.md#heat-balance-and-energy-flow)) · [assumptions](docs/assumptions.md) · [interfaces](docs/interfaces.md) · [layouts](docs/layouts.md) · [validation](docs/validation.md) · [requirements matrix](docs/requirements-matrix.md)

> **Honest limits:** these are reduced-order engineering estimates. Airflow, OCV and contact values are not yet calibrated against measurements. **Next step:** calibrate the twin against a small instrumented module on the bench.

---

## ☁️ Deploy

- **Railway (live demo):** builds the `Dockerfile`; the API serves the built web app on one port.
- **Hugging Face Space (free):** the `Dockerfile` runs on port 7860. After `uvx --from huggingface_hub hf auth login` (Write token), run `uv run --no-project --with huggingface_hub python scripts/deploy_hf_space.py` to create or update `<user>/volttwin`. Runs live in `/tmp` and reset when the Space restarts; the presets reload on start.
- **Vercel (optional front door):** `vercel.json` builds `dist/` and rewrites `/api/*` to the Railway service, keeping the browser same-origin.
- **Render (alternative):** `render.yaml` runs the API as a Python service with a disk at `/data`.
- Python dependencies for these come from `requirements.txt` (`uv export --frozen --no-dev --no-hashes --no-emit-project -o requirements.txt`).

---

<div align="center">

**Team OceanX · NIT Raipur** · TELIPORT Season 4 (Tata Elxsi)

[Live demo](https://volttwin-api-production.up.railway.app) · [Demo video](https://www.youtube.com/watch?v=P4XG3iBHKmQ)

</div>
