"""Annexure C studies for the 13S11P final pick, run with the app's own network solver.

C1  Final pick: Option A (13S9P) at end of life against 13S11P new and at end of life, and 13S12P at end of life.
C3  Confidence range: Monte Carlo over cooling h, cell resistance and cell-to-cell variation, plus a one-at-a-time
    tornado on charge time and an ambient sweep.
C4  Design search: Samsung 50E NMC (13S) and PLB 33A LFP (15S) grids, passive and forced air, 14 parallel counts each.
C6  Faults: the fan failing 20 minutes into the charge, the centre probe lost, and one open cell (arithmetic).

Every run uses run_network on presets in data/presets, the canonical 35 °C, 10 → 100 % SOC, 1C CC then CV to C/20
charge. Pass rule: the protocol completes, charge time ≤ the 90 min limit and the hottest cell ≤ the binding
temperature limit (lower of the project limit and the cell's charge maximum). The design search also applies the
mass, usable-energy and nominal-voltage limits. Spreads and ranges are assumptions, not measured lot data.

Writes docs/annexure/results.json and docs/annexure/README.md.
Usage: .venv/bin/python scripts/annexure_study.py [--runs 300]
"""
from __future__ import annotations

import argparse
import json
import math
import random
import statistics
import sys
import time
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from final_pick_preset import grid_variant  # noqa: E402
from packages.domain import preflight, presets, seed_presets  # noqa: E402
from robustness_study import aged  # noqa: E402
from services.simulation.network import run_network  # noqa: E402

FAN_FAIL_S = 20 * 60


def run(design: dict) -> dict:
    r = run_network(design)
    s, lim, cell = r["summary"], design["limits"], design["cell"]
    binding = min(lim["peakC"], cell["chargeTempC"][1])
    charge = s["chargeMin"]
    ok = (r["status"] == "succeeded" and charge is not None and charge <= lim["maxChargeMin"] + 1e-9
          and s["peakC"] <= binding + 1e-9)
    gaps = {}
    for probe in ("edge", "centre"):
        vals = [f["maxC"] - f["probesC"][probe] for f in r["frames"] if probe in f.get("probesC", {})]
        gaps[probe] = max(vals) if vals else None
    both = [f["maxC"] - max(f["probesC"].values()) for f in r["frames"] if f.get("probesC")]
    return {"status": r["status"], "chargeMin": charge, "peakC": s["peakC"], "spreadC": s["spreadC"],
            "pass": ok, "probeGapBothC": max(both) if both else None, "probeGapEdgeOnlyC": gaps["edge"],
            "bindingC": binding}


def design_limits(design: dict) -> dict:
    m, lim = preflight(design)["metrics"], design["limits"]
    return {"massKg": m["massKg"], "usableWh": m["usableWh"], "nominalV": m["nominalV"], "costCU": m["cost"],
            "massOk": m["massKg"] <= lim["massKg"], "energyOk": m["usableWh"] >= lim["minUsableWh"],
            "voltageOk": lim["nominalV"][0] <= m["nominalV"] <= lim["nominalV"][1]}


def case(design: dict) -> dict:
    out = {**design_limits(design), **run(design)}
    out["allPass"] = out["pass"] and out["massOk"] and out["energyOk"] and out["voltageOk"]
    return out


def with_ambient(d: dict, c: float) -> dict:
    d = deepcopy(d)
    d["scenario"]["ambientC"] = d["scenario"]["initialC"] = c
    return d


def scaled(d: dict, *, h=None, r=None, cp=None, contact=None, seed=None, variation=None) -> dict:
    d = deepcopy(d)
    if h is not None:
        d["cooling"]["hWm2K"] = h
    if r is not None:
        d["cell"]["resistanceOhm"] *= r
    if cp is not None:
        d["cell"]["cpJkgK"] *= cp
    if contact is not None:
        d["cooling"]["contactWk"] *= contact
    if seed is not None:
        d["scenario"]["seed"], d["scenario"]["variationPct"] = seed, variation
    return d


def wilson(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    p = k / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return centre - half, centre + half


def c1(final: dict, a: dict) -> dict:
    twelve = grid_variant(a, 12, "13S12P forced air")
    return {"9P EOL": case(aged(a)), "11P new": case(final), "11P EOL": case(aged(final)),
            "12P EOL": case(aged(twelve))}


def c3(final: dict, runs: int) -> dict:
    rng = random.Random(2026)
    h0 = final["cooling"]["hWm2K"]
    results = []
    for i in range(runs):
        h, rf = rng.uniform(28, 42), rng.uniform(0.9, 1.3)
        res = run(scaled(final, h=h, r=rf, seed=i + 1, variation=5))
        results.append({"h": h, "rFactor": rf, **{k: res[k] for k in ("chargeMin", "peakC", "pass", "status")}})
    k = sum(r["pass"] for r in results)
    lo, hi = wilson(k, runs)
    charges = sorted(r["chargeMin"] for r in results if r["chargeMin"] is not None)
    base = run(final)["chargeMin"]
    tornado = {}
    for label, low, high in [
        ("Ambient 30 / 40 °C", with_ambient(final, 30), with_ambient(final, 40)),
        ("Cell resistance ×0.9 / ×1.3", scaled(final, r=0.9), scaled(final, r=1.3)),
        (f"Cooling h 28 / 42 W/m²K (nominal {h0:g})", scaled(final, h=28), scaled(final, h=42)),
        ("Heat capacity cp ×0.9 / ×1.1", scaled(final, cp=0.9), scaled(final, cp=1.1)),
        ("Contact G ×0.5 / ×2", scaled(final, contact=0.5), scaled(final, contact=2)),
    ]:
        tornado[label] = {"low": run(low)["chargeMin"], "high": run(high)["chargeMin"]}
    var = [run(scaled(final, seed=s, variation=5))["chargeMin"] for s in range(1, 11)]
    tornado["Cell variation ±5 % (10 seeds, min / max)"] = {"low": min(var), "high": max(var)}
    sweep = []
    for c in range(30, 41):
        res = run(with_ambient(final, c))
        sweep.append({"ambientC": c, "chargeMin": res["chargeMin"], "peakC": res["peakC"], "pass": res["pass"]})
    return {"runs": runs, "assumptions": {"ambientC": 35, "hWm2K": [28, 42], "rFactor": [0.9, 1.3],
                                          "cellVariationPct": 5, "rngSeed": 2026},
            "passCount": k, "passRate": k / runs, "ci95": [lo, hi],
            "chargeMin": {"median": statistics.median(charges), "p05": charges[int(.05 * (len(charges) - 1))],
                          "p95": charges[int(.95 * (len(charges) - 1))]},
            "peakCMax": max(r["peakC"] for r in results), "nominalChargeMin": base,
            "tornado": tornado, "ambientSweep": sweep, "samples": results}


def c4(nmc_air: dict, nmc_passive: dict, lfp_passive: dict) -> dict:
    lfp_air = deepcopy(lfp_passive)
    lfp_air["cooling"] = deepcopy(nmc_air["cooling"])
    families = [("NMC 50E", "air", nmc_air, range(6, 20)), ("NMC 50E", "passive", nmc_passive, range(6, 20)),
                ("LFP 33A", "air", lfp_air, range(8, 22)), ("LFP 33A", "passive", lfp_passive, range(8, 22))]
    rows = []
    for cell, cooling, base, ps in families:
        for p in ps:
            d = grid_variant(base, p, f"{base['series']}S{p}P {cell} {cooling}")
            res = case(d)
            rows.append({"cell": cell, "cooling": cooling, "topology": f"{base['series']}S{p}P", "parallel": p,
                         **{k: res[k] for k in ("massKg", "usableWh", "nominalV", "chargeMin", "peakC", "status",
                                                "massOk", "energyOk", "voltageOk", "pass", "allPass")}})
    passing = [r for r in rows if r["allPass"]]
    lfp_energy = [r for r in rows if r["cell"] == "LFP 33A" and r["energyOk"]]
    return {"designs": len(rows), "passing": len(passing),
            "passingTopologies": [f"{r['topology']} {r['cell']} {r['cooling']}" for r in passing],
            "lightestPassing": min(passing, key=lambda r: r["massKg"]) if passing else None,
            "lightestLfpWithEnergy": min(lfp_energy, key=lambda r: r["massKg"]) if lfp_energy else None,
            "rows": rows}


def c6(final: dict) -> dict:
    fan = deepcopy(final)
    fan["scenario"]["fanFailureS"] = FAN_FAIL_S
    nominal, failed = run(final), run(fan)
    cell, p = final["cell"], final["parallel"]
    group_a = p * cell["capacityAh"]  # 1C charge current for the group
    per_cell_open = group_a / (p - 1)
    return {"fanFailure": {"atMin": FAN_FAIL_S / 60, **{k: failed[k] for k in ("chargeMin", "peakC", "pass", "status")},
                           "limitMin": final["limits"]["maxChargeMin"]},
            "probes": {"hottestAboveHottestProbeBothC": nominal["probeGapBothC"],
                       "hottestAboveEdgeProbeOnlyC": nominal["probeGapEdgeOnlyC"]},
            "openCell": {"groupCurrentA": group_a, "cellsSharing": p - 1, "perCellNormalA": group_a / p, "perCellOneOpenA": per_cell_open,
                         "increasePct": 100 * (per_cell_open / (group_a / p) - 1), "cellMaxChargeA": cell["maxChargeA"],
                         "method": "arithmetic at the 1C CC current, equal sharing among the remaining cells"}}


def f(x, nd=2):
    return "—" if x is None else f"{x:,.{nd}f}"


def mark(ok):
    return "✓" if ok else "✗"


def markdown(o: dict) -> str:
    L = ["# Annexure C studies: 13S11P final pick", "",
         "Generated by `scripts/annexure_study.py` with the app's network solver (`services/simulation/network.py`). "
         "Scenario: 35 °C, 10 → 100 % SOC, 1C CC then CV to C/20. End of life = 80 % capacity and 1.5× resistance, "
         "charger keeps the new-cell current (assumption). Binding temperature limit is the cell's 45 °C charge "
         "maximum. All results are simulation; spreads and ranges are assumptions, not measured data.", "",
         "The final pick is in the app as the **Final pick · 13S11P forced air** project "
         "(`data/presets/final-pick.json`, generated by `scripts/final_pick_preset.py`).", "",
         "## C1 · Final pick: 13S11P, new and end of life", "",
         "| Limit | " + " | ".join(o["c1"]) + " |", "|---|" + "---|" * len(o["c1"])]
    rows = [("Charge ≤ 90 min", lambda c: f"{f(c['chargeMin'],1)} {mark((c['chargeMin'] or 1e9) <= 90)}"),
            ("Mass ≤ 15 kg", lambda c: f"{f(c['massKg'])} {mark(c['massOk'])}"),
            ("Peak ≤ 45 °C", lambda c: f"{f(c['peakC'])} {mark(c['peakC'] <= c['bindingC'] + 1e-9)}"),
            ("Usable ≥ 1,800 Wh", lambda c: f"{f(c['usableWh'],0)} {mark(c['energyOk'])}"),
            ("Nominal 45–51 V", lambda c: f"{f(c['nominalV'],1)} {mark(c['voltageOk'])}"),
            ("All five", lambda c: mark(c["allPass"]))]
    for label, fn in rows:
        L.append(f"| {label} | " + " | ".join(fn(c) for c in o["c1"].values()) + " |")
    m = o["c3"]
    L += ["", f"## C3 · Confidence range ({m['runs']} Monte Carlo runs at 35 °C)", "",
          f"Sampled uniformly: cooling h {m['assumptions']['hWm2K'][0]}–{m['assumptions']['hWm2K'][1]} W/m²K, "
          f"cell resistance ×{m['assumptions']['rFactor'][0]}–{m['assumptions']['rFactor'][1]}, and ±"
          f"{m['assumptions']['cellVariationPct']} % cell-to-cell variation (seeded).", "",
          f"- Pass rate (time + thermal): **{m['passRate']:.0%}** ({m['passCount']}/{m['runs']}), "
          f"95 % CI {m['ci95'][0]:.0%}–{m['ci95'][1]:.0%} (Wilson)",
          f"- Charge time median {f(m['chargeMin']['median'],1)} min (p05 {f(m['chargeMin']['p05'],1)}, "
          f"p95 {f(m['chargeMin']['p95'],1)}); nominal {f(m['nominalChargeMin'],1)} min",
          f"- Highest peak across all runs: {f(m['peakCMax'])} °C", "",
          "Tornado (one factor at a time, charge minutes):", "", "| Factor | Low | High | Swing |", "|---|---|---|---|"]
    for k, v in sorted(m["tornado"].items(), key=lambda kv: -abs((kv[1]["high"] or 0) - (kv[1]["low"] or 0))):
        L.append(f"| {k} | {f(v['low'],1)} | {f(v['high'],1)} | {f(abs((v['high'] or 0) - (v['low'] or 0)),1)} |")
    L += ["", "Ambient sweep (start and ambient equal):", "", "| Ambient °C | Charge min | Peak °C | Passes |", "|---|---|---|---|"]
    for s in m["ambientSweep"]:
        L.append(f"| {s['ambientC']} | {f(s['chargeMin'],1)} | {f(s['peakC'])} | {mark(s['pass'])} |")
    d = o["c4"]
    L += ["", f"## C4 · Design search ({d['designs']} designs)", "",
          "Grids of Samsung 50E NMC (13S) and PLB 33A LFP (15S), passive and forced air, 14 parallel counts each; "
          "all five limits applied.", "",
          f"- **{d['passing']} pass all five:** " + (", ".join(d["passingTopologies"]) or "none")]
    if d["lightestPassing"]:
        r = d["lightestPassing"]
        L.append(f"- Lightest passing: {r['topology']} {r['cell']} {r['cooling']}, {f(r['massKg'])} kg")
    if d["lightestLfpWithEnergy"]:
        r = d["lightestLfpWithEnergy"]
        L.append(f"- Lightest LFP reaching 1,800 Wh: {r['topology']} {r['cooling']}, {f(r['massKg'])} kg "
                 f"({'passes' if r['allPass'] else 'fails'} all five)")
    L += ["", "| Cell | Cooling | Topology | Mass kg | Usable Wh | Charge min | Peak °C | All five |", "|---|---|---|---|---|---|---|---|"]
    for r in d["rows"]:
        L.append(f"| {r['cell']} | {r['cooling']} | {r['topology']} | {f(r['massKg'])} | {f(r['usableWh'],0)} | "
                 f"{f(r['chargeMin'],1)} | {f(r['peakC'])} | {mark(r['allPass'])} |")
    x = o["c6"]
    fan, pr, oc = x["fanFailure"], x["probes"], x["openCell"]
    L += ["", "## C6 · Faults on the 13S11P final pick", "",
          f"- **Fan fails at {fan['atMin']:g} min:** charge {f(fan['chargeMin'],1)} min "
          f"({mark((fan['chargeMin'] or 1e9) <= fan['limitMin'])} vs {fan['limitMin']:g} min), peak {f(fan['peakC'])} °C",
          f"- **Probes:** hottest cell is at most {f(pr['hottestAboveHottestProbeBothC'])} °C above the hottest of both "
          f"probes; with the centre probe lost, at most {f(pr['hottestAboveEdgeProbeOnlyC'])} °C above the edge probe",
          f"- **One open cell (arithmetic):** {f(oc['groupCurrentA'],1)} A group current shared by "
          f"{oc['cellsSharing']} cells = {f(oc['perCellOneOpenA'])} A/cell "
          f"(+{oc['increasePct']:.0f} %), vs the {f(oc['cellMaxChargeA'],1)} A cell rating", "",
          f"Run time {o['elapsedS']} s. Reproduce: `.venv/bin/python scripts/annexure_study.py --runs {m['runs']}`.", ""]
    return "\n".join(L)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=300)
    args = ap.parse_args()
    t0 = time.time()
    p, s = presets(), seed_presets()
    final = s["final-pick"]
    out = {"description": __doc__.strip().splitlines()[0]}
    out["c1"] = c1(final, p["option-a"]); print("C1 done", flush=True)
    out["c3"] = c3(final, args.runs); print("C3 done", flush=True)
    out["c4"] = c4(p["option-a"], p["baseline"], p["option-b"]); print("C4 done", flush=True)
    out["c6"] = c6(final); print("C6 done", flush=True)
    out["elapsedS"] = round(time.time() - t0, 1)
    dest = ROOT / "docs" / "annexure"
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "results.json").write_text(json.dumps(out, indent=1))
    (dest / "README.md").write_text(markdown(out))
    print(f"wrote {dest} in {out['elapsedS']} s")


if __name__ == "__main__":
    main()
