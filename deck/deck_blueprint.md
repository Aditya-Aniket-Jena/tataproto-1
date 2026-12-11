# VoltTwin pitch deck: alignment audit and slide-by-slide blueprint (Phase 2)

All numbers below come from the repo, its docs (`docs/models.md`, `docs/acceptance.md`, `docs/assumptions.md`), `apps/web/src/home/studio-sample.json` or `packages.domain.preflight`. Every number was checked during this session.

Markers:
- `[METRIC_TO_VERIFY]`: a number we can't source yet.
- `[TEAM_ASSESSMENT]`: a qualitative score, not a measurement.
- `[TO_CONFIRM]`: a decision the team needs to make.
- `[LINK_TO_ADD]`: a link the team needs to supply.

## A. Brief → slide map

**Judging criteria** (brief p. 3):

| Criterion (weight) | Primary slides | Supporting |
|---|---|---|
| Problem understanding (15%) | 2 | 12 |
| Desirability (15%) | 3, 11 | 9 |
| Technical feasibility (20%) | 6, 10 | 13 |
| Engineering quality (15%) | 7 | 12, 13 |
| Prototype & evidence (15%) | 4, 5, 8 | 13 |
| Innovation (10%) | 8 (improvement over the baseline), 9 | 3 |
| Business viability (10%) | 11 | 8 (cost units), 10 |

**Key points the solution should address** (brief p. 3):
1. Manageable scope → slide 2 (scope card), slide 10 (512-cell ceiling)
2. Application, requirements and conditions → slide 2 (requirements table)
3. Cells, connections, temperature control, sensing, protection and controls → slides 6, 7
4. Datasheets, calculations and simulations → slides 7, 12
5. At least 2 options against a baseline → slide 8
6. Usable energy, temperature, charging time, mass, size and cost → slide 8 (all six, per design)
7. Assumptions, sources, safety, results and limitations → slides 10 (safety), 12, 14
8. Prototype and recommended next step → slides 4, 5, 11

**Solution goals** (p. 2):
- G1 Configure, visualise, analyse and compare, from cell to system → slides 3, 4, 5, 10
- G2 Integrate the 7 engineering domains → slides 6, 7
- G3 Consistent parameter and result exchange → slide 6
- G4 Find conflicts, limit violations and trade-offs → slides 5, 8
- G5 Traceability plus a balanced recommendation with risks → slides 5, 11, 14

**Underlying challenges** (p. 2):
- C1 Data split across disciplines → slide 6
- C2 Balancing energy, temperature, charge time, safety, size and cost → slide 8
- C3 Variation, ageing and operating conditions → slide 10
- C4 Limited test data, software and computing → slide 10
- C5 Manageable scope → slide 2

## B. Audit: Round-1 proposal vs the built prototype

| Area | Proposal (poster p. 2) | Built and working (verified) | Deck treatment |
|---|---|---|---|
| Frontend | Next.js · Tailwind · React Three Fiber | React 18 + TypeScript + Vite, plain CSS, direct Three.js. The reasons are recorded in `docs/architecture-decisions.md` | Show the real stack with a one-line reason |
| Data | MongoDB | SQLite plus compressed arrays: immutable runs, design hash and scenario hash | Show it as an upgrade for reproducibility |
| Visuals | Recharts · React Flow | Custom SVG charts: 10-panel results view, radar, requirement margins, energy flow, per-cell heat maps | Show it |
| Physics | Steady-state lumped model, Q = N·I²·R and Tpeak = Tamb + Q·Rth | Transient per-cell network: OCV(SOC) and R per cell, parallel current balance, a thermal node per cell plus the enclosure, 5 cooling modes, BMS CC–CV with warn, derate and cutoff. The poster formula is kept as a hand check (70.23 W; 59.58 / 43.43 °C) | Headline it as the biggest engineering step |
| Baseline | 59.6 °C, FAIL on temperature, 120 min | **43.96 °C, 124.53 min, FAIL on charge time.** The BMS derates near the 45 °C charge limit | Lead with it as "what the twin corrected" |
| Option A | 43.4 °C, 60 min, 11.4 kg, cost 1.15× | 43.09 °C, 82.00 min, 10.87 kg, 141.2 CU (1.04×). **PASS on all 5** | Replace the old numbers |
| Option B | 49.9 °C, 60 min, 21.4 kg FAIL, cost 0.90× | 40.98 °C, 55.03 min, 21.26 kg, **FAIL on mass**, 139.2 CU (1.02×) | Replace; note that the cost ratio flipped |
| Hotspot | Centre 58.3 / edge 50.6 °C (~8 °C) | Spread 4.70 °C (Baseline), 6.15 °C (A), 1.52 °C (B) | Replace |
| Heat vs C-rate | 17.6 / 70.2 / 158 / 280.9 W | The arithmetic is correct (117 × I² × 25 mΩ) | Keep it on the Problem slide |
| "< 1 s recalc per slider move" | Claim | Solver alone: 0.355 / 0.216 / 0.180 s per full charge (direct calls). Browser round trip not measured | Reword as solver time. Round trip `[METRIC_TO_VERIFY]` |
| "6 domains in one model" | Includes ageing | 7 brief domains are implemented (PS-04). Ageing is only a temperature-exposure index (2^((T−25)/10)), not SOH or cycle life | Reword |
| "3 designs compared live" | — | 2–4 saved designs per comparison | Upgrade the claim |
| "0 licences or installs" | — | 0 paid licences ✓. A local install is still needed (`npm ci`, `uv sync`) | Drop "installs" |
| ARC onset 195 / 170 °C | Shown as protection performance | Not used. The docs forbid runaway onset as an operating limit | Drop it from the content slides |
| "Cost of a late fix 1× → 500×", "70% of cost locked at concept" | Claim | No source in the repo | Drop unless sourced `[METRIC_TO_VERIFY]` |
| **New since the proposal** | — | Curved-scooter, solar-stack and solar-rack templates; fan-failure scenario (A: 120.23 min); ±4% cell variation; six-point sweep (25/35/45 °C × 0.5/1C); validation panel with 4 benchmarks; CSV, HTML and JSON exports; 3D edit with undo and revisions; imported CSV drive cycles; PyBaMM LG M50 reference | Feature on slides 4, 5, 8 and 10 |

## C. High-impact screenshots (auto-capture with Playwright)

**Capture plan.** We use the repo's own `playwright-core` and Chromium. The app runs on a fresh `VOLTTWIN_DATA_DIR` on a spare port, so the canonical presets show. Your local `.volttwin` store, which has edited variants such as a 10S10P "Option A", is never touched. Each capture is 1440 × 900 at 2× (2880 × 1800 PNG), light theme, saved to `deck/assets/screens/`.

| # | Screen and state | Used on |
|---|---|---|
| S1 | **Workbench**: Baseline 13S9P, Assembly tab, Inspector open, preflight strip (47.2 V · 44.1 Ah · 1.87 kWh · 10.39 kg) | 4 |
| S2 | **Results → Overview** after the Baseline run: "Cell temperature by position" (C059 outlined) plus the controller timeline, cursor at 124:32 | 4 |
| S3 | **Compare** after "Use proposal designs": Option A recommendation, six-axis trade-off, requirement margins | 5 |
| S4 | **Traceability**: run ID, design and scenario hashes, parameter source categories (or the exported HTML report) | 5 |
| S5 | **Home hero**: the exploded-module illustration, cropped to its card | 1, 3, 16 |
| S6 (optional) | Results → Validation with the benchmark results; solar-rack overview; Option A fan-failure timeline | 10, 13 |

## D. Slide-by-slide blueprint

**Frame on every content slide:**
- Teliport S4 logo at top-left and Tata Elxsi logo at top-right.
- An eyebrow line, then an action title (24 pt Poppins SemiBold, left-aligned, at most 2 lines).
- The section tracker at the bottom.

The tracker tabs are **PROBLEM · SOLUTION · ENGINEERING · RESULTS · EDGE & FEASIBILITY · IMPACT & ROADMAP**. The active tab is a teal pill. Annexure slides show "ANNEXURE A–D" in the tracker position.

---

### Slide 1: Title
- **Criterion:** context for everything that follows.
- **Key message:** what we built and who built it, in one line.
- **Copy:**
  - Eyebrow: TELIPORT SEASON 4 · CASE STUDY 2
  - Title: **VoltTwin Studio**
  - Subtitle: Test a battery module before you build it
  - Line: A reusable digital platform for designing battery energy systems
  - Team: **Team OCEANX**: Aditya Aniket Jena · Gunjan Shrivastava · Himanshu Tripathi
- **Visual:** the official Season 4 background and logos (from your proposal), with S5 (exploded module) on a white rounded card to the right.
- **Layout:** the Teliport template title slide (Winner 1 and 2, p. 1), plus our product image as the human touch.

### Slide 2: Problem
- **Tab:** PROBLEM.
- **Criterion:** Problem understanding (15%); covers C1, C2, C5 and key points 1–2.
- **Key message:** battery decisions are coupled, and paper maths misses the coupling. We scope one 48 V, ~2 kWh module with explicit limits.
- **Copy:**
  - Eyebrow: PROBLEM · CASE STUDY 2, PP. 2–3
  - Title: **One design change ripples through five subsystems; paper maths sees one**
  - Card "What the brief asks", three pull-quotes:
    - "Improving one parameter … may negatively affect temperature, safety, weight, battery life, or cost." (p. 2)
    - "Cell variation, ageing and operating conditions propagate unpredictably from cell to pack and system levels." (p. 2)
    - "A full battery pack is too large for a short hackathon, so the scope must remain manageable." (p. 2)
  - Card "The ripple". Centre: *Change cells, topology or cooling*. It branches to:
    - Electrical: S×P sets voltage and the current per cell
    - Thermal: I²R heat; centre cells run hotter
    - Mechanical: busbars, holders and the enclosure add mass
    - Sensing: a probe can miss the hotspot
    - Protection: the BMS warns, derates or cuts off

    The branches end in: *charge time, mass and cost move together*.
  - Card "Heat grows with current squared" (chart). Caption: *117 cells × I² × 25 mΩ. Twice the current gives four times the heat, and the BMS reacts to temperature, not to the spreadsheet.*
  - Card "Our scope":
    - Application: 48 V-class, ~2 kWh module for an electric two-wheeler; stationary solar as a second profile
    - Conditions: 35 °C ambient, 10% → 100% SOC, 1C CC then CV to C/20
    - Limits: charge ≤ 90 min · mass ≤ 15 kg · peak cell ≤ 55 °C · usable ≥ 1,800 Wh · nominal 45–51 V
  - Source line: *Brief: Tata Elxsi Teliport S4, Case Study 2. Heat = N·I²·R with N = 117 cells, I = 4.9 A per cell at 1C, R = 25 mΩ effective DC.*
- **Visual:**
  - Native column chart: 17.6 / 70.2 / 158.0 / 280.9 W at 0.5C / 1C / 1.5C / 2C, with the 2C bar in fail red.
  - Native hub-and-spoke ripple diagram.
  - Native scope table.
- **Layout:** three columns: quotes | ripple + chart | scope. Uses Winner 1 p. 2's Problem / Objectives / Overview columns and Winner 1's red italic hook line for the quotes.

### Slide 3: Solution
- **Tab:** SOLUTION.
- **Criterion:** Desirability (15%); Innovation; covers G1.
- **Key message:** one browser workflow takes an engineer from cell choice to a recommended module before ordering hardware.
- **Copy:**
  - Eyebrow: SOLUTION
  - Title: **VoltTwin Studio: build the module on screen, charge it, read every cell**
  - Audience line: *For battery pack engineers and students choosing cells, layout and cooling before they order a prototype.*
  - Flow, in 6 numbered steps:
    1. **Configure**: datasheet cells, S×P, 3D layout, cooling
    2. **Simulate**: transient charge, per-cell current and temperature
    3. **Check guardrails**: fit, polarity, probes, BMS limits
    4. **Compare**: 2–4 designs, one scenario, the same limits
    5. **Recommend**: only designs that pass every limit are ranked
    6. **Trace**: run ID, hashes and sources in every export
  - "What you get" cards:
    - **Answers per cell**: current and temperature for each of 117–195 cells, tied to its 3D position
    - **Answers per requirement**: pass/fail and margin for charge time, mass, peak temperature, usable energy and voltage
    - **Answers per watt-hour**: where the heat went (stored in cells, the enclosure, or carried off by air)
  - KPI tiles:
    - **7 domains**: electrical, thermal, mechanical, sensing, protection, control, energy
    - **0.18–0.36 s**: one full charge solve
    - **2–4 designs**: per comparison
    - **0 paid licences**
- **Visual:** S5 in a native browser frame on the left (45% width); a chevron flow at top-right; cards and KPI tiles at the bottom.
- **Layout:** hero image plus a process rail. Uses Winner 2 p. 5's icon pipeline with arrows and Winner 1 p. 10's "System summary" tiles.

### Slide 4: Live prototype 1 of 2 (configure and simulate)
- **Tab:** SOLUTION.
- **Criterion:** Prototype & evidence (15%); key point 8.
- **Key message:** it works end to end. The baseline is built in 3D, charged, and every cell is recorded.
- **Copy:**
  - Eyebrow: LIVE PROTOTYPE · 1 OF 2
  - Title: **Build the 13S9P baseline in 3D, charge it at 1C, watch each cell heat up**
  - S1 callouts:
    1. Three candidate designs in one workspace
    2. Datasheet cell: Samsung INR21700-50E, 13S × 9P
    3. Live preflight: 47.2 V · 44.1 Ah · 1.87 kWh · 10.39 kg
    4. Edit cells in 3D (move, explode, undo); the geometry feeds the thermal model
    5. Run simulation → a saved job with its own run ID
  - S2 callouts:
    6. Hottest cell C059 outlined, 43.48 °C at end of charge; centre cells run hottest
    7. Controller timeline: normal → warning → derating, because the BMS throttles current near the 45 °C charge limit
  - Caption: *Captured from the running prototype, canonical presets, 35 °C ambient, 1C CC–CV.*
- **Visual:** two native browser frames, S1 large (62%) and S2 (34%), with numbered teal badges, leader lines and editable callout text.
- **Layout:** one big screenshot plus a detail. Uses Winner 2 p. 9's annotated screenshots and Winner 1 App. B's labelled tool views.

### Slide 5: Live prototype 2 of 2 (compare and trace)
- **Tab:** SOLUTION.
- **Criterion:** Prototype & evidence (15%); covers G4, G5 and key point 5.
- **Key message:** one scenario, three designs; failed limits are flagged, the only passing design is recommended, and every number traces to a source.
- **Copy:**
  - Eyebrow: LIVE PROTOTYPE · 2 OF 2
  - Title: **Compare three designs under one scenario, then trace every number to its source**
  - S3 callouts:
    1. Recommendation: Option A, the only design that passes every requirement
    2. Six-axis trade-off: the best design scores 100 on each axis
    3. Requirement margins: Baseline −38% on charge time; Option B −42% on mass
  - S4 callouts:
    4. Every run carries its run ID, design hash and scenario hash
    5. Each parameter keeps its source: datasheet, assumption or user edit
    6. Exports: CSV, standalone HTML report, validation JSON
- **Visual:** two equal native browser frames side by side, with callouts and a small row of export chips.
- **Layout:** two-up comparison, a deliberate change from slide 4's big-plus-small layout.

### Slide 6: Architecture
- **Tab:** ENGINEERING.
- **Criterion:** Technical feasibility (20%), Engineering quality; covers G2, G3 and C1.
- **Key message:** a single versioned design file feeds every model, check and output, so changes propagate and runs reproduce.
- **Copy:**
  - Eyebrow: ARCHITECTURE
  - Title: **One versioned design file drives every model, check and report**
  - **Browser** lane:
    - 3D workbench (React + TypeScript, Three.js)
    - Results and comparison (SVG charts)
    - Reports (CSV · HTML · JSON)
  - **Contract** band: *Design contract: versioned JSON, stable cell IDs, a source for every field*
  - **API (FastAPI)** lane:
    - Preflight checks: fit, polarity, groups, probes, mass and cost BOM
    - Job supervisor: 2 solver worker processes
  - **Solver (NumPy / SciPy)** lane, three blocks linked both ways:
    - Electrical network: OCV(SOC) and R per cell, parallel current balance
    - Thermal network: a node per cell plus the enclosure; passive, forced air, plate, liquid or fixed
    - BMS controller: CC–CV, warn → derate → cutoff
    - Side block: *PyBaMM reference: LG M50 (Chen2020) single cell*
  - **Store** lane: *SQLite + compressed arrays: immutable runs, design hash, scenario hash*
  - Side note "Changed since the proposal":
    - Next.js → Vite + React: one same-origin server, reproducible build
    - MongoDB → SQLite: no database service to run
    - Steady-state Q·Rth → transient per-cell network, with the old formula kept as a hand check (70.23 W, 43.43 °C)
- **Visual:** a native swimlane diagram (rounded rectangles, elbow connectors, two-way arrows in the solver lane) and tech-stack chips.
- **Layout:** full-width diagram. Uses Winner 1 p. 3's multi-level fusion architecture and software-stack table, and Winner 2 p. 4's block diagram.

### Slide 7: Engineering quality (physics and verification)
- **Tab:** ENGINEERING.
- **Criterion:** Engineering quality (15%); key points 3–4.
- **Key message:** standard, hand-checkable physics, and every run audits its own energy and heat.
- **Copy:**
  - Eyebrow: ENGINEERING QUALITY
  - Title: **Standard physics you can check by hand, and every run audits itself**
  - Card "Electrical: each parallel group":
    - G = Σ 1/Rᵢ · E* = Σ(Eᵢ/Rᵢ)/G · V = E* − I/G · Iᵢ = (Eᵢ − V)/Rᵢ
    - Note: *Kirchhoff balance per group; mismatched cells drive circulating current. R is constant: 25 mΩ (50E), 18 mΩ (LFP).*
  - Card "Thermal: one node per cell":
    - Cᵢ dTᵢ/dt = Iᵢ²Rᵢ + Σⱼ Gᵢⱼ(Tⱼ − Tᵢ) + Gₐ(Tₐ − Tᵢ) + G_b(T_b − Tᵢ)
    - Note: *Neighbour conduction, shielded convection, enclosure node. Backward Euler with a sparse solve, ≤ 2 s internal step.*
  - Card "Protection: BMS in the loop":
    - Warn within 5 °C of a limit → derate linearly within 3 °C (to a 10% floor) → cut off at the limit
    - Note: *1C CC, then CV to C/20; per-branch current limit enforced.*
  - Checklist "Every run is checked":
    - Energy: the solver and an independent quadrature agree within 0.47 Wh, out of 1,944–1,984 Wh
    - Heat closes: Baseline 34.6 Wh = 16.1 in cells + 0.2 in the enclosure + 18.3 to air
    - Current is conserved in every parallel group
    - Benchmarks: one-node analytical, energy conservation, flat-OCV energy, 2 s vs 0.25 s step
    - 69 Python tests · 12 JS test groups · 11-step browser walkthrough, 0 page errors
- **Visual:** a native stacked bar, "Where each design's heat went (Wh)":

  | Design | Cells | Enclosure | To air |
  |---|---|---|---|
  | Baseline | 16.1 | 0.2 | 18.3 |
  | Option A | 8.7 | 0.03 | 38.1 |
  | Option B | 27.2 | 0.3 | 6.7 |

  Caption: *Forced air carries off 81% of Option A's heat; Option B's heavier LFP pack soaks up 79%.*
- **Layout:** three equation cards over a checklist plus chart. Uses Winner 1 p. 5's level columns with equations, Winner 2 p. 4's equation strip and Winner 1 p. 6's test-suite table.

### Slide 8: Results
- **Tab:** RESULTS.
- **Criterion:** Prototype & evidence (15%), Innovation (10%, improvement over the starting design); key points 5–6; C2.
- **Key message:** only Option A passes all five limits, cutting charge time by 34% for +0.48 kg and +3.7% cost units. The twin also overturned two of our paper predictions.
- **Copy:**
  - Eyebrow: RESULTS · 35 °C AMBIENT · 1C CC–CV · SAME LIMITS FOR ALL
  - Title: **Only Option A passes all five limits, and it charges 34% faster than the baseline**
  - Native table:

    | Design | Cells | Cooling | Usable | Peak | Spread | Charge | Mass | Volume | Cost | Verdict |
    |---|---|---|---|---|---|---|---|---|---|---|
    | Baseline · 13S9P 50E | 117 | Passive | 1,873 Wh | 43.96 °C | 4.70 °C | **124.5 min** | 10.39 kg | 5.65 L | 136.2 CU | FAIL · charge time |
    | Option A · 13S9P 50E | 117 | Forced air | 1,873 Wh | 43.09 °C | 6.15 °C | 82.0 min | 10.87 kg | 5.65 L | 141.2 CU | PASS · all 5 |
    | Option B · 15S13P LFP | 195 | Passive | 1,853 Wh | 40.98 °C | 1.52 °C | 55.0 min | **21.26 kg** | 12.91 L | 139.2 CU | FAIL · mass |
    | Limit | | | ≥ 1,800 | ≤ 55 | | ≤ 90 | ≤ 15 | | | Nominal V 47.2 / 47.2 / 48.0 (45–51) |

  - Callout "What the twin corrected":
    1. Our proposal's steady-state maths had the Baseline overheating at 59.6 °C. In the twin, the BMS derates current near the 45 °C charge limit, so the cells peak at 43.96 °C and the charge stretches to 124.5 min. The baseline fails on charge time, not temperature.
    2. The proposal priced Option B at 0.90× the baseline. The itemised BOM gives 1.02× (195 cells, and a 12.91 L enclosure instead of 5.65 L).
  - Stress line: *If Option A's fan fails 15 min into the charge, it takes 120.2 min to finish, so fan reliability is now a requirement.*
- **Visual:**
  - Native clustered bar, "Margin to each limit (%)":

    | Limit | Baseline | Option A | Option B |
    |---|---|---|---|
    | Charge | −38 | +9 | +39 |
    | Mass | +31 | +28 | −42 |
    | Peak | +20 | +22 | +25 |
    | Usable | +4 | +4 | +3 |
    | Voltage | +36 | +36 | +50 |

  - Native 117-circle heat map: Baseline at end of charge, 38.8–43.5 °C, C059 outlined.
- **Layout:** a table-led results slide. Uses Winner 1 pp. 9–10 (PASS/FAIL tables, bars, "Key findings") and Winner 1's honest FAIL rows.

### Slide 9: Competitive edge
- **Tab:** EDGE & FEASIBILITY.
- **Criterion:** Innovation (10%), Desirability.
- **Key message:** VoltTwin sits between a spreadsheet and commercial multiphysics tools: as fast and free as the first, coupled like the second, and auditable by design. It is not more accurate than calibrated tools.
- **Copy:**
  - Eyebrow: COMPETITIVE EDGE
  - Title: **Spreadsheet speed, pack-level coupling, and an audit trail on every run**
  - Native radar `[TEAM_ASSESSMENT]`, scored 1–5. Axes: time to first answer, electro-thermal-BMS coupling, per-cell resolution, traceability, cost of access, ease of learning.

    | Tool | Scores (axis order above) |
    |---|---|
    | Spreadsheet + datasheet | 5, 1, 1, 1, 5, 5 |
    | Commercial multiphysics (e.g. Simscape Battery) | 2, 5, 5, 3, 1, 2 |
    | PyBaMM (open-source cell models) | 3, 3, 2, 2, 5, 2 |
    | VoltTwin Studio | 5, 4, 4, 5, 5, 4 |

  - Matrix (✓ ◐ ✗), with columns Spreadsheet / Commercial / PyBaMM / VoltTwin:

    | Capability | Spreadsheet | Commercial | PyBaMM | VoltTwin |
    |---|---|---|---|---|
    | Per-cell current and temperature across a module | ✗ | ✓ | ◐ (via liionpack) | ✓ |
    | BMS derating and CC–CV inside the simulation | ✗ | ✓ | ◐ (CC–CV steps, no BMS logic) | ✓ |
    | 3D layout edits rebuild the thermal network | ✗ | ◐ | ✗ | ✓ |
    | Requirement check with failures kept | ◐ | ◐ | ✗ | ✓ |
    | Run ID, hashes and source ledger in exports | ✗ | ◐ | ✗ | ✓ |
    | Runs locally, no paid licence | ✓ | ✗ | ✓ | ✓ |
    | Electrochemical cell fidelity | ✗ | ✓ | ✓ | ◐ (reference cell) |
    | Calibrated against hardware | ✗ | ✓ | ◐ | ✗ (next step) |

  - Footnote: *Scores are our assessment from public documentation, not measurements. We are behind on electrochemical fidelity and hardware calibration.*
- **Layout:** radar plus attribute table. Uses Winner 2 p. 5 (RF-DETR vs YOLO radar with a traffic-light table) and Winner 1 p. 2's existing-methods table.

### Slide 10: Feasibility and scalability
- **Tab:** EDGE & FEASIBILITY.
- **Criterion:** Technical feasibility (20%); C3, C4; key points 1 and 7 (safety).
- **Key message:** it runs locally on open-source tools and datasheet inputs, it scales from cell to rack in one file, and its risks are listed with a mitigation status.
- **Copy:**
  - Eyebrow: FEASIBILITY & SCALABILITY
  - Title: **Runs locally on one machine today, and the same file scales from cell to solar rack**
  - KPI tiles:
    - **0.18–0.36 s**: one full CC–CV charge solve (direct solver call, Apple-silicon Mac)
    - **512 cells**: study ceiling; our modules use 117 and 195
    - **0 paid licences**: FastAPI, NumPy/SciPy, PyBaMM, React, Three.js
    - **2 datasheets**: Samsung INR21700-50E and PLB IFR26650-33A, every field sourced
  - Scale ladder:
    - **Cell**: datasheet ledger plus PyBaMM reference
    - **Module**: per-cell twin, 117–195 cells
    - **System**: curved scooter pack, solar module stack and solar rack templates (rack totals; one representative module is simulated)
  - Risk table (constraint → mitigation → status):

    | Constraint | Mitigation | Status |
    |---|---|---|
    | Thermal coefficients uncalibrated (h = 7 / 35 W/m²K) | Editable inputs, six-point ambient × C-rate sweep, bench calibration next | PARTIAL |
    | Resistance fixed over temperature and SOC | Measured R map on the bench | FUTURE |
    | Airflow direction assumed | Editable flow axis, scheduled fan-failure scenario | IMPLEMENTED |
    | Cell-to-cell variation | Seeded ±4% resistance and capacity spread | IMPLEMENTED |
    | Estimates mistaken for validated results | Validation panel, source categories, "uncalibrated" labels | IMPLEMENTED |
    | No ageing model | Temperature-exposure index today; SOH from cycling data later | FUTURE |

  - Safety strip: *Software only so far. First physical test: a supervised, instrumented low-energy module inside the cell maker's envelope, with a rated charger; a qualified battery engineer reviews the protection design.*
- **Layout:** KPI tiles, a ladder and a status table. Uses Winner 1 p. 8 (constraint → mitigation → status pills, coverage radar) and Winner 1 p. 10's summary tiles.

### Slide 11: Impact and roadmap
- **Tab:** IMPACT & ROADMAP.
- **Criterion:** Business viability (10%), Desirability; key point 8; G5.
- **Key message:** take Option A to hardware, calibrate the twin on the way, and grow it into a team tool.
- **Copy:**
  - Eyebrow: IMPACT & ROADMAP
  - Title: **Recommendation: take Option A to hardware, and calibrate the twin on the way**
  - Recommendation card: **Option A · 13S9P Samsung 50E · forced air**. *It passes all 5 limits at 35 °C: 82.0 min, 43.09 °C, 10.87 kg, 1,873 Wh, 47.2 V. Two risks to manage: fan reliability (a failure stretches the charge to 120.2 min) and a 6.15 °C cell spread along the airflow.*
  - Value cards:
    - **Fewer surprises on the bench**: 2 of 3 candidate modules fail a requirement in simulation, before any hardware is ordered
    - **A cheap fix, quantified**: −34% charge time for +0.48 kg (+4.6%) and +3.7% cost units
    - **One tool, several products**: two-wheeler and solar profiles share one design file, and three more templates ship today
  - Business line `[TO_CONFIRM]`: *A free, open core for students and labs, then a paid hosted workspace for teams (shared cell library, requirement import, signed reports).*
  - Roadmap; durations are `[TO_CONFIRM]`:
    - Phase 1 · **Done**: per-cell twin, 3-design comparison, traceability, PyBaMM reference
    - Phase 2 · **Calibrate**: instrumented low-energy module; measure OCV, DC resistance, heat capacity and centre/edge temperatures; fit h and contact conductance
    - Phase 3 · **Deepen**: temperature- and SOC-dependent R, entropic heat, busbar losses, ageing from cycling data
    - Phase 4 · **Platform**: hosted multi-user workspace, cell library, requirement import, CAD export
    - Phase 5 · **Pilot**: one two-wheeler or solar-storage team; prototype iterations saved `[METRIC_TO_VERIFY]`
- **Visual:**
  - Native recommendation card.
  - 3 value cards.
  - A native 5-phase timeline, with Phase 1 filled teal and the others outlined.
  - A small native bar: charge time 124.5 → 82.0 min.
- **Layout:** recommendation plus roadmap. Uses Winner 1 p. 11 (phased roadmap with Implemented tags, cost and ROI blocks) and Winner 2 p. 11's timeline.

### Slide 12: Annexure A (inputs, sources, assumptions, limits)
- **Criterion:** Engineering quality, Problem understanding; key point 7.
- **Copy:**
  - Title: **Annexure A · Inputs, sources, assumptions and the limits of the model**
  - Table "Inputs and their sources":

    | Input | Value | Source |
    |---|---|---|
    | Samsung INR21700-50E | 4.9 Ah, 3.63 V, 69.5 g, 2.5–4.2 V, 4.9 A max charge | Samsung SDI spec V1.0, 21 Oct 2021 |
    | PLB IFR26650-33A | 3.30 Ah typical, 3.2 V, 88 g, 2.0–3.65 V | Supplier datasheet |
    | Effective DC resistance | 25 mΩ (50E), 18 mΩ (LFP) | Assumption |
    | Convection h | 7 W/m²K passive, 35 W/m²K forced | Assumption, uncalibrated |
    | Charge window | 0–45 °C, both cells | Datasheets |
    | Cost units | 1 CU = one 50E cell; LFP cell 0.55 CU; enclosure 5 CU/kg; BMS 3.5 CU + 0.12 CU/probe; fan 5 CU | Budget assumptions, 5 Dec 2026 |

  - **Modelled:**
    - per-cell current and voltage
    - per-cell temperature with passive, forced-air, cold-plate, liquid or fixed-temperature cooling
    - BMS CC–CV with warn, derate and cutoff
    - mass, size and cost BOM
    - requirement checks
    - cell-to-cell variation
    - PyBaMM reference cell
  - **Not modelled:**
    - ageing (exposure index only)
    - entropic heat
    - busbar and interconnect resistance
    - temperature-dependent resistance
    - CFD airflow
    - bench calibration
  - **Safety:**
    - No hardware tested yet.
    - Thermal-runaway onset is never used as an operating limit.
    - Physical tests will be supervised and instrumented, use a low-energy module inside the maker's envelope and a rated charger, and get a qualified review.
- **Layout:** ledger table plus two lists. Uses Winner 1 App. C's tech table.

### Slide 13: Annexure B (verification evidence)
- **Criterion:** Engineering quality, Prototype & evidence, Technical feasibility.
- **Copy:**
  - Title: **Annexure B · Verification evidence and the PyBaMM reference study**
  - Test suites:

    | Suite | Size | Covers |
    |---|---|---|
    | Python (pytest) | 69 tests | domain contracts, geometry, numerics, PyBaMM reference, API job lifecycle |
    | JavaScript (node:test) | 12 groups | layouts 3, diagnostics 6, credibility 3 |
    | Browser (Chromium) | 11-step walkthrough | configure → simulate → compare → export, 0 page errors |

  - Independent energy check:

    | Design | Cells | Frames | Solver (Wh) | Quadrature (Wh) |
    |---|---|---|---|---|
    | Baseline | 117 | 256 | 1,971.34 | 1,970.91 |
    | Option A | 117 | 171 | 1,983.59 | 1,983.13 |
    | Option B | 195 | 116 | 1,944.32 | 1,944.47 |

  - PyBaMM card:
    - Setup: LG M50 (Chen2020), single-particle model plus lumped thermal, 35 °C, starting at 10% SOC.
    - Protocol: 0.5C charge for 600 s, rest 300 s, 0.5C discharge for 600 s, rest 300 s.
    - Result: 36.67 °C peak, 1.453 Wh in, 1.383 Wh out (64 samples).
  - Optional chart: Option A six-point sensitivity (25/35/45 °C × 0.5/1C), with values produced by the app's sweep in Phase 3.
  - Optional screenshot: the validation panel.
- **Layout:** two tables plus an evidence card. Uses Winner 1 p. 6 (test-suite table) and Winner 1 App. D (validation plots).

### Slide 14: Annexure C (brief → feature → evidence)
- **Criterion:** all criteria; this is the traceability proof (G5).
- **Copy:**
  - Title: **Annexure C · From the brief to the prototype: requirement → feature → evidence**
  - Matrix, one row per key point (1–8 from section A): *brief point | VoltTwin feature | evidence (test, file or screen) | status*. It is built from `docs/requirements-matrix.md` (PS-01 to PS-12).
  - Mini table "Proposal → prototype": the rows from section B (stack, store, physics, the 59.6 → 43.96 °C correction, cost ratios, and the dropped claims).
- **Layout:** a dense matrix table, in the style of Winner 1 App. C.

### Slide 15: Annexure D (references and links)
- **Copy:**
  - Title: **Annexure D · References and links**
  - IEEE-style references:
    - Samsung SDI, "INR21700-50E product specification," v1.0, 2021.
    - PLB, "IFR26650-33A datasheet."
    - C.-H. Chen et al., J. Electrochem. Soc. 167, 080534, 2020.
    - V. Sulzer et al., "PyBaMM," J. Open Res. Softw. 9(1), 14, 2021.
    - M. Doyle, T. F. Fuller, J. Newman, J. Electrochem. Soc., 1993.
    - NREL BLAST, 2014.
    - MathWorks Simscape Battery documentation.
    - Argonne BatPaC.
    - liionpack (Tranter et al., 2022) `[REF_TO_VERIFY]`
  - Links:
    - GitHub `[LINK_TO_ADD — confirm which repo is public]`
    - 3-minute demo video `[LINK_TO_ADD]` (the file exists at `artifacts/VoltTwin_3min_Demo.mp4`)
    - QR codes for both
- **Layout:** two-column references, in the style of Winner 1 p. 16, plus link cards with QR codes, as Winner 1 shows its YouTube and GitHub links on p. 7.

### Slide 16: Thank you
- **Copy:**
  - **Thank you**
  - VoltTwin Studio: test a battery module before you build it
  - Team OCEANX · Aditya Aniket Jena · Gunjan Shrivastava · Himanshu Tripathi
  - The GitHub and demo links with QR codes
- **Visual:** the Season 4 background and S5.
- **Layout:** Winner 2 p. 12's template Thank You slide.

## E. Open items before Phase 3

1. **Links:** which GitHub repo should judges see, and where is the demo video hosted?
2. **Scores to confirm:** the slide 9 radar and ✓/◐/✗ matrix (`[TEAM_ASSESSMENT]`), the roadmap durations, and the business-model line.
3. **Unsourced claims:** "cost of a late fix 1×→500×", "70% of cost locked at concept", and any ₹ figures. I've left them out unless you have a source. Cost stays in cost units (CU).
4. **Re-runs in Phase 3:** the fan-failure result (120.23 min) and the PyBaMM result (36.67 °C), both from `docs/models.md`, against the current solver. I can also time the full browser round trip so it can be quoted.
5. **Fonts:** Poppins and Inter are not installed on this Mac. For accurate renders I'd install both (free Google Fonts) before building.
6. **PDF conversion:** LibreOffice isn't installed, so Phase 4 will convert with PowerPoint for Mac.
7. **Build tool:** you asked for python-pptx (`build_deck.py`), so I'll use it.
