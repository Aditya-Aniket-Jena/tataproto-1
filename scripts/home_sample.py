"""Write apps/web/src/home/studio-sample.json, the solver sample the home page's scroll story plays back.

Usage: .venv/bin/python scripts/home_sample.py apps/web/src/home/studio-sample.json
"""
import json, sys
sys.path.insert(0, '.')
from services.simulation.network import run_network
from packages.domain import preflight

def grid(design):
    xs = sorted({round(c['positionM'][0], 5) for c in design['cells']})
    zs = sorted({round(c['positionM'][2], 5) for c in design['cells']})
    return {c['id']: [xs.index(round(c['positionM'][0], 5)), zs.index(round(c['positionM'][2], 5))] for c in design['cells']}

out = {"source": "services/simulation/network.py run on data/presets at their saved 35 °C / 1C charge scenario; masses from docs/models.md",
       "limits": None, "designs": []}
mass = {"baseline": 10.391, "option-a": 10.871, "option-b": 21.256}
for key in ["baseline", "option-a", "option-b"]:
    d = json.load(open(f"data/presets/{key}.json"))
    r = run_network(d)
    s = r["summary"]
    out["limits"] = out["limits"] or {"maxChargeMin": d["limits"]["maxChargeMin"], "massKg": d["limits"]["massKg"], "peakC": d["limits"]["peakC"],
                                      "minUsableWh": d["limits"]["minUsableWh"], "nominalV": d["limits"]["nominalV"]}
    m = preflight(d)["metrics"]
    entry = {"key": key, "name": d["name"], "topology": f"{d['series']}S{d['parallel']}P", "cooling": d["cooling"]["mode"],
             "cell": d["cell"]["name"], "peakC": round(s["peakC"], 2), "spreadC": round(s["spreadC"], 2),
             "chargeMin": round(s["chargeMin"], 2), "massKg": mass[key], "peakCellId": s["peakCellId"],
             # Home "outputs" charts: requirement margins and the energy flow of one charge.
             "usableWh": round(m["usableWh"], 1), "nominalV": round(m["nominalV"], 2),
             "acceptedWh": round(s["acceptedWh"], 2), "lossWh": round(s["lossWh"], 3), "auxWh": round(s["auxWh"], 3),
             "heatBalance": {k: round(v, 3) for k, v in s["heatBalance"].items()}}
    if key == "baseline":
        fr = r["frames"]
        n = 28
        pick = sorted({round(i * (len(fr) - 1) / (n - 1)) for i in range(n)})
        g = grid(d)
        ids = r["cellIds"]
        entry["cells"] = [g[i] for i in ids]
        entry["frames"] = [{"t": round(fr[i]["t"] / 60, 2), "soc": round(fr[i]["soc"], 4), "currentA": round(fr[i]["currentA"], 2),
                            "maxC": round(fr[i]["maxC"], 2), "minC": round(fr[i]["minC"], 2),
                            "tempC": [round(v, 1) for v in fr[i]["tempC"]]} for i in pick]
    out["designs"].append(entry)
json.dump(out, open(sys.argv[1], "w"), separators=(",", ":"))
print({d["key"]: (d["peakC"], d["chargeMin"]) for d in out["designs"]})
