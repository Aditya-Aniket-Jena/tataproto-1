"""Bounded protocol steps and charge/discharge-specific protection."""
from dataclasses import dataclass

import numpy as np

EPS = 1e-7


@dataclass
class Request:
    amps: float
    next_change_s: float = float("inf")


def command(step, elapsed, circuit, point):
    kind = step["kind"]
    rate = step.get("rateC", 1.0) * circuit.rated_ah
    if kind == "charge":
        return Request(-rate)
    if kind == "cv":
        return Request(circuit.cv_request(point))
    if kind == "discharge":
        return Request(rate)
    if kind == "rest":
        return Request(0.)
    if kind == "power":
        return Request(circuit.power_request(point, step["powerW"]))
    if kind == "pulse":
        period = step["periodS"]
        width = period * step["duty"]
        phase = elapsed % period
        if period - phase <= EPS:
            phase = 0.
        if phase < width - EPS:
            return Request(rate, width - phase)
        return Request(0., period - phase)
    if kind == "csv":
        # Explicitly zero-order hold. Last value extends to the specified step end.
        points = step["points"]
        index = int(np.searchsorted([p[0] for p in points], elapsed + EPS, side="right")) - 1
        if index < 0:
            raise ValueError("The first CSV sample must be at 0 s.")
        value = points[index][1]
        next_change = points[index + 1][0] - elapsed if index + 1 < len(points) else float("inf")
        amps = circuit.power_request(point, value) if step.get("quantity") == "powerW" else value
        return Request(amps, next_change)
    raise ValueError(f"Unsupported protocol kind {kind!r}.")


class Protection:
    def __init__(self, design):
        self.cell = design["cell"]
        self.project_max = design["limits"]["peakC"]
        self.zone = "normal"

    def limits(self, kind, amps):
        if kind in ("charge", "cv") or amps < -EPS:
            return self.cell["chargeTempC"], "charge"
        if amps > EPS:
            return self.cell["dischargeTempC"], "discharge"
        return None, "rest"

    def evaluate(self, kind, amps, temps, ambient, circuit, point, charger_cap):
        limits, mode = self.limits(kind, amps)
        hot = int(np.argmax(temps))
        cold = int(np.argmin(temps))
        upper = self.project_max
        if limits:
            if ambient < limits[0] - EPS or ambient > limits[1] + EPS:
                return 0., "cutoff", f"Ambient {ambient:.2f} °C is outside the {mode} range {limits[0]:g}–{limits[1]:g} °C.", None
            upper = min(upper, limits[1])
            if temps[cold] < limits[0] - EPS:
                return 0., "cutoff", f"Cell temperature {temps[cold]:.2f} °C is below the {mode} minimum {limits[0]:g} °C.", cold
        margin = upper - temps[hot]
        if margin <= EPS:
            return 0., "cutoff", f"Cell temperature {temps[hot]:.2f} °C reached the applicable {mode} ceiling {upper:g} °C.", hot
        # Low-temperature charging derates near the lower bound, provided some current is allowed.
        if limits:
            lower_margin = temps[cold] - limits[0]
            margin = min(margin, max(0., lower_margin))
        previous = self.zone
        if margin < 3 or (previous == "derating" and margin < 4):
            self.zone = "derating"
        elif margin < 5 or (previous in ("warning", "derating") and margin < 6):
            self.zone = "warning"
        else:
            self.zone = "normal"
        lower, upper_a = circuit.safe_current_interval(point)
        if kind == "cv":
            lower = max(lower, -charger_cap)
        factor = max(.10, min(1., margin / 3)) if self.zone == "derating" else 1.
        # Thermal envelope scales the allowed branch/charger current, not an arbitrary multiple
        # of CV demand: CV can still maintain its setpoint once its taper lies below this limit.
        if self.zone == "derating":
            limited = float(np.clip(amps, lower * factor, upper_a * factor))
        else:
            limited = float(np.clip(amps, lower, upper_a))
        if abs(limited - amps) > 1e-6:
            return limited, "derating", f"Command {amps:.2f} A limited to {limited:.2f} A by current or thermal bounds.", None
        if self.zone != "normal":
            return limited, self.zone, f"Temperature margin {margin:.2f} °C under {mode} limits.", None
        if previous in ("derating", "warning"):
            return limited, "recovery", "Temperature returned through the hysteresis band.", None
        return limited, "normal", "Within mode-specific operating limits.", None
