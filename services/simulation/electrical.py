"""Balanced series-of-parallel Rint network. Positive current discharges the pack."""
from dataclasses import dataclass

import numpy as np


@dataclass
class OperatingPoint:
    ocv: np.ndarray
    group_emf: np.ndarray
    offset_a: np.ndarray


class Circuit:
    def __init__(self, design):
        cell = design["cell"]
        instances = design["cells"]
        self.ids = [item["id"] for item in instances]
        self.groups = np.array([item["group"] for item in instances], dtype=int)
        self.series = design["series"]
        self.parallel = design["parallel"]
        if len(set(self.ids)) != len(instances) or len(instances) != self.series * self.parallel:
            raise ValueError("Unique cell IDs and exactly series × parallel instances are required.")
        if any(item["polarity"] != 1 for item in instances):
            raise ValueError("The balanced network cannot compile a reversed cell.")
        if np.any(self.groups < 0) or np.any(self.groups >= self.series):
            raise ValueError("A cell refers to an absent series group.")
        if np.any(np.bincount(self.groups, minlength=self.series) != self.parallel):
            raise ValueError("Every series group must contain the stated parallel cell count.")
        # Assign random draws in canonical ID order so scene reordering cannot change the sample.
        variation = design["scenario"]["variationPct"] / 100
        if not 0 <= variation < 1:
            raise ValueError("Cell variation must be between zero and 100 percent, exclusive of 100.")
        generator = np.random.default_rng(design["scenario"]["seed"])
        order = np.argsort(self.ids)
        factors = np.empty((len(instances), 2))
        factors[order] = generator.uniform(1 - variation, 1 + variation, factors.shape)
        self.r = cell["resistanceOhm"] * factors[:, 0]
        self.capacity = cell["capacityAh"] * factors[:, 1]
        self.rated_ah = cell["capacityAh"] * self.parallel
        self.max_charge = cell["maxChargeA"]
        self.max_discharge = cell["maxDischargeA"]
        self.min_v = cell["minV"]
        self.max_v = cell["maxV"]
        self.table = np.array(cell["ocv"], dtype=float)
        if (np.any(self.r <= 0) or np.any(self.capacity <= 0) or
                self.table.shape[1] != 2 or not np.isfinite(self.table).all() or
                np.any(np.diff(self.table[:, 0]) <= 0) or np.any(np.diff(self.table[:, 1]) < 0) or
                self.table[0, 0] > 0 or self.table[-1, 0] < 1):
            raise ValueError("Positive resistance/capacity and an ordered OCV curve covering SOC 0–1 are required.")
        self.g = 1 / self.r
        conductance = np.bincount(self.groups, weights=self.g, minlength=self.series)
        self.group_r = 1 / conductance
        self.share = self.g * self.group_r[self.groups]
        self.pack_r = float(self.group_r.sum())

    def point(self, soc):
        ocv = np.interp(soc, self.table[:, 0], self.table[:, 1])
        emf = np.bincount(self.groups, weights=ocv * self.share, minlength=self.series)
        return OperatingPoint(ocv, emf, (ocv - emf[self.groups]) * self.g)

    def currents(self, point, pack_a):
        return point.offset_a + self.share * pack_a

    def group_voltages(self, point, pack_a):
        return point.group_emf - pack_a * self.group_r

    def safe_current_interval(self, point):
        # Each parallel cell experiences a different current if resistance or OCV differs.
        lower = np.max((-self.max_charge - point.offset_a) / self.share)
        upper = np.min((self.max_discharge - point.offset_a) / self.share)
        if lower > upper or lower > 1e-7 or upper < -1e-7:
            raise ValueError("Cell imbalance cannot satisfy branch-current limits at open circuit.")
        return float(lower), float(upper)

    def cv_request(self, point):
        # Enforce the first group's upper cell limit. This equals pack CV for a matched design.
        return min(0.0, float(np.max((point.group_emf - self.max_v) / self.group_r)))

    def power_request(self, point, watts):
        emf = float(point.group_emf.sum())
        discriminant = emf * emf - 4 * self.pack_r * watts
        if discriminant < 0:
            raise ValueError(f"Requested power {watts:g} W exceeds the Rint maximum of {emf**2/(4*self.pack_r):.2f} W.")
        # Low-current solution, rationalized to avoid cancellation near zero demand.
        return 2 * watts / (emf + np.sqrt(discriminant))
