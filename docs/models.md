# VoltTwin model and verification

## Scope and sign convention

The primary study resolves one electrical branch and one spatially uniform thermal node per physical cell. The electrical topology is a series chain of parallel groups. Cell IDs join the numerical arrays, geometry and probes. The solver uses metres, kilograms, seconds, amperes, watts and kelvin internally. The API gives temperature in °C and energy in Wh. Positive current discharges the module. Initial cell temperature and prescribed ambient temperature are independent inputs.

## Electrical circuit and recorded energy

For open-circuit voltages Eᵢ and resistances Rᵢ in a parallel group, G = Σ 1/Rᵢ and E* = Σ(Eᵢ/Rᵢ)/G. Applying pack current I gives group voltage V = E* − I/G. Each branch carries Iᵢ = (Eᵢ − V)/Rᵢ. Group voltages add in series. This calculation admits circulating currents and enforces Kirchhoff current balance when the cells differ. Cell SOC evolves at −Iᵢ/(3600 Cᵢ) with capacity Cᵢ in Ah. Linear interpolation uses only the supported SOC range of the stored OCV knots. Seeded uniform variation independently perturbs capacity and resistance in stable cell-ID order.

Resistive heat is Iᵢ²Rᵢ. The model omits RC polarization, electrochemical entropy, degradation feedback and conductor resistance. Cell resistance stays constant over temperature and SOC because the example datasets lack a measured resistance map. Ideal busbars carry zero voltage drop and contribute mechanical mass. For a power step the solver uses the low-current root of P = I(E*ₚ − I Rₚ). It returns a failed experiment with the limiting power when a real operating point is unavailable.

At each integration interval, the solver integrates signed terminal power using the held actual current and the mean of the two endpoint voltages. It accumulates accepted and delivered energy separately. Cell heat integrates actual branch losses. The fan or pump consumes its own auxiliary energy. The nominal 90% operating-window energy is a separate design calculation. A charge-only study produces positive accepted Wh and zero delivered Wh.

## Thermal network

The thermal balance is Cᵢ dTᵢ/dt = Qᵢ + Σ Gᵢⱼ(Tⱼ − Tᵢ) + Gₐ(Tₐ − Tᵢ) + Gᵦ(Tᵦ − Tᵢ). Each internal link exchanges equal and opposite heat between its nodes. The compiler includes cell thermal masses m cₚ and an aluminium shell at 2700 kg/m³ and 897 J/(kg K). Its thin-wall volume is the shell surface area times wall thickness. A solar/external heat entry supplies total absorbed power to this shell.

| Boundary | Implemented physical approximation |
|---|---|
| Cell to air | Exposed area is the cell surface area, reduced by projected nearby neighbours. An uncalibrated shielding factor decays with 12 mm separation. At least 18% of surface remains effective. Gₐ = h Aₑₓₚ. |
| Cell to cell | For clearances of 0–12 mm, still-air conduction uses 0.026 W/(m K), a limited facing patch and a 0.5 mm minimum effective gap. Curved upright cylinders use radial spacing and a 16% projected patch. Other shapes use conservative opposing bounds. Solid contact requires a specified mount. |
| Shell mount | Cells within 6 mm of the inside floor connect through an assumed polymer holder at 0.20 W/(m K), using 6% of footprint and at least 1 mm path length. Moving cells can detach a mount or change its length. |
| Passive air | Ambient couples to available cell and case surfaces through the entered h in W/(m² K). |
| Forced air | The chosen axis and sign set inlet and outlet. The effective cell h varies from 1.25 to 0.75 times the entered h along the enclosure. Fan failure switches to passive h ≤ 7 W/(m² K) at the scheduled time. The prescribed direction is an airflow assumption. |
| Plate | A 3 mm aluminium plate has finite thermal capacity. Floor-mounted cells couple through the entered per-cell contact conductance adjusted for pad clearance. The shell–plate link is 14 W/(m² K) times base area. The plate also exchanges heat with air. |
| Liquid | For effective plate UA = 200 W/(m² K) × base area, ṁ cₚ = coolant heat-capacity rate, cₚ = 4180 J/(kg K). G = ṁ cₚ [1 − exp(−UA/(ṁ cₚ))]. Q = G(Tₚ − Tᵢₙ). The finite outlet is Tₒᵤₜ = Tᵢₙ + Q/(ṁ cₚ). At zero flow or pump failure Q = 0 and an outlet reading is undefined. |
| Fixed temperature | A specified infinite reservoir at the entered temperature exchanges through the same per-cell floor contact. Its absorbed heat has no flow or outlet interpretation. |

The network uses backward Euler with a sparse direct linear solve. The requested maximum internal step is capped at 15 s. Sampling remains independent. Electrical states advance with piecewise-constant branch currents. The solver splits at input changes, sample times, step boundaries and scheduled failures. It bisects cell voltage and temperature crossings. CV taper is checked on each internal step, so its reported time has an uncertainty bounded by that step in smooth monotone taper. Global temperature peak and maximum spread are retained with the sampled history. Ambient changes linearly over the declared protocol time limits, including repeated steps.

## Heat balance and energy flow

The network solver records `summary.heatBalance` at the end of a run. All five fields are in Wh.

| Field | Calculation |
| --- | --- |
| `generatedWh` | Total cell resistive heat (`lossWh`, integrated from the sum of cell I²R losses) plus absorbed solar heat (`solarWh`). |
| `solarWh` | Absorbed solar power applied to the shell, integrated over the run. This is already included in `generatedWh`. |
| `cellsWh` | Change in heat stored in the cell nodes. Sum each node's heat capacity in J/K times its final-minus-initial temperature in K, then divide by 3,600. |
| `enclosureWh` | The same calculation for all non-cell thermal nodes, including the shell and any modelled cooling plate. |
| `removedWh` | `generatedWh - cellsWh - enclosureWh`. Positive values indicate net heat leaving through the modelled boundaries (ambient air, coolant or a fixed-temperature reservoir, as configured). Negative values indicate net heat entering through those boundaries. |

The Energy flow charts on Compare and the homepage estimate energy stored by charging as `acceptedWh - lossWh`. Their heat breakdown uses the thermal balance for heat retained in the cells and enclosure and for heat released across the boundaries. Fan or pump electricity is recorded separately as `auxWh`. The thermal solver excludes entropic heat and electrical interconnect losses.

See [`_heat_balance` in the network solver](../services/simulation/network.py).

## Protocols and protection

CC charge and discharge use unsigned C-rates relative to the nominal pack Ah. Power steps use requested W. A pulse uses its entered period and duty cycle. Imported CSV uses timestamped current in A or power in W and piecewise-constant hold. The last sample holds until the end of the specified step. Ordered steps can repeat. Abrupt input changes preserve timestamped values on both sides.

The BMS monitors every modelled cell and the ambient. Temperature probes are separate observations attached to cell IDs. A charge step followed by a voltage hold switches when the highest group reaches its cell upper voltage. The CV controller requests the current that holds that group at the bound, constrained by charger, branch-current and temperature limits. It ends at the declared target SOC in all cells or the requested taper threshold. A timed-out CV hold retains the partial result. The primary comparison starts at 10% SOC and asks for 1C CC, followed by CV to C/20 or full SOC, with two-hour caps on each step. The model does not assume a 60-minute charge.

Controls use distinct charge and discharge temperature ranges, plus the project temperature ceiling. Cell ambient ratings also screen modelled cell temperature as a conservative assumption. Within 5 °C of a limit the controller warns. Within 3 °C it reduces available current linearly to a 10% floor, with current derating released at a 4 °C margin and warnings released at 6 °C. Cutoff removes external current and terminates that run. Recovery from warning/derating is logged when temperature returns through the hysteresis band. The current rating is enforced for individual parallel branches. Raw demand and actual current are both recorded.

Ageing is a normalized temperature-exposure index averaged over cells and elapsed time, using 2^((T − 25 °C)/10 °C). The proposal supplies this illustrative rule. A constant 25 °C yields 1. It does not provide cycle life, state of health or runaway prediction.

## Poster arithmetic and observed runs

The pitch calculation for 117 matched 4.9 Ah branches at 1C and 25 mΩ gives 70.23 W. Starting at 35 °C, fixed module thermal resistances of 0.35 and 0.12 K/W yield 59.58 and 43.43 °C at steady state. These are reference calculations with constant heat for unlimited time. In the transient experiment, protection derates current and heat changes again during CV.

| Original editable design | Nominal usable Wh | Mass kg | Peak °C | Largest spread °C | Charge to C/20 min | Accepted Wh | Electrical loss Wh | Auxiliary Wh |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Passive baseline, 13S9P | 1872.97 | 10.391 | 43.957 | 4.703 | 124.53 | 1971.34 | 34.645 | 0 |
| Forced-air A, 13S9P | 1872.97 | 10.871 | 43.095 | 6.154 | 82.00 | 1983.59 | 46.871 | 4.10 |
| LFP B, 15S13P | 1853.28 | 21.256 | 40.975 | 1.517 | 55.03 | 1944.32 | 34.236 | 0 |

Under the common two-wheeler scenario A meets both the 90-minute charge objective and 15 kg budget. The baseline's thermal derating extends charging. B reaches C/20 fastest and exceeds the vehicle mass budget. Forced airflow shortens the time under charge by enabling a higher current, which also increases integrated ohmic loss relative to the baseline. Its example direction creates a larger maximum spread across cells. These are network predictions under uncalibrated airflow and OCV assumptions. With A's fan failure scheduled at 911.25 s, C/20 was reached in 120.23 min and the fan used 0.759 Wh.

## Reference electrochemical study

The separate reference uses the installed PyBaMM 26.11.0.1 single particle model, Chen2020 LG M50 parameters, lumped thermal dynamics and IDAKLU (relative tolerance 10⁻⁶, absolute tolerance 10⁻⁸). It takes the selected starting SOC, starting temperature and constant ambient. It applies its own reference experiment of 0.5C charge for 600 s or 4.2 V, rest for 300 s, 0.5C discharge for 600 s or 2.5 V, then 300 s rest. SOC is derived from integrated discharge capacity and the set's nominal 5 Ah. The output includes model-reported voltage, current, volume-averaged temperature and total heating in watts. All recorded arrays contain one LG cell. The defaults above gave 64 samples, 36.674 °C peak, 1.453 Wh accepted and 1.383 Wh delivered in 1800 s. Its initial 10% SOC and 35 °C values match the selected project. Pack layout, selected commercial cell, application threshold and cooling design apply only to the network engine. [Parameter study](https://doi.org/10.1149/1945-7111/ab9050) · [PyBaMM thermal models](https://docs.pybamm.org/en/stable/source/examples/notebooks/models/thermal-models.html) · [Experiment protocols](https://docs.pybamm.org/en/stable/source/examples/notebooks/getting_started/tutorial-5-run-experiments.html)

## Verification and next measurement

Run `PYBAMM_DISABLE_TELEMETRY=true .venv/bin/python -m pytest -q tests/simulation`. The synthetic fixtures check SOC and energy integration, Rint heat scaling, parallel current conservation, thermal conservation, a closed-form single-node transient, coolant heat transport, asymmetry, convergence, cutoffs, hysteresis, waveform discontinuities, deterministic variation, probe ID mapping and cancellation. Integration cases execute the three complete CC–CV designs and the actual four-step PyBaMM study.

Direct Python calls after the numerical modules were imported took 0.355 s, 0.216 s and 0.180 s for baseline, A and B respectively on the macOS arm64 task host (Python 3.14.7). These are individual local wall-clock timings. API startup, disk serialization and browser rendering have separate costs.

For physical validation, use a qualified low-voltage test fixture and a manufacturer-approved operating envelope. Measure the selected cells' OCV, DC resistance and heat capacity, log ambient plus centre/edge temperatures and current over an identical charge protocol, and calibrate holder and airflow paths. No accuracy or physical safety certification follows from the analytical tests. The default thermal coefficients, spatial shadowing, OCV curves, BOM estimates and temperature exposure index remain engineering assumptions.
