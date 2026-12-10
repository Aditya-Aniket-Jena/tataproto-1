"""Real Chen2020 single-cell electrochemical reference experiment."""
import os

import numpy as np


REFERENCE_ID = "LG-M50-Chen2020"
SEQUENCE = (
    "Charge at 0.5C for 600 seconds or until 4.2 V",
    "Rest for 300 seconds",
    "Discharge at 0.5C for 600 seconds or until 2.5 V",
    "Rest for 300 seconds",
)


def solve_reference(design, progress=None, cancelled=None):
    os.environ.setdefault("PYBAMM_DISABLE_TELEMETRY", "true")
    import pybamm

    def check_cancel():
        if cancelled and cancelled():
            raise InterruptedError("Reference-cell study was cancelled.")

    class Callbacks(pybamm.callbacks.Callback):
        def on_step_start(self, logs):
            check_cancel()

        def on_step_end(self, logs):
            if progress and "experiment time" in logs:
                progress(float(logs["experiment time"]))

    check_cancel()
    sc = design["scenario"]
    params = pybamm.ParameterValues("Chen2020")
    params.update({"Ambient temperature [K]": sc["ambientC"] + 273.15,
                   "Initial temperature [K]": sc["initialC"] + 273.15})
    capacity_ah = float(params["Nominal cell capacity [A.h]"])
    period = max(1., min(30., float(sc["sampleS"])))
    model = pybamm.lithium_ion.SPM(options={"thermal": "lumped"})
    experiment = pybamm.Experiment([SEQUENCE], period=f"{period} seconds")
    solver = pybamm.IDAKLUSolver(rtol=1e-6, atol=1e-8)
    sim = pybamm.Simulation(model, parameter_values=params, experiment=experiment, solver=solver)
    solution = sim.solve(initial_soc=sc["initialSoc"], calc_esoh=False, callbacks=Callbacks())
    check_cancel()
    frames, events, summaries = [], [], []
    delivered = accepted = ohmic_loss = age_hours = 0.
    peak_c = -float("inf")
    status = "succeeded"
    quantity_names = {
        "v": "Terminal voltage [V]", "i": "Current [A]", "q": "Discharge capacity [A.h]",
        "T": "Volume-averaged cell temperature [K]", "heat": "Total heating [W]",
        "ohmic": "Ohmic heating [W]", "reaction": "Irreversible electrochemical heating [W]",
    }
    actual_steps = solution.cycles[0].steps if solution.cycles else []
    for idx, segment in enumerate(actual_steps):
        if isinstance(segment, pybamm.EmptySolution):
            events.append({"t": frames[-1]["t"] if frames else 0., "kind": "skipped", "message": f"Infeasible reference step: {SEQUENCE[idx]}."})
            status = "terminated-by-limit"
            continue
        times = np.asarray(segment.t)
        values = {name: np.asarray(segment[key](times)).reshape(-1) for name, key in quantity_names.items()}
        if not all(np.isfinite(field).all() for field in [times, *values.values()]):
            raise ValueError("PyBaMM reference solve returned nonfinite output.")
        temp_c = values["T"] - 273.15
        power_w = values["v"] * values["i"]
        loss_w = values["ohmic"] + values["reaction"]
        age = np.exp2((temp_c - 25) / 10)
        events.append({"t": float(times[0]), "kind": "step", "message": SEQUENCE[idx]})
        for j, t in enumerate(times):
            if j:
                dt = times[j] - times[j - 1]
                # Separate quadratures within each step avoid integrating across current jumps.
                delivered += float((max(0., power_w[j - 1]) + max(0., power_w[j])) * dt / 7200)
                accepted += float((max(0., -power_w[j - 1]) + max(0., -power_w[j])) * dt / 7200)
                ohmic_loss += float((loss_w[j - 1] + loss_w[j]) * dt / 7200)
                age_hours += float((age[j - 1] + age[j]) * dt / 7200)
            soc = float(sc["initialSoc"] - values["q"][j] / capacity_ah)
            tc, v, amps = float(temp_c[j]), float(values["v"][j]), float(values["i"][j])
            peak_c = max(peak_c, tc)
            frames.append({"t": float(t), "voltageV": v, "currentA": amps, "requestedA": amps, "soc": soc,
                           "minC": tc, "meanC": tc, "maxC": tc, "heatW": float(values["heat"][j]),
                           "deliveredWh": delivered, "acceptedWh": accepted, "auxWh": 0., "bms": "reference",
                           "step": idx, "tempC": [tc], "cellSoc": [soc], "cellV": [v], "cellA": [amps],
                           "probesC": {}, "ambientC": sc["ambientC"], "dischargeCapacityAh": float(values["q"][j])})
        why = str(segment.termination)
        events.append({"t": float(times[-1]), "kind": "step-end", "message": f"PyBaMM termination: {why}."})
        summaries.append({"step": idx, "kind": SEQUENCE[idx], "startS": float(times[0]), "endS": float(times[-1]), "reason": why})
    if not frames:
        raise ValueError("PyBaMM reference experiment produced no completed time interval.")
    if len(actual_steps) != len(SEQUENCE):
        status = "terminated-by-limit"
    duration = frames[-1]["t"]
    reason = ("Completed reference charge, rest, discharge and rest." if status == "succeeded"
              else f"Reference protocol ended or skipped a step: {solution.termination}.")
    events.append({"t": duration, "kind": "end", "message": reason})
    if progress:
        progress(duration)
    return {"schemaVersion": 1, "engine": "pybamm", "version": pybamm.__version__, "model": "PyBaMM SPM · Chen2020 · LG M50 · lumped thermal",
            "status": status, "reason": reason, "cellIds": [REFERENCE_ID], "frames": frames, "events": events,
            "summary": {"durationS": duration, "peakC": peak_c, "spreadC": 0., "deliveredWh": delivered,
                        "acceptedWh": accepted, "lossWh": ohmic_loss, "auxWh": 0., "chargeMin": None,
                        "ageingIndex": age_hours * 3600 / duration if duration else float(age[0]), "peakCellId": REFERENCE_ID},
            "assumptions": [
                "One LG M50 cell with the bundled Chen2020 parameter set and lumped thermal model.",
                "Fixed reference protocol uses 0.5C charge, rest, 0.5C discharge and rest. Initial SOC, initial temperature and constant ambient come from the selected project.",
                "SOC is capacity-derived from initial SOC minus integrated discharge capacity divided by the set's nominal 5 Ah. Temperature is a single volume average.",
                "Loss integrates modelled ohmic and irreversible electrochemical heating. Total heat uses the PyBaMM total heating variable in watts.",
            ],
            "warnings": ["Single-cell experiment. The module cooling layout, pack BMS and module comparison do not apply."],
            "settings": {"parameterSet": "Chen2020", "cellIdentity": "LG M50", "cellCapacityAh": capacity_ah,
                         "solver": "IDAKLU", "rtol": 1e-6, "atol": 1e-8, "sampleS": period,
                         "initialSoc": sc["initialSoc"], "initialC": sc["initialC"], "ambientC": sc["ambientC"],
                         "protocol": list(SEQUENCE), "thermal": "lumped"},
            "stepSummaries": summaries, "parameterSource": "https://doi.org/10.1149/1945-7111/ab9050"}
