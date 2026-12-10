# Comparison and results acceptance

## Reproduce the checks

Build the frontend with `npm run build` and install the pinned Python dependencies in `.venv`. Run the following from the project root.

```sh
node tests/e2e/verify-results.mjs
npm run test:e2e
```

The numerical review creates a private temporary database, submits the three production API jobs, waits for the worker processes and feeds their projections to the actual comparison and HTML export modules. The browser walkthrough starts a separate local API with private temporary storage by default. Set `VOLTTWIN_BROWSER` to the path of a Chromium executable or `VOLTTWIN_CDP` to an existing Chromium debugging endpoint. `VOLTTWIN_URL` selects an already-running application. The browser test creates a small editable QA project in the selected instance. `VOLTTWIN_EXTENDED=1` enables the cooling-failure, probe/variation and solar profile tests. `VOLTTWIN_SCREENSHOTS` optionally saves desktop screenshots to a specified directory. On this macOS host the cached Chromium headless shell could run with `VOLTTWIN_SINGLE_PROCESS=1` using the CPU display path.

## Independently recomputed indicators

All three projects used the same 35 °C environment, a 10% initial SOC, a requested 1C charge and the saved current-taper / SOC stopping rules. The vehicle profile requires at most 90 minutes for charge completion and at most 15 kg. The solver reports the maximum across its internal evolution and retains corresponding extreme frames. Branch arrays are serialized to six decimal places.

| Recorded network experiment | Mapped cells | Frames | Peak °C | Charge min | Module kg | Accepted Wh (solver) | Accepted Wh (independent quadrature) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Passive baseline | 117 | 256 | 43.9575 | 124.53 | 10.391 | 1971.34 | 1970.91 |
| Forced-air Option A | 117 | 171 | 43.0946 | 82.00 | 10.871 | 1983.59 | 1983.13 |
| Passive LFP Option B | 195 | 116 | 40.9752 | 55.03 | 21.256 | 1944.32 | 1944.47 |

The independent quadrature integrates terminal power on the recorded frame grid. It differs from the internal-step integral by at most 0.47 Wh here. The tests also verify current conservation in a parallel group, all-cell resistive heat, component masses, probe readings by cell ID and retention of the peak temperature. Each study’s run ID, scenario hash and design hash appear in the downloadable standalone report.

Only Option A satisfies all vehicle requirements. The baseline misses the charge-time target and Option B exceeds the mass cap. Altering the tested weights cannot admit either design. The suite rejects earlier revisions, changed comparison parents, incomparable scenarios and application requirements, missing records and a cell-level PyBaMM run presented as a module candidate. The separate pitch reference yields 70.22925 W and 43.42751 °C for the prescribed forced-air steady state.

## Browser evidence

Chromium at 1440 × 900 exercised the editable 13S9P baseline, exploded-view revision preservation, the real network job, recorded-sample playback, keyboard chart navigation, mode-dependent guardrails, event jumps, three-candidate comparison and vehicle recommendation. It downloaded the standalone comparison HTML and CSV, and checked the exact run fingerprint in the report. The same browser then created a 3S2P project, moved C001 by 0.2 mm in X, verified the server's saved position, undid the change, reloaded the original geometry and ran the real single-cell LG M50 / Chen2020 PyBaMM study. All seven browser check groups passed with zero page errors.

## Validation boundary

These are numerical, integration and UI checks of an uncalibrated preliminary design model. An instrumented small module with measured operating current, enclosure and probe temperatures would establish the fidelity of the resistance, thermal contacts and cooling assumptions.

## Custom comparison and validation panel — 9 December 2026

The comparison selector accepts two to four original saved designs, with the first selection as the delta reference. Conditions and mandatory limits come from the active project. Backend-created snapshots persist the original source project ID, revision and hash. This prevents local browser mapping loss or a later parent edit from silently admitting an unrelated result. Original source projects are not rewritten. Sources may differ in capacity: a common C-rate implies different absolute currents. Ranking remains module-level for solar rack designs. The overlay excludes missing, stale, unknown or differently configured candidates; shorter runs end rather than extrapolate.

The validation panel recomputes cell-ID/array integrity, retained thermal extrema, parallel-group current conservation, fixed-resistance heat, probe agreement and sampled terminal-energy quadrature. Heat identity is explicitly unestablished for variation studies because individual realized resistances are absent from the trace. Sampled energy tolerances account for coarser recorded output. These checks assess consistency, not experimentally established model accuracy. Source categories compare each recorded parameter with the bundled catalogue; edited values are user-defined, illustrative cells remain illustrative, and OCV/DC-resistance/cooling assumptions remain assumptions.

The on-demand benchmark endpoint computes a one-node analytical solution, thermal energy conservation, flat-OCV terminal energy and 2 s/0.25 s time-step refinement on synthetic fixtures. It displays measured numerical discrepancies and tolerances, timestamp and solver fingerprint. No benchmark status is pre-labelled as passing. Downloaded evidence JSON includes both recorded-run checks and requested benchmarks; HTML reports include recorded audits, parameter categories and comparison source lineage.

Verification: 68 Python tests passed, including snapshot reuse, unchanged originals, conflict handling, persisted origin, real jobs and computed benchmark results. Three JavaScript credibility test groups passed, including deliberately corrupted currents, heat, probes and IDs, parameter edits and stale source/scenario rejection. Existing geometry/diagnostic integration and baseline/A/B numerical acceptance passed. Nine browser groups passed at 1440 × 900 with no page errors, including custom-only selection, common-condition runs, curve signal switching, reload, exports and validation benchmark downloads.
