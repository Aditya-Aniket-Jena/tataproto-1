"""Generate data/presets/final-pick.json: the 13S11P forced-air final pick.

Derived from Option A (13S9P, forced air): same Samsung 50E cell, cooling, scenario and limits. Only the
parallel count changes from 9 to 11, which adds two rows of cells to the same 23.75 mm grid and widens the
enclosure by the same pitch. Probes stay on the edge cell and the centre cell.

Usage: .venv/bin/python scripts/final_pick_preset.py
"""
from __future__ import annotations

import json
import sys
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from packages.domain import geometry_conflicts, preflight, presets, validate_design  # noqa: E402

PARALLEL = 11


def grid_variant(base: dict, parallel: int, name: str | None = None) -> dict:
    """Copy a single-layer grid preset with a different parallel count: same series columns and pitch,
    rows added or removed symmetrically, enclosure depth changed by the same pitch, probes on edge and centre."""
    d = deepcopy(base)
    d["name"] = name or f"{base['name']} · {base['series']}S{parallel}P"
    d["parallel"] = parallel
    xs = sorted({c["positionM"][0] for c in base["cells"]})
    zs = sorted({c["positionM"][2] for c in base["cells"]})
    pitch = round(zs[1] - zs[0], 6)
    y = base["cells"][0]["positionM"][1]
    half = (parallel - 1) / 2
    cells = []
    for g, x in enumerate(xs):
        for row in range(parallel):
            n = g * parallel + row + 1
            cells.append({"id": f"C{n:03d}", "group": g, "positionM": [x, y, round((row - half) * pitch, 6)],
                          "rotationDeg": [0, 0, 0], "polarity": 1})
    d["cells"] = cells
    w, h, depth = base["enclosure"]["sizeM"]
    d["enclosure"]["sizeM"] = [w, h, round(depth + (parallel - base["parallel"]) * pitch, 6)]
    centre = (len(xs) // 2) * parallel + parallel // 2 + 1
    d["sensors"] = [{"id": "edge", "cellId": "C001"}, {"id": "centre", "cellId": f"C{centre:03d}"}]
    return d


def build() -> dict:
    return grid_variant(presets()["option-a"], PARALLEL, "Final pick · 13S11P forced air")


def main() -> None:
    d = build()
    validate_design(d)
    conflicts = geometry_conflicts(d)
    if conflicts:
        raise SystemExit(f"geometry conflicts: {conflicts[:3]}")
    m = preflight(d)["metrics"]
    dest = ROOT / "data" / "presets" / "final-pick.json"
    dest.write_text(json.dumps(d, indent=2, ensure_ascii=False) + "\n")
    print(f"wrote {dest}: {len(d['cells'])} cells, {m['massKg']:.2f} kg, {m['usableWh']:.0f} Wh, {m['nominalV']:.1f} V")


if __name__ == "__main__":
    main()
