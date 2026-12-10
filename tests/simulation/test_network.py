"""Analytical fixtures are synthetic. These tests verify equations, not physical pack accuracy."""
import json
from pathlib import Path

import numpy as np
import pytest

from services.simulation import run_network
from services.simulation.control import Protection
from services.simulation.electrical import Circuit
from services.simulation.thermal import ThermalNetwork, ThermalSystem, coolant_conductance

ROOT = Path(__file__).resolve().parents[2]


def preset(name="baseline"):
    return json.loads((ROOT / "data" / "presets" / f"{name}.json").read_text())


def synthetic(ns=1, np_=2):
    d = preset()
    d["series"], d["parallel"] = ns, np_
    d["name"] = "Synthetic flat-OCV verification fixture"
    d["cell"].update(id="synthetic", ocv=[[0, 3.8], [1, 3.8]], resistanceOhm=.05, maxChargeA=8,
                     nominalV=3.8, capacityAh=2., maxDischargeA=12., source="synthetic analytic test fixture")
    d["enclosure"]["sizeM"] = [.3, .09, .26]
    d["cells"] = [
        {"id": f"T{g}-{p}", "group": g, "positionM": [(g - (ns - 1)/2)*.026, .041, (p - (np_ - 1)/2)*.026],
         "rotationDeg": [0, 0, 0], "polarity": 1}
        for g in range(ns) for p in range(np_)
    ]
    d["sensors"] = [{"id": "first", "cellId": "T0-0"}]
    d["scenario"].update(initialSoc=.5, ambientC=25, initialC=25, sampleS=10, maxStepS=2,
                         steps=[{"kind": "discharge", "durationS": 180, "rateC": 1.}])
    return d


def test_topology_and_equal_sharing():
    c = Circuit(synthetic(2, 3))
    point = c.point(np.full(6, .5))
    assert len(c.ids) == 6
    assert c.pack_r == pytest.approx(2 * .05 / 3)
    assert c.rated_ah == 6
    assert point.group_emf.sum() == pytest.approx(7.6)
    assert np.allclose(c.currents(point, 6), 2.)
    assert np.allclose(c.group_voltages(point, 6), 3.7)


def test_unequal_parallel_emf_and_resistance_conserve_current_and_potential():
    d = synthetic(2, 3)
    d["cell"]["ocv"] = [[0, 3.2], [1, 4.2]]
    d["scenario"]["variationPct"] = 10
    c = Circuit(d)
    point = c.point(np.array([.49, .5, .51, .5, .52, .48]))
    currents = c.currents(point, 3)
    assert np.allclose(np.bincount(c.groups, weights=currents), 3)
    assert np.ptp(currents) > .3
    assert np.allclose(point.ocv - currents * c.r, c.group_voltages(point, 3)[c.groups])
    p = 4
    check = c.power_request(point, p)
    assert c.group_voltages(point, check).sum() * check == pytest.approx(p)


def test_capacity_energy_heat_and_probe_are_derived():
    d = synthetic()
    once = run_network(d)
    d["scenario"]["steps"][0]["rateC"] = 2.
    twice = run_network(d)
    f = once["frames"][-1]
    assert once["status"] == "succeeded" and f["soc"] == pytest.approx(.45)
    assert f["voltageV"] == pytest.approx(3.7)
    assert f["deliveredWh"] == pytest.approx(3.7 * 4 * 180 / 3600)
    assert f["probesC"]["first"] == pytest.approx(f["tempC"][0], abs=1e-6)
    assert twice["frames"][0]["heatW"] == pytest.approx(4 * once["frames"][0]["heatW"])
    assert once["summary"]["lossWh"] == pytest.approx(.4 * .05)


def test_constant_heat_closed_form_adiabatic_and_internal_conservation():
    node = ThermalSystem([40], [], [2], [0])
    t = np.array([308.15])
    for _ in range(400):
        t = node.advance(t, .05, np.array([12.]), 298.15, 298.15)
    exact = 298.15 + 6 + (10 - 6) * np.exp(-1)
    assert abs(t[0] - exact) < .003
    isolated = ThermalSystem([40], [], [0], [0])
    assert isolated.advance(t, 100, np.array([0.]), 0, 0) == pytest.approx(t)
    assert isolated.advance(t, 100, np.array([2.]), 0, 0) == pytest.approx(t + 5)
    pair = ThermalSystem([12, 30], [(0, 1, 6)], [0, 0], [0, 0])
    hotcold = np.array([330., 290.])
    new = pair.advance(hotcold, 9, np.zeros(2), 0, 0)
    assert np.dot(pair.capacities, new - hotcold) == pytest.approx(0., abs=1e-10)
    assert 290 < new[1] < new[0] < 330


def test_coolant_finite_flow_power_ledger_and_zero_flow():
    d = synthetic()
    d["cooling"].update(mode="liquid", flowKgs=.001, inletC=12)
    d["scenario"]["steps"] = [{"kind": "rest", "durationS": 120}]
    r = run_network(d)
    for f in r["frames"]:
        assert f["coolantHeatW"] == pytest.approx(.001 * 4180 * (f["coolantOutletC"] - 12))
        assert 12 <= f["coolantOutletC"] <= f["plateC"]
    assert coolant_conductance(0, 7) == 0
    d["cooling"]["flowKgs"] = 0
    stalled = run_network(d)
    assert stalled["frames"][-1]["coolantOutletC"] is None
    assert stalled["frames"][-1]["meanC"] > r["frames"][-1]["meanC"]


def test_thermal_symmetry_and_direction():
    d = synthetic(2, 2)
    sym = run_network(d)
    assert sym["summary"]["spreadC"] < 1e-9
    d["cooling"].update(mode="air", hWm2K=50, direction="x")
    pos = run_network(d)["frames"][-1]["tempC"]
    assert pos[0] < pos[2]
    d["cooling"]["direction"] = "-x"
    neg = run_network(d)["frames"][-1]["tempC"]
    assert pos[:2] == pytest.approx(neg[2:])
    assert pos[2:] == pytest.approx(neg[:2])


def test_time_refinement():
    d = synthetic()
    d["scenario"].update(maxStepS=2, sampleS=30)
    a = run_network(d)
    d["scenario"]["maxStepS"] = .25
    b = run_network(d)
    assert abs(a["summary"]["peakC"] - b["summary"]["peakC"]) < .005
    assert a["summary"]["deliveredWh"] == pytest.approx(b["summary"]["deliveredWh"], rel=1e-10)


def test_mode_specific_limits_and_project_ceiling():
    d = synthetic()
    d["scenario"].update(ambientC=48, initialC=48)
    assert run_network(d)["status"] == "succeeded"  # discharge rating extends to 60 °C
    d["scenario"]["steps"][0]["kind"] = "charge"
    blocked = run_network(d)
    assert blocked["status"] == "terminated-by-limit"
    assert blocked["frames"][0]["bms"] == "cutoff" and blocked["summary"]["durationS"] == 0
    assert "charge" in blocked["reason"]
    d["scenario"].update(ambientC=25, initialC=42)
    d["limits"]["peakC"] = 40
    assert "40" in run_network(d)["reason"]


def test_thermal_current_envelope_hysteresis_and_recovery():
    d = synthetic()
    c = Circuit(d)
    point = c.point(np.array([.5, .5]))
    p = Protection(d)
    def evaluate(temperature):
        return p.evaluate("charge", -16., np.full(2, temperature), 25., c, point, 16)[:2]
    assert evaluate(43)[0] == pytest.approx(-16 * 2/3)
    assert evaluate(41.5)[1] == "derating"  # exit margin 4 °C
    assert evaluate(40.5)[1] == "warning"
    assert evaluate(39.5)[1] == "warning"  # exit margin 6 °C
    assert evaluate(38.5)[1] == "recovery"
    assert evaluate(38.5)[1] == "normal"


def test_voltage_cutoff_and_infeasible_power_stay_visible():
    d = synthetic()
    d["cell"]["minV"] = 3.78
    r = run_network(d)
    assert r["status"] == "terminated-by-limit" and r["frames"][-1]["currentA"] == 0
    assert r["events"][-3]["kind"] == "cutoff"
    d["scenario"]["steps"] = [{"kind": "power", "durationS": 10, "powerW": 1e5}]
    r = run_network(d)
    assert r["status"] == "failed" and "maximum" in r["reason"]
    assert r["summary"]["deliveredWh"] == 0


def test_csv_and_pulses_split_non_grid_discontinuities():
    d = synthetic()
    d["scenario"].update(maxStepS=10, sampleS=30, repeats=2, steps=[
        {"kind": "csv", "durationS": 12, "points": [[0, 0], [3, 4], [8, 0]], "quantity": "currentA"},
        {"kind": "pulse", "durationS": 11, "periodS": 4, "duty": .25, "rateC": 1},
    ])
    r = run_network(d)
    assert r["summary"]["durationS"] == pytest.approx(46)
    assert r["summary"]["deliveredWh"] == pytest.approx(3.7 * 4 * 16 / 3600)
    edge = [f["currentA"] for f in r["frames"] if abs(f["t"] - 3) < 1e-8]
    assert edge == pytest.approx([0, 4])
    assert any(e["kind"] == "load-change" for e in r["events"])


def test_variation_deterministic_and_mapping_survives_reorder():
    d = synthetic(2, 3)
    d["scenario"]["variationPct"] = 5
    a = run_network(d)
    again = run_network(d)
    assert a == again
    by_id = dict(zip(a["cellIds"], a["frames"][-1]["cellA"]))
    assert max(by_id.values()) > min(by_id.values())
    d["cells"].reverse()
    b = run_network(d)
    for cell_id, amps in zip(b["cellIds"], b["frames"][-1]["cellA"]):
        assert amps == pytest.approx(by_id[cell_id], abs=1e-7)
    assert a["summary"]["ageingIndex"] >= 1


def test_cancelled_computation_and_measured_progress():
    d = synthetic()
    updates = []
    r = run_network(d, progress=updates.append, cancelled=lambda: bool(updates and updates[-1] >= 30))
    assert r["status"] == "cancelled" and 30 <= r["summary"]["durationS"] < 180
    assert updates[-1] == r["summary"]["durationS"]


@pytest.mark.parametrize("name,count", [("baseline",117), ("option-a",117), ("option-b",195)])
def test_proposal_presets_terminate_cc_cv_with_real_outputs(name, count):
    d = preset(name)
    r = run_network(d)
    assert len(r["cellIds"]) == count
    assert r["status"] == "succeeded"
    assert [e["kind"] for e in r["events"]].count("cc-cv") == 1
    assert 0 < r["summary"]["acceptedWh"] and r["summary"]["chargeMin"] == pytest.approx(r["summary"]["durationS"]/60)
    assert r["summary"]["peakC"] == pytest.approx(max(f["maxC"] for f in r["frames"]))
    assert r["frames"][-1]["cellV"][0] == pytest.approx(d["cell"]["maxV"], abs=1e-6)
    assert 0 <= -r["frames"][-1]["requestedA"] <= .05 * d["parallel"] * d["cell"]["capacityAh"] + 1e-6
    json.dumps(r, allow_nan=False)


def test_fan_failure_exact_time_and_changed_charge_trajectory():
    air = preset("option-a")
    healthy = run_network(air)
    air["scenario"]["fanFailureS"] = 911.25
    failed = run_network(air)
    assert any(e["kind"] == "cooling-failure" and e["t"] == pytest.approx(911.25) for e in failed["events"])
    assert failed["summary"]["auxWh"] == pytest.approx(air["cooling"]["fanW"] * 911.25/3600)
    assert failed["summary"]["chargeMin"] > healthy["summary"]["chargeMin"]
    assert failed["summary"]["lossWh"] != pytest.approx(healthy["summary"]["lossWh"])


def test_probe_switch_changes_only_observation_and_thermal_contacts_recompile():
    d = preset()
    d["scenario"]["steps"] = [{"kind":"discharge", "durationS": 180, "rateC":1}]
    a = run_network(d)
    d["sensors"][0]["cellId"] = d["sensors"][1]["cellId"]
    b = run_network(d)
    assert a["summary"] == b["summary"]
    f = b["frames"][-1]
    assert f["probesC"]["edge"] == f["probesC"]["centre"]
    base = ThermalNetwork(d)
    d["cells"][0]["positionM"][1] += .025
    assert ThermalNetwork(d).edges != base.edges


def test_heat_balance_closes_and_matches_recorded_temperatures():
    d = preset()
    r = run_network(d)
    s, hb = r["summary"], r["summary"]["heatBalance"]
    assert hb["generatedWh"] == pytest.approx(s["lossWh"] + hb["solarWh"])
    assert hb["generatedWh"] == pytest.approx(hb["cellsWh"] + hb["enclosureWh"] + hb["removedWh"])
    last = r["frames"][-1]
    assert last["t"] == pytest.approx(s["durationS"])
    stored = sum(d["cell"]["massKg"] * d["cell"]["cpJkgK"] * (t - d["scenario"]["initialC"]) for t in last["tempC"]) / 3600
    assert hb["cellsWh"] == pytest.approx(stored, rel=1e-6, abs=1e-6)
    assert hb["removedWh"] > 0  # passive module at a fixed 35 °C ambient sheds heat
    # With no convection to the surroundings, every watt-hour of heat stays in the module.
    sealed = preset()
    sealed["cooling"]["hWm2K"] = 0
    sealed["scenario"]["steps"] = sealed["scenario"]["steps"][:1]
    sealed["scenario"]["steps"][0]["durationS"] = 600
    hb = run_network(sealed)["summary"]["heatBalance"]
    assert hb["generatedWh"] > 1
    assert hb["removedWh"] == pytest.approx(0, abs=1e-9 + 1e-9 * hb["generatedWh"])
