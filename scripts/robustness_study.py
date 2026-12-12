"""Robustness study for the three proposal designs: cell-to-cell variation and end-of-life cells.

Runs the same transient network solver the app uses (services.simulation.network.run_network) on the
canonical presets, with the canonical 35 °C 10→100 % CC-CV charge, and writes
docs/robustness/results_robustness.json plus a Markdown summary.

1. Cell variation: each cell's resistance and capacity are drawn independently and uniformly within
   ±VARIATION_PCT % (the app's seeded-variation option), for SEEDS seeds per design.
2. End of life: every cell at EOL_CAPACITY × capacity and EOL_RESISTANCE × resistance (common screening
   convention, an assumption, not a measured ageing path). The charger keeps the same absolute current as
   for new cells (1C of the new capacity) and the same absolute C/20 termination current.

Pass rule per run, matching the app's requirement checks: the protocol completes, charge time ≤ the
project limit and the hottest cell ≤ the binding temperature limit (lower of the project limit and the
cell's charge maximum, which the controller enforces). Mass, voltage and nominal-window energy are
design properties; they are reported per case.

Usage: .venv/bin/python scripts/robustness_study.py [--seeds 50] [--variation 5]
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from packages.domain import preflight, presets  # noqa: E402
from services.simulation.network import run_network  # noqa: E402

LABELS = {"baseline": "Baseline (passive, 13S9P NMC)", "option-a": "Option A (forced air, 13S9P NMC)",
          "option-b": "Option B (passive, 15S13P LFP)"}
EOL_CAPACITY, EOL_RESISTANCE = 0.80, 1.50


def evaluate(design: dict) -> dict:
    r = run_network(design)
    s, lim, cell = r["summary"], design["limits"], design["cell"]
    binding = min(lim["peakC"], cell["chargeTempC"][1])
    charge = s["chargeMin"]
    # Largest gap between the hottest cell and the hottest probe at any recorded frame.
    probe_gap = max((f["maxC"] - max(f["probesC"].values()) for f in r["frames"] if f["probesC"]), default=None)
    derated = sum(1 for e in r["events"] if "derat" in (e.get("kind", "") + e.get("message", "")).lower())
    ok = (r["status"] == "succeeded" and charge is not None and lim["maxChargeMin"] is not None
          and charge <= lim["maxChargeMin"] + 1e-9 and s["peakC"] <= binding + 1e-9)
    return {"status": r["status"], "reason": r["reason"], "peakC": s["peakC"], "spreadC": s["spreadC"],
            "chargeMin": charge, "acceptedWh": s["acceptedWh"], "lossWh": s["lossWh"], "peakCellId": s["peakCellId"],
            "probeGapC": probe_gap, "deratingEvents": derated, "pass": ok}


def stats(values: list[float]) -> dict:
    v = sorted(x for x in values if x is not None)
    if not v:
        return {}
    q = lambda p: v[min(len(v) - 1, max(0, round(p * (len(v) - 1))))]  # noqa: E731
    return {"min": v[0], "p05": q(.05), "median": statistics.median(v), "p95": q(.95), "max": v[-1],
            "mean": statistics.fmean(v), "n": len(v)}


def aged(design: dict) -> dict:
    d = deepcopy(design)
    c = d["cell"]
    c["capacityAh"] = c["capacityAh"] * EOL_CAPACITY
    c["resistanceOhm"] = c["resistanceOhm"] * EOL_RESISTANCE
    for st in d["scenario"]["steps"]:  # keep absolute charger current and termination current
        if "rateC" in st:
            st["rateC"] = st["rateC"] / EOL_CAPACITY
        if "cutoffC" in st:
            st["cutoffC"] = st["cutoffC"] / EOL_CAPACITY
    d["name"] = d["name"] + " · end of life"
    return d


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seeds", type=int, default=50)
    ap.add_argument("--variation", type=float, default=5.0)
    args = ap.parse_args()
    started = time.time()
    out = {"description": __doc__.strip().splitlines()[0], "variationPct": args.variation, "seeds": args.seeds,
           "eol": {"capacityFactor": EOL_CAPACITY, "resistanceFactor": EOL_RESISTANCE,
                   "charger": "same absolute current and termination current as new cells"},
           "designs": {}}
    for key, base in presets().items():
        pf = preflight(base)
        m = pf["metrics"]
        nominal = evaluate(base)
        runs = []
        for seed in range(1, args.seeds + 1):
            d = deepcopy(base)
            d["scenario"]["seed"], d["scenario"]["variationPct"] = seed, args.variation
            runs.append(evaluate(d))
        eol_design = aged(base)
        eol_pf = preflight(eol_design)
        eol = evaluate(eol_design)
        eol_m = eol_pf["metrics"]
        lim = base["limits"]
        out["designs"][key] = {
            "label": LABELS[key],
            "design": {"massKg": m["massKg"], "nominalV": m["nominalV"], "usableWh": m["usableWh"],
                       "massOk": lim["massKg"] is None or m["massKg"] <= lim["massKg"],
                       "energyOk": m["usableWh"] >= lim["minUsableWh"],
                       "voltageOk": lim["nominalV"][0] <= m["nominalV"] <= lim["nominalV"][1]},
            "nominal": nominal,
            "variation": {"passRate": sum(r["pass"] for r in runs) / len(runs),
                          "peakC": stats([r["peakC"] for r in runs]), "spreadC": stats([r["spreadC"] for r in runs]),
                          "chargeMin": stats([r["chargeMin"] for r in runs]),
                          "probeGapC": stats([r["probeGapC"] for r in runs]),
                          "runs": [{"seed": i + 1, **{k: r[k] for k in ("peakC", "spreadC", "chargeMin", "probeGapC",
                                                                        "status", "pass")}}
                                   for i, r in enumerate(runs)]},
            "endOfLife": {**eol, "usableWh": eol_m["usableWh"], "energyOk": eol_m["usableWh"] >= lim["minUsableWh"],
                          "capacityAh": eol_m["capacityAh"]},
            "interfaceChecks": [c for c in pf["checks"] if c["status"] in ("warn", "fail")],
        }
        print(f"{key}: nominal peak {nominal['peakC']:.2f} °C, charge {nominal['chargeMin']}; "
              f"variation pass {out['designs'][key]['variation']['passRate']:.0%}; "
              f"EOL peak {eol['peakC']:.2f} °C, charge {eol['chargeMin']}, usable {eol_m['usableWh']:.0f} Wh", flush=True)
    out["elapsedS"] = round(time.time() - started, 1)
    dest = ROOT / "docs" / "robustness"
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "results_robustness.json").write_text(json.dumps(out, indent=1))
    (dest / "README.md").write_text(markdown(out))
    print(f"wrote {dest / 'results_robustness.json'} in {out['elapsedS']} s")


def fmt(x, nd=2):
    return "—" if x is None else f"{x:.{nd}f}"


def markdown(o: dict) -> str:
    v = o["variationPct"]
    lines = ["# Robustness study: cell variation and end of life", "",
             f"Generated by `scripts/robustness_study.py` with the app's network solver. Canonical scenario: 35 °C, "
             f"10 → 100 % SOC, 1C CC then CV to C/20. All results are simulation; no measured lot spread or ageing data.", "",
             f"## 1. Cell-to-cell variation (±{v:g} % resistance and capacity, uniform, {o['seeds']} seeds per design)", "",
             "| Design | Nominal peak °C | Peak °C p05 / median / p95 | Spread °C median / p95 | Charge min median / p95 | "
             "Max probe gap °C (p95) | Runs passing time + thermal |", "|---|---|---|---|---|---|---|"]
    for d in o["designs"].values():
        var, n = d["variation"], d["nominal"]
        lines.append(f"| {d['label']} | {fmt(n['peakC'])} | {fmt(var['peakC']['p05'])} / {fmt(var['peakC']['median'])} / "
                     f"{fmt(var['peakC']['p95'])} | {fmt(var['spreadC']['median'])} / {fmt(var['spreadC']['p95'])} | "
                     f"{fmt(var['chargeMin']['median'],1)} / {fmt(var['chargeMin']['p95'],1)} | {fmt(var['probeGapC']['p95'])} | "
                     f"{var['passRate']:.0%} |")
    lines += ["", f"## 2. End of life ({o['eol']['capacityFactor']:.0%} capacity, {o['eol']['resistanceFactor']:g}× resistance; "
              "charger keeps the new-cell current)", "",
              "| Design | Status | Peak °C | Spread °C | Charge min | Usable Wh (nominal window) | Energy ≥ limit | Passes time + thermal |",
              "|---|---|---|---|---|---|---|---|"]
    for d in o["designs"].values():
        e = d["endOfLife"]
        lines.append(f"| {d['label']} | {e['status']} | {fmt(e['peakC'])} | {fmt(e['spreadC'])} | {fmt(e['chargeMin'],1)} | "
                     f"{fmt(e['usableWh'],0)} | {'yes' if e['energyOk'] else 'no'} | {'yes' if e['pass'] else 'no'} |")
    lines += ["", "## 3. Interface checks raised by preflight", ""]
    for d in o["designs"].values():
        for c in d["interfaceChecks"]:
            lines.append(f"- **{d['label']} · {c['label']} ({c['status']}):** {c['detail']}")
    lines += ["", f"Run time {o['elapsedS']} s. Reproduce: `.venv/bin/python scripts/robustness_study.py "
              f"--seeds {o['seeds']} --variation {v:g}`.", ""]
    return "\n".join(lines)


if __name__ == "__main__":
    main()
