"""Execute the real single-cell solver through its public adapter."""
import json
from importlib.metadata import version
from pathlib import Path

import pytest
from services.simulation import run_pybamm


def test_reference_experiment_identity_and_finite_outputs():
    path = Path(__file__).resolve().parents[2] / "data/presets/baseline.json"
    record = run_pybamm(json.loads(path.read_text()))
    assert record["status"] == "succeeded"
    assert record["version"] == version("pybamm")
    assert record["settings"]["parameterSet"] == "Chen2020"
    assert record["cellIds"] == ["LG-M50-Chen2020"]
    assert record["summary"]["durationS"] == pytest.approx(1800)
    assert len(record["stepSummaries"]) == 4
    assert record["summary"]["peakC"] > 35
    assert record["summary"]["deliveredWh"] > 0 and record["summary"]["acceptedWh"] > 0
    frames = record["frames"]
    assert {f["currentA"] for f in frames} == {-2.5, 0., 2.5}
    assert abs(frames[-1]["soc"] - frames[0]["soc"]) < 1e-6
    assert max(f["heatW"] for f in frames) > 0
    assert all(len(f["tempC"]) == 1 for f in frames)
    json.dumps(record, allow_nan=False)
