# Requirements and evidence matrix

| ID | Source requirement | Owner | Implementation | Reproducible evidence | Status |
|---|---|---|---|---|---|
| PS-01 | Application and operating conditions, brief p. 3 | Domain, UI | Two-wheeler and stationary profiles, editable nominal voltage, mass, usable energy, charging and temperature limits. | Compare profile defaults in packages/domain/editor.ts and the source ledger in docs/assumptions.md. | Domain verified |
| PS-02 | Manageable study, brief pp. 2–3 | Domain, solver | One 117/195-cell module, 512-cell maximum and a labelled synthetic 1S2P analytical fixture. | tests/domain/synthetic-1s2p.json, test_fixture_independent_from_catalogue_and_reordering. | Verified |
| PS-03 | Configure, visualize, analyse, compare, brief p. 2 | UI, viewport, results | Canonical JSON design links to interactive spatial editor, solve, playback and comparison. | Editor regeneration and fit tests in tests/domain, full workflow in docs/demo-walkthrough.md. | Domain verified; integrated acceptance in docs/validation.md |
| PS-04 | Couple electrical, thermal, mechanical, sensing, protection, controls and energy management, brief pp. 2–3 | Domain, solver, viewport | S×P, per-cell current and thermal nodes, enclosure/ancillary BOM, cell-ID probes, mode-specific BMS and fan auxiliary load. | test_geometry_drives_thermal_compilation and tests/simulation. | Domain verified; solver checks in docs/validation.md |
| PS-05 | Consistent parameter/result exchange, brief p. 2 | Domain, API | Versioned schema, stable IDs, immutable run snapshots, revision and scenario hashes. | packages/contracts/index.ts, tests/domain, tests/api. | Domain verified; API checks in docs/validation.md |
| PS-06 | Identify incompatibilities and safety/performance limits, brief p. 2 | Domain, solver | Blocking fit, polarity/membership and probe checks; application failures remain available for simulation and comparison. | test_conflicted_design_can_be_saved_but_cannot_compile, primary mass and source tests. | Verified |
| PS-07 | Variation, ageing and conditions, brief p. 2 | Solver, UI | Seeded resistance/capacity distribution; temperature exposure index; constant, ramp and fault environments. | scenarioPreset in editor.ts, services/simulation/electrical.py and network.py. | Model implementation reviewed; numerical evidence in docs/validation.md |
| PS-08 | At least two alternatives against a baseline, brief p. 3, poster p. 2 | Domain, results | 13S9P 50E passive, 13S9P 50E forced-air, 15S13P PLB LFP passive. | test_primary_identity_and_nominal_window checks common scenario, IDs, mass guardrail and output metrics. | Presets and direct solver runs verified |
| PS-09 | Relevant measurable indicators, brief p. 3 | Domain, solver, results | Nominal and 90% usable energy, integrated terminal energy, charge termination, peak/spread, dimensions, mass and itemized cost units. | Test BOM accounting and solver output records; docs/validation.md. | Domain verified; physical measurement pending |
| PS-10 | Assumptions, safety, data and traceability, brief pp. 2–3, poster pp. 2–3 | Domain, API, results | Per-field provenance, stored immutable run and requirement ledger, CSV and printable evidence. | data/presets/catalogue.json, docs/assumptions.md, tests/api, report export in docs/demo-walkthrough.md. | Source ledger verified; export checks in docs/validation.md |
| PS-11 | Working repeatable prototype, brief p. 3 | QA, lead | Local launch, seeded projects, analytical fixture and automated verification. | README.md and docs/validation.md record startup, exact tests, demo evidence and limitations. | Integrated verification tracked in docs/validation.md |
| PS-12 | Balanced recommendation, risks and next validation, brief pp. 2–3 | Results, domain | Current-scenario comparison checks constraints before ranking, preserves failed outcomes and reports trade-offs. | apps/web/src/results/analysis.ts, accepted run report, validation next step in docs/assumptions.md. | Recommendation implementation reviewed; walkthrough in docs/validation.md |

## Evaluation and intended value

| Official criterion | Weight | How to evaluate this prototype |
|---|---:|---|
| Problem understanding | 15% | Inspect the scope, load/charge protocol, explicit module limits and reasons for each guardrail. |
| Desirability | 15% | A student or engineer can change cells or cooling, test the proposed designs and explain a trade-off before committing hardware. User research remains a next step. |
| Technical feasibility | 20% | Repeat a small synthetic study and the primary three runs on a local computer with the documented open-source models. |
| Engineering quality | 15% | Reconcile datasheet revisions, distinguish DC assumptions from AC ratings, inspect numerical checks and individual BOM terms. |
| Prototype and evidence | 15% | Reopen the saved input, reproduce results and use the timestamped run record, test logs and exported evidence. |
| Innovation | 10% | Follow a single changed physical configuration across topology, thermal boundaries, sensors, guardrails and recommendations. |
| Business viability | 10% | Compare relative component and cooling costs and discuss the potential to narrow physical prototype options. Supplier quotes, validated savings and commercial demand require further evidence. |
