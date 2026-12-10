# Inputs, provenance and model boundaries

The official Case Study 2 (pp. 2–3) sets a module-scale design challenge. The OCEANX proposal (pp. 2–3) supplies the two-wheeler/solar application, three candidate modules and operating assumptions. Every saved design carries a complete cell record with a per-parameter source ledger. All calculations use the snapshot stored with the run.

## Application and operating conditions

| Input | Two-wheeler | Stationary solar | Origin |
|---|---|---|---|
| Nominal voltage | 45–51 V | 45–51 V | Engineering band around the proposed 48 V class. This describes nominal interface compatibility. Charger, inverter and BMS voltage ratings require separate hardware verification. |
| Nominal usable energy | ≥1,800 Wh | ≥1,800 Wh | Demonstrator requirement for the proposed approximately 2 kWh module. Calculation uses 90% nominal DoD. Actual terminal energy integrates voltage × current. |
| Mass ceiling | 15 kg | N/A | Proposal p. 2 for the vehicle. Stationary preset omits a transport mass cap. Structural loading at the installation requires a separate assessment. |
| Project temperature ceiling | 55 °C | 55 °C | Proposal p. 2. Control applies the stricter active cell/mode limit. |
| Charge-time ceiling | 90 minutes | 240 minutes | Editable demonstration budgets. The pitch estimates 60/120 minutes. Use the calculated CC–CV endpoint to compare candidates. |
| Primary experiment | 35 °C ambient and initial temperature, 10% initial SOC, 1C requested charge, constant voltage to C/20, 100% upper SOC | Same when comparing profiles | 35 °C and 1C from the proposal. Initial SOC and taper endpoint are shared modelling choices. Both steps have two-hour maximum durations, 30 s scheduled output and 2 s maximum internal step. |
| Variation | Off in the common comparison | Same | Seeded sensitivity preset varies resistance and capacity independently by ±4% under a uniform distribution. Measured lot distributions are unavailable. |

The vehicle and solar profiles share the module hardware. Their constraints are editable. Changing the installed load, inverter, charge completion criterion or validator conditions changes the engineering question.

## Catalogue sources

| Cell | Published or proposed inputs | Network-only assumptions and limitations |
|---|---|---|
| Samsung SDI INR21700-50E, Ver. 2, specification V1.0 of 21 Oct 2021, §§3.1–3.16 | 4.9 Ah minimum standard-discharge capacity at 0.2C, 3.63 V, 69.5 g maximum, maximum Ø21.25 × 70.80 mm. 2.5–4.2 V, 4.9 A maximum charge, 9.8 A continuous discharge. 0.5C is standard charge. The 4.753 Ah minimum at 1C is a separate specification. | Effective DC R = 25 mΩ comes from the poster. cp = 960 J/(kg·K) and the OCV knots are illustrative. NMC is the poster's chemistry label. The specification calls this a lithium-ion cell. |
| PLB IFR26650-33A, supplier sheet, revision unstated | 3.2 V, **3.30 Ah typical** and 3.27 Ah nominal, 88 g, 3.30 A maximum charge and 9.90 A maximum continuous discharge at 25 °C. 2.0–3.65 V. The editor uses maximum 26.5 × 65.9 mm envelope from tolerances. | The pitch uses typical 3.30 Ah for its 42.9 Ah module capacity. Effective DC R = 18 mΩ and cp = 1,000 J/(kg·K) are assumptions. The manufacturer's 1 kHz impedance limit measures a different quantity. |
| Illustrative pouch and prismatic cells | Teaching presets with fully specified editable geometry, topology, limits and source status. | Every numerical value is illustrative. No manufacturer or physical-validation claim attaches to these cells. |
| LG M50 Chen2020 reference | PyBaMM's published LG M50 single-cell parameterization, 5 Ah nominal. Reference study uses PyBaMM's electrochemical kinetics and thermal variables. | Results belong to the single LG M50 identity. The module design, Samsung 50E, and PLB LFP do not inherit its electrochemical parameters. |

Both primary cells specify 0–45 °C charging and −20–60 °C discharging. Samsung identifies ambient temperature for these ranges. The network uses an ambient eligibility check and a conservative engineering screen against the same bands for the lumped cell estimates. Samsung's separate discharge surface protection note and the proposal's abuse-test temperatures serve different purposes. Never use thermal-runaway onset as an operating limit.

Sources verified from [Samsung SDI product specification, hosted copy](https://power.tenergy.com/content/datasheet/30296_datasheet.pdf), [PLB supplier sheet](https://www.master-instruments.com.au/file/65725/1/PLB-IFR26650-33A.pdf), [Chen et al., 2020](https://doi.org/10.1149/1945-7111/ab9050) and [PyBaMM parameter sets](https://docs.pybamm.org/en/stable/source/api/parameters/parameter_sets.html).

## Mechanical and BOM inputs

Positions and extents use metres. The floor centre is the origin with +Y upwards. Cylinders stand on their local +Y axis. An explicit assembly rebuild returns cells to the chosen lattice, preserves surviving IDs and removes probes whose cells were removed. Manual placement is an independent operation. Standard enclosure fitting uses 3 mm clearance beyond a 2 mm wall. Polygon packing can leave an underfilled assembly. Preflight names incomplete electrical groups.

The volume estimate is the external footprint times height. The closed-shell thin-wall mass uses (2A + Ph)tρ, where A and P come from the actual footprint, h is the enclosure height, t is wall thickness and aluminium density is assumed 2,700 kg/m³. Exterior viewing modes that hide walls or remove the lid visually preserve this engineering mass. No stress, vibration, busbar ampacity or thermal-expansion analysis is included.

| BOM row | Mass assumption | Cost equation in comparative cost units (CU) |
|---|---:|---:|
| Cells | Quantity × per-cell mass | Quantity × per-cell assumption, 1.00 CU for 50E, 0.55 CU for PLB |
| Enclosure | Thin closed shell | 5 CU/kg shell |
| Interconnects | 3 g/cell | 0.045 CU/cell |
| Holders and insulation | 4 g/cell | 0.035 CU/cell |
| BMS and sensors | 0.20 kg + 8 g/probe | 3.50 CU + 0.12 CU/probe |
| Forced air | 0.48 kg fan, mounting, duct | 5 CU |
| Plate | 3 mm aluminium × footprint area | 3 CU |
| Liquid | Same plate + 0.36 kg of loop hardware | 11 CU |
| Passive | Cooling via existing surfaces | No additional hardware allocation |
| Fixed-temperature boundary | Ideal external reservoir | Sink, infrastructure and electrical draw are unquantified. |

All BOM coefficients are recorded budget assumptions as of 5 Dec 2026. One 50E cell defines one CU. Labour, yield, tax and supplier pricing are outside this relative estimate. The computed relative costs can differ from the poster's ratios. Obtain quotes and weigh a prototype before procurement.

## Heat model and proposal arithmetic

The poster's common 117-cell check gives 117 × (4.9 A)² × 0.025 Ω = 70.22925 W. With its proposed 0.35/0.12 K/W effective resistances the passive/air steady-state calculations give 59.58/43.43 °C at 35 °C ambient. This simple calculation assumes the requested current remains constant indefinitely. The transient network follows actual controlled current, cell heat capacity, individual thermal links and changing voltage. Its h defaults of 7 and 35 W/(m²·K) for passive/forced air are uncalibrated engineering inputs. The selected coefficients are independent of the poster's system-level resistance values.

The network uses piecewise-linear OCV at a fixed reference temperature, constant effective cell resistance and reversible-heat omission. The thermal acceleration index takes 25 °C as unity and doubles per 10 °C. It describes relative exposure in this exercise. Physical lifetime and SOH require ageing data. The 3D representation samples one temperature per cell. External enclosure heating is a total absorbed wattage. Prescribed airflow coefficients, wall shielding and conductive links approximate the geometry. Full conjugate heat transfer and resolved intra-cell temperatures require different models.

Next validation should use a supervised, instrumented low-energy module with characterized cells, an electronics load and a rated charger. Measure voltage/current and edge/centre temperatures with documented sensor placement and uncertainty, compare held-out cycles, then calibrate DC resistance, insulation/contact conductance, airflow and cell heat capacity. Review the physical protection design with a qualified battery engineer.
