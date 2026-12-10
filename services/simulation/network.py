"""Time integration and evidence export for the pack network."""
import math

import numpy as np

from .control import EPS, Protection, command
from .electrical import Circuit
from .thermal import ThermalNetwork

ENGINE_VERSION = "1.0.0"
K0 = 273.15


class Study:
    def __init__(self, design, progress, cancelled):
        self.design = design
        self.sc = design["scenario"]
        self.cell = design["cell"]
        self.cooling = design["cooling"]
        self.electrical = Circuit(design)
        self.thermal = ThermalNetwork(design)
        self.guard = Protection(design)
        self.progress = progress or (lambda t: None)
        self.cancelled = cancelled or (lambda: False)
        self.steps = self.sc["steps"] * self.sc["repeats"]
        self.horizon = sum(step["durationS"] for step in self.steps)
        self.dt_max = min(float(self.sc["maxStepS"]), 15.)
        self.sample_s = float(self.sc["sampleS"])
        self.n = len(self.electrical.ids)
        switches = sum(2 * math.ceil(step["durationS"] / step["periodS"]) if step["kind"] == "pulse"
                       else len(step["points"]) if step["kind"] == "csv" else 0 for step in self.steps)
        frame_budget = self.horizon / max(self.sample_s, 1e-9) + 2 * switches + 2 * len(self.steps)
        if (not self.steps or self.dt_max <= 0 or self.sample_s <= 0 or self.horizon <= 0 or
                self.horizon / self.dt_max > 300000 or
                frame_budget > 6000 or self.n * frame_budget > 1500000):
            raise ValueError("Study exceeds the time-step or result-size budget. Increase sample interval or shorten the protocol.")
        self.soc = np.full(self.n, self.sc["initialSoc"], dtype=float)
        self.temp_k = np.full(self.thermal.size, self.sc["initialC"] + K0, dtype=float)
        self.temp0_k = self.temp_k.copy()
        self.solar = 0.
        self.sensors = {s["id"]: self.electrical.ids.index(s["cellId"]) for s in design["sensors"]}
        self.t = 0.
        self.delivered = self.accepted = self.loss = self.aux = self.age_hours = 0.
        self.max_c = -math.inf
        self.max_spread = 0.
        self.peak_id = self.electrical.ids[0]
        self.peak_frame = self.spread_frame = None
        self.events, self.frames, self.step_summaries = [], [], []
        self.next_sample = 0.
        self.next_progress = 0.
        self.failure = False
        self.bms = ""
        self.status = "succeeded"
        self.criterion = None
        self.charge_start = None
        self.charge_min = None
        self.charger_cap = self.cell["maxChargeA"] * self.electrical.parallel
        self.iterations = 0
        self.last_frame = None

    def ambient(self, t):
        return self.sc["ambientC"] + self.sc["ambientRampC"] * min(1., t / self.horizon)

    def event(self, kind, message, index=None):
        event = {"t": round(self.t, 8), "kind": kind, "message": message}
        if index is not None:
            event["cellId"] = self.electrical.ids[index]
        self.events.append(event)

    def frame(self, point, req, amps, bms, step_idx):
        c = self.electrical
        temp = self.temp_k[:self.n] - K0
        branches = c.currents(point, amps)
        groups_v = c.group_voltages(point, amps)
        outlet = None
        exchange_w = None
        plate = self.thermal.plate
        plate_c = float(self.temp_k[plate] - K0) if plate is not None else None
        if self.thermal.mode == "liquid" and self.thermal.flow > 0 and not self.failure:
            exchange_w = float(self.thermal.running.inlet_g[plate] * (plate_c - self.cooling["inletC"]))
            outlet = self.cooling["inletC"] + exchange_w / (4180 * self.thermal.flow)
        return {"t": round(self.t, 8), "voltageV": float(groups_v.sum()), "currentA": float(amps),
                "requestedA": float(req), "soc": float(np.average(self.soc, weights=c.capacity)),
                "minC": float(temp.min()), "meanC": float(temp.mean()), "maxC": float(temp.max()),
                "heatW": float(np.dot(branches**2, c.r)), "deliveredWh": self.delivered,
                "acceptedWh": self.accepted, "auxWh": self.aux, "bms": bms, "step": step_idx,
                "tempC": temp.round(6).tolist(), "cellSoc": self.soc.round(8).tolist(),
                "cellV": groups_v[c.groups].round(8).tolist(), "cellA": branches.round(7).tolist(),
                "probesC": {k: float(temp[v]) for k, v in self.sensors.items()},
                "ambientC": self.ambient(self.t), "enclosureC": float(self.temp_k[self.thermal.shell] - K0),
                "plateC": plate_c, "coolantOutletC": outlet, "coolantHeatW": exchange_w}

    def record(self, frame):
        previous = self.frames[-1] if self.frames else None
        if previous and all(previous[k] == frame[k] for k in ("t", "step", "currentA", "requestedA", "bms")):
            self.frames[-1] = frame
        else:
            self.frames.append(frame)

    def observe(self, point, req, amps, bms, step_idx, force):
        temp = self.temp_k[:self.n] - K0
        hottest = int(np.argmax(temp))
        peak = float(temp[hottest])
        spread = peak - float(temp.min())
        is_peak = peak > self.max_c + 1e-10
        is_spread = spread > self.max_spread + 1e-10
        sampled = self.t + EPS >= self.next_sample
        if not (force or sampled or is_peak or is_spread):
            return
        frame = self.frame(point, req, amps, bms, step_idx)
        if force or sampled:
            self.record(frame)
        if is_peak:
            self.max_c, self.peak_id, self.peak_frame = peak, self.electrical.ids[hottest], frame
        if is_spread:
            self.max_spread, self.spread_frame = spread, frame
        self.last_frame = frame
        if sampled:
            while self.next_sample <= self.t + EPS:
                self.next_sample += self.sample_s

    def update_failure(self):
        trip = self.sc["fanFailureS"]
        if (trip is not None and self.t >= trip - EPS and not self.failure and
                self.thermal.mode in ("air", "liquid")):
            self.failure = True
            label = "Fan stopped. Natural-convection boundary is active." if self.thermal.mode == "air" else "Pump stopped. Plate remains finite, with zero through-flow."
            self.event("cooling-failure", label)
            return True
        return False

    def advance(self, point, amps, dt, slopes, limits):
        network = self.thermal.failed if self.failure else self.thermal.running
        c = self.electrical
        branches = c.currents(point, amps)
        q = branches**2 * c.r
        watts = np.zeros(self.thermal.size)
        watts[:self.n] = q
        watts[self.thermal.shell] = self.sc["solarW"]
        inlet = self.cooling["inletC"] + K0
        def temperature_at(delta):
            return network.advance(self.temp_k, delta, watts, self.ambient(self.t + delta / 2) + K0, inlet)

        def crossed(temperatures):
            cells_k = temperatures[:self.n]
            return (np.max(cells_k) >= upper + K0 or
                    (lower is not None and np.min(cells_k) < lower + K0 - EPS))

        upper = min(self.guard.project_max, limits[1]) if limits else self.guard.project_max
        lower = limits[0] if limits else None
        next_temp = temperature_at(dt)
        # Localize a thermal trip to a substep, including a forced heat input.
        if crossed(next_temp) and not crossed(self.temp_k):
            lo, hi = 0., dt
            for _ in range(23):
                mid = (lo + hi) * .5
                if crossed(temperature_at(mid)):
                    hi = mid
                else:
                    lo = mid
            dt = hi
            next_temp = temperature_at(dt)
        next_soc = self.soc + slopes * dt
        if (not np.isfinite(next_temp).all() or min(next_temp) <= 0 or
                not np.isfinite(next_soc).all() or np.any(next_soc < -2*EPS) or np.any(next_soc > 1 + 2*EPS)):
            raise FloatingPointError("Integration left the finite temperature/SOC model domain.")
        v0 = c.group_voltages(point, amps).sum()
        v1 = c.group_voltages(c.point(next_soc), amps).sum()
        wh = float((v0 + v1) * amps * dt / 7200)
        self.delivered += max(0., wh)
        self.accepted += max(0., -wh)
        self.loss += float(q.sum() * dt / 3600)
        self.solar += float(self.sc["solarW"] * dt / 3600)
        if self.thermal.mode in ("air", "liquid") and not self.failure:
            self.aux += self.cooling["fanW"] * dt / 3600
        # Normalized equivalent exposure, averaged over cells and time (temperature only).
        a0 = np.exp2((self.temp_k[:self.n] - K0 - 25) / 10)
        a1 = np.exp2((next_temp[:self.n] - K0 - 25) / 10)
        self.age_hours += float((a0 + a1).mean() * dt / 7200)
        self.temp_k, self.soc = next_temp, np.clip(next_soc, 0., 1.)
        self.t += dt

    def run_step(self, step, index):
        c = self.electrical
        start = self.t
        kind = step["kind"]
        if kind == "charge":
            self.charger_cap = min(step["rateC"] * c.rated_ah, self.cell["maxChargeA"] * c.parallel)
        if kind in ("charge", "cv") and self.charge_start is None:
            self.charge_start = self.t
            self.charge_min = None
        if kind not in ("charge", "cv"):
            self.charge_start = None
        next_cv = index + 1 < len(self.steps) and self.steps[index + 1]["kind"] == "cv"
        self.event("step", f"Step {index + 1}: {kind}.")
        first = True
        input_change = False
        while True:
            self.iterations += 1
            if self.iterations > 350000:
                raise ValueError("Internal step budget exceeded. Reduce pulse and schedule density.")
            failure_changed = self.update_failure()
            elapsed = self.t - start
            remaining = step["durationS"] - elapsed
            point = c.point(self.soc)
            request = command(step, elapsed, c, point)
            temp = self.temp_k[:self.n] - K0
            amps, state, reason, cell = self.guard.evaluate(kind, request.amps, temp, self.ambient(self.t), c, point, self.charger_cap)
            group_v = c.group_voltages(point, amps)
            high = float(group_v.max())
            low = float(group_v.min())
            is_charge = kind in ("charge", "cv")
            if self.cancelled():
                self.status, self.criterion = "cancelled", "Cancelled by the operator."
            # A CC step may intentionally hit its voltage ceiling and hand over to CV.
            if state != "cutoff" and amps > EPS and (low <= c.min_v + EPS or self.soc.min() <= EPS):
                state, reason = "cutoff", f"Discharge stopped at cell voltage {low:.4f} V or minimum SOC {self.soc.min():.4f}."
                cell = int(np.argmin(self.soc)) if self.soc.min() <= EPS else int(np.flatnonzero(c.groups == np.argmin(group_v))[0])
            if state != "cutoff" and amps < -EPS and high >= c.max_v - EPS and kind != "cv" and not (kind == "charge" and next_cv):
                state, reason = "cutoff", f"Cell upper-voltage limit {c.max_v:.4f} V reached during {kind}."
                cell = int(np.flatnonzero(c.groups == np.argmax(group_v))[0])
            if state != "cutoff" and np.any((self.soc >= 1 - EPS) & (c.currents(point, amps) < -EPS)) and not (is_charge and np.min(self.soc) >= self.sc["targetSoc"] - EPS):
                state, reason, cell = "cutoff", "A branch reached its upper SOC bound before the module charge criterion.", int(np.argmax(self.soc))
            if state == "cutoff":
                amps = 0.
                self.status, self.criterion = "terminated-by-limit", reason
            changed = state != self.bms
            if changed:
                self.event(state, reason, cell)
                self.bms = state
            if input_change and remaining > EPS:
                self.event("load-change", f"Requested current is now {request.amps:.3f} A.")
            self.observe(point, request.amps, amps, state, index, first or input_change or failure_changed or changed or remaining <= EPS or self.criterion is not None)
            first = False
            if self.t + EPS >= self.next_progress:
                self.progress(self.t)
                self.next_progress = self.t + max(10., self.sample_s)
            if self.criterion:
                return self.criterion
            if is_charge and self.soc.min() >= self.sc["targetSoc"] - EPS:
                self.charge_min = (self.t - self.charge_start) / 60
                self.observe(point, request.amps, amps, state, index, True)
                return f"All cells reached {self.sc['targetSoc']*100:g}% target SOC."
            if kind == "charge" and next_cv and high >= c.max_v - EPS:
                self.observe(point, request.amps, amps, state, index, True)
                self.event("cc-cv", f"Highest group reached {c.max_v:.3f} V. Switched from constant current to voltage hold.")
                return "Upper cell voltage reached; switch to CV."
            if kind == "cv" and abs(request.amps) <= c.rated_ah * step.get("cutoffC", .05) + EPS:
                self.charge_min = (self.t - self.charge_start) / 60
                self.observe(point, request.amps, amps, state, index, True)
                return f"CV taper reached {step.get('cutoffC', .05):g} C."
            if remaining <= EPS:
                if kind == "cv":
                    self.status = "terminated-by-limit"
                    self.criterion = "CV time budget expired before the taper or target SOC was reached."
                    return self.criterion
                return "Programmed step duration completed."
            dt = min(self.dt_max, self.next_sample - self.t, remaining, request.next_change_s)
            failure = self.sc["fanFailureS"]
            if failure is not None and failure > self.t + EPS:
                dt = min(dt, failure - self.t)
            slopes = -c.currents(point, amps) / (3600 * c.capacity)
            moving_up = slopes > 1e-13
            moving_down = slopes < -1e-13
            if np.any(moving_up):
                dt = min(dt, float(np.min((1 - self.soc[moving_up]) / slopes[moving_up])))
            if np.any(moving_down):
                dt = min(dt, float(np.min(-self.soc[moving_down] / slopes[moving_down])))
            if is_charge and np.all(moving_up):
                time_to_target = np.max((self.sc["targetSoc"] - self.soc) / slopes)
                if time_to_target > EPS:
                    dt = min(dt, float(time_to_target))
            if dt <= 1e-10:
                self.status, self.criterion = "terminated-by-limit", "Branch SOC or integration boundary reached."
                return self.criterion
            # Localize voltage crossings, rather than admitting a full over-limit timestep.
            next_soc = self.soc + dt * slopes
            next_v = c.group_voltages(c.point(next_soc), amps)
            crossing_v = ((amps > EPS and low > c.min_v + EPS and next_v.min() < c.min_v) or
                          (amps < -EPS and kind != "cv" and high < c.max_v - EPS and next_v.max() > c.max_v))
            if crossing_v:
                lo, hi = 0., dt
                for _ in range(26):
                    mid = (lo + hi) * .5
                    mid_v = c.group_voltages(c.point(self.soc + mid * slopes), amps)
                    if mid_v.min() <= c.min_v or mid_v.max() >= c.max_v:
                        hi = mid
                    else:
                        lo = mid
                dt = hi
                next_soc = self.soc + dt * slopes
            before = self.t
            limits, _ = self.guard.limits(kind, request.amps)
            self.advance(point, amps, dt, slopes, limits)
            input_change = abs(request.next_change_s - (self.t - before)) < EPS
            if input_change:
                self.record(self.frame(c.point(self.soc), request.amps, amps, state, index))

    def finish(self):
        for i, step in enumerate(self.steps):
            start = self.t
            try:
                why = self.run_step(step, i)
            except (ValueError, FloatingPointError) as exc:
                self.status, self.criterion = "failed", str(exc)
                self.event("failed", self.criterion)
                if not self.frames:
                    point = self.electrical.point(self.soc)
                    self.observe(point, 0., 0., "cutoff", i, True)
                why = self.criterion
            self.step_summaries.append({"step": i, "kind": step["kind"], "startS": start, "endS": self.t, "reason": why})
            self.event("step-end", why)
            if self.criterion:
                break
        reason = self.criterion or self.step_summaries[-1]["reason"]
        self.event("end", reason)
        self.progress(self.t)
        existing = {(f["t"], f["step"]) for f in self.frames}
        for extreme in (self.peak_frame, self.spread_frame):
            if extreme is not None and (extreme["t"], extreme["step"]) not in existing:
                self.frames.append(extreme)
                existing.add((extreme["t"], extreme["step"]))
        self.frames.sort(key=lambda f: (f["t"], f["step"]))
        initial_age = float(np.exp2((self.sc["initialC"] - 25) / 10))
        assumptions = [
            "Balanced series chain of ideal parallel busbars. Rint and OCV are fixed with respect to temperature; OCV varies with SOC.",
            "One thermal state per cell and one enclosure node. Probes sample attached cells. The controller observes every modelled cell and the ambient.",
            "Illustrative air shielding, local gap conduction and floor mounting paths use actual cell geometry. Heat-transfer coefficients and material properties require calibration.",
            "Constant heat capacity; entropic heat and electrical interconnect loss omitted. SolarW is total absorbed enclosure power.",
            "The temperature-acceleration index is the time/cell mean of 2^((T - 25 °C)/10 °C). It does not predict remaining life.",
            "CV holds the highest group at the cell upper-voltage bound, subject to charger and BMS current limits.",
        ]
        warnings = ["Physical validation is pending. Recorded limits are engineering screens."]
        if self.sc["variationPct"]:
            warnings.append(f"Seed {self.sc['seed']}: independent uniform ±{self.sc['variationPct']:g}% cell resistance and capacity. No measured lot distribution.")
        if self.cooling["mode"] == "liquid" and self.thermal.flow == 0:
            warnings.append("Zero flow: the plate stores heat with no advective heat removal or defined outlet temperature.")
        return {"schemaVersion": 1, "engine": "network", "version": ENGINE_VERSION,
                "model": "Rint parallel branches + implicit thermal network", "status": self.status,
                "reason": reason, "cellIds": self.electrical.ids, "frames": self.frames, "events": self.events,
                "summary": {"durationS": self.t, "peakC": self.max_c, "spreadC": self.max_spread,
                            "deliveredWh": self.delivered, "acceptedWh": self.accepted, "lossWh": self.loss,
                            "auxWh": self.aux, "chargeMin": self.charge_min,
                            "ageingIndex": self.age_hours * 3600 / self.t if self.t else initial_age,
                            "peakCellId": self.peak_id, "heatBalance": _heat_balance(self)},
                "assumptions": assumptions, "warnings": warnings, "stepSummaries": self.step_summaries,
                "settings": {"maxStepS": self.dt_max, "sampleS": self.sample_s, "thermalMethod": "backward Euler",
                             "ambientRampHorizonS": self.horizon, "seed": self.sc["seed"], "variationPct": self.sc["variationPct"]},
                "modelGraph": {"branches": self.n, "thermalNodes": self.thermal.size,
                               "thermalInterfaces": self.thermal.edges, "packResistanceOhm": self.electrical.pack_r},
                "parameterSource": self.cell["source"], "parameterProvenance": self.cell["provenance"]}


def _heat_balance(study):
    # Where the generated heat ended up. Stored heat is each thermal node's capacity times its
    # temperature rise over the run; backward Euler conserves energy exactly, so the remainder
    # is the heat that left through the ambient and coolant boundaries (negative if it entered).
    caps = study.thermal.running.capacities
    rise = study.temp_k - study.temp0_k
    cells = float(caps[:study.n] @ rise[:study.n] / 3600)
    enclosure = float(caps[study.n:] @ rise[study.n:] / 3600)
    generated = study.loss + study.solar
    return {"generatedWh": generated, "solarWh": study.solar, "cellsWh": cells,
            "enclosureWh": enclosure, "removedWh": generated - cells - enclosure}


def run_network(design, progress=None, cancelled=None):
    return Study(design, progress, cancelled).finish()
