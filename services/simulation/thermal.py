"""Geometry-derived reduced-order thermal graph; scipy sparse implicit Euler."""
from functools import lru_cache
from math import exp, pi

import numpy as np
from scipy.sparse import coo_matrix, diags
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation


def coolant_conductance(flow, ua, heat_capacity=4180.0):
    if flow < 0 or ua < 0:
        raise ValueError("Coolant flow and heat exchanger conductance must be non-negative.")
    capacity_rate = flow * heat_capacity
    return capacity_rate * (-np.expm1(-ua / capacity_rate)) if capacity_rate else 0.0


class ThermalSystem:
    """Internal links cancel pairwise; external links are to prescribed temperature reservoirs."""
    def __init__(self, capacities, edges, ambient_g, inlet_g):
        self.capacities = np.asarray(capacities, dtype=float)
        self.ambient_g = np.asarray(ambient_g, dtype=float)
        self.inlet_g = np.asarray(inlet_g, dtype=float)
        size = len(self.capacities)
        if np.any(self.capacities <= 0) or np.any(self.ambient_g < 0) or np.any(self.inlet_g < 0):
            raise ValueError("Invalid node capacity or boundary conductance.")
        diagonal = (self.ambient_g + self.inlet_g).copy()
        row, col, values = [], [], []
        for i, j, g in edges:
            if g < 0:
                raise ValueError("Thermal conductance must be non-negative.")
            diagonal[i] += g
            diagonal[j] += g
            row.extend((i, j))
            col.extend((j, i))
            values.extend((-g, -g))
        self.operator = (diags(diagonal, format="csc") +
                         coo_matrix((values, (row, col)), shape=(size, size)).tocsc())
        # A per-network, bounded cache avoids retaining matrices past completion of a study.
        self.factor = lru_cache(maxsize=12)(self._factor)

    def _factor(self, dt):
        return splu(diags(self.capacities, format="csc") + dt * self.operator)

    def advance(self, temperatures_k, dt, watts, ambient_k, inlet_k):
        driving_w = watts + self.ambient_g * ambient_k + self.inlet_g * inlet_k
        return self.factor(dt).solve(self.capacities * temperatures_k + dt * driving_w)


def _geometry(design):
    cell = design["cell"]
    instances = design["cells"]
    size = np.array(cell["sizeM"])
    centres = np.array([item["positionM"] for item in instances], dtype=float)
    rotations = Rotation.from_euler("XYZ", [item["rotationDeg"] for item in instances], degrees=True).as_matrix()
    dimensions = np.einsum("nij,j->ni", np.abs(rotations), size)
    cylindrical = cell["shape"] == "cylindrical"
    upright = np.abs(rotations[:, 1, 1]) > .99999
    if cylindrical:
        # Exact orientated cylindrical bounding dimensions; independent of spin about its own axis.
        axis = rotations[:, :, 1]
        dimensions = size[1] * np.abs(axis) + size[0] * np.sqrt(np.maximum(0, 1 - axis * axis))
        area = pi * size[0] * size[1] + pi * size[0]**2 / 2
    else:
        area = 2 * (size[0]*size[1] + size[0]*size[2] + size[1]*size[2])
    # Adjacent cells exchange heat through still air across close opposing surfaces.
    # A limited facing patch approximates the curved interface. No solid bonds are inferred.
    coverage = np.zeros(len(instances))
    edges = []
    radius = np.linalg.norm(size) + .012
    for i, j in sorted(cKDTree(centres).query_pairs(radius)):
        diff = np.abs(centres[i] - centres[j])
        extent = (dimensions[i] + dimensions[j]) / 2
        gap3 = diff - extent
        if cylindrical and upright[i] and upright[j] and diff[1] < size[1] - 1e-7:
            gap = np.hypot(diff[0], diff[2]) - size[0]
            projected = (size[1] - diff[1]) * size[0]
            patch = .16 * projected
        else:
            axis = int(np.argmax(gap3))
            gap = gap3[axis]
            axes = [a for a in range(3) if a != axis]
            overlap = np.minimum(np.minimum(dimensions[i], dimensions[j]), extent - diff)
            if np.any(overlap[axes] <= 0):
                continue
            projected = float(np.prod(overlap[axes]))
            patch = (.20 if cylindrical else .45) * projected
        if gap < -1e-7 or gap > .012:
            continue
        # Exponential shielding is an illustrative visibility proxy, capped to allow top/bottom ventilation.
        shield = projected * exp(-max(gap, 0) / .012)
        coverage[i] += shield
        coverage[j] += shield
        edges.append((i, j, .026 * patch / max(.0005, gap)))
    exposed_area = area * np.clip(1 - coverage / area, .18, 1.)
    return centres, dimensions, exposed_area, edges


def _case_geometry(enclosure):
    from packages.domain.geometry import area_perimeter, footprint
    area, perimeter = area_perimeter(footprint(enclosure))
    h = enclosure["sizeM"][1]
    return area, 2 * area + perimeter * h


class ThermalNetwork:
    def __init__(self, design):
        cell = design["cell"]
        cooling = design["cooling"]
        centres, dimensions, exposed_area, edges = _geometry(design)
        self.n_cells = len(centres)
        self.shell = self.n_cells
        self.mode = cooling["mode"]
        self.flow = cooling["flowKgs"] if self.mode == "liquid" else 0.
        footprint, case_area = _case_geometry(design["enclosure"])
        wall = design["enclosure"]["wallM"]
        capacities = [cell["massKg"] * cell["cpJkgK"]] * self.n_cells
        capacities.append(max(case_area * wall * 2700 * 897, 1e-6))
        self.plate = None
        if self.mode in ("plate", "liquid"):
            self.plate = len(capacities)
            capacities.append(footprint * .003 * 2700 * 897)
            edges.append((self.shell, self.plate, footprint * 14.0))
        self.size = len(capacities)
        inlet_g = np.zeros(self.size)
        bottom_clearance = centres[:, 1] - dimensions[:, 1] / 2 - wall
        # Compliant 6 mm floor mounts only connect cells within reach. The effective
        # pad conductance changes with placement. Detached upper layers have no such link.
        for i, clearance in enumerate(bottom_clearance):
            if -.0001 <= clearance <= .0060001:
                foot = dimensions[i, 0] * dimensions[i, 2]
                holder = .20 * .06 * foot / max(.001, clearance + .001)
                edges.append((i, self.shell, holder))
                interface = cooling["contactWk"] * .004 / max(.001, clearance + .001)
                if self.plate is not None:
                    edges.append((i, self.plate, interface))
                elif self.mode == "fixed":
                    inlet_g[i] = interface
        h = cooling["hWm2K"]
        ambient_g = np.zeros(self.size)
        ambient_g[:self.n_cells] = h * exposed_area
        ambient_g[self.shell] = h * case_area
        if self.plate is not None:
            ambient_g[self.plate] = h * footprint
        passive_g = ambient_g.copy()
        if self.mode == "air":
            direction = cooling["direction"]
            axis = 0 if direction.endswith("x") else 2
            length = design["enclosure"]["sizeM"][axis]
            station = np.clip((centres[:, axis] / length) + .5, 0, 1)
            if direction.startswith("-"):
                station = 1 - station
            ambient_g[:self.n_cells] *= 1.25 - .50 * station
            passive_g[:self.n_cells] = min(h, 7) * exposed_area
            passive_g[self.shell] = min(h, 7) * case_area
        self.plate_ua = 200 * footprint if self.mode == "liquid" else 0.
        if self.mode == "liquid":
            inlet_g[self.plate] = coolant_conductance(self.flow, self.plate_ua)
        self.running = ThermalSystem(capacities, edges, ambient_g, inlet_g)
        if self.mode == "liquid":
            failed_inlet = inlet_g.copy()
            failed_inlet[self.plate] = 0
            self.failed = ThermalSystem(capacities, edges, passive_g, failed_inlet)
        elif self.mode == "air":
            self.failed = ThermalSystem(capacities, edges, passive_g, inlet_g)
        else:
            self.failed = self.running
        self.edges = len(edges)
