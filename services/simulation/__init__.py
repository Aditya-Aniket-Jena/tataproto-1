"""VoltTwin solver engines. Result data is always computed from immutable inputs."""
from .network import run_network


def run_pybamm(design, progress=None, cancelled=None):
    from .reference import solve_reference
    return solve_reference(design, progress, cancelled)


__all__ = ["run_network", "run_pybamm"]
