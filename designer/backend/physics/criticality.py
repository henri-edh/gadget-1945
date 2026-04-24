from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Callable

from backend.physics.materials import FissileMaterial, ReflectorMaterial


@dataclass(frozen=True)
class ReflectorConfiguration:
    enabled: bool = False
    material: ReflectorMaterial | None = None
    thickness_cm: float = 0.0

    @property
    def is_enabled(self) -> bool:
        return self.enabled and self.material is not None and self.thickness_cm > 0.0


@dataclass(frozen=True)
class GeometrySnapshot:
    k_eff: float
    b_geometric_sq: float
    status: str
    extrapolated_boundary_cm: float
    physical_outer_radius_cm: float


@dataclass(frozen=True)
class CriticalitySnapshot:
    k_eff: float
    b_material_sq: float
    b_geometric_sq: float
    critical_radius_cm: float
    critical_mass_kg: float
    status: str
    reflector_savings_cm: float
    extrapolated_boundary_cm: float
    physical_outer_radius_cm: float


def classify_status(k_eff: float) -> str:
    if k_eff < 0.985:
        return "subcritical"
    if k_eff <= 1.015:
        return "near critical"
    return "supercritical"


def bare_geometric_buckling_sq(core_radius_cm: float, core: FissileMaterial) -> float:
    return (math.pi / (core_radius_cm + core.extrapolation_distance_cm)) ** 2


def _find_root_bisection(function: Callable[[float], float], lower: float, upper: float, *, iterations: int = 80) -> float:
    f_lower = function(lower)
    f_upper = function(upper)
    if f_lower == 0:
        return lower
    if f_upper == 0:
        return upper
    if f_lower * f_upper > 0:
        raise ValueError("Root is not bracketed.")

    a = lower
    b = upper
    fa = f_lower
    for _ in range(iterations):
        midpoint = 0.5 * (a + b)
        fm = function(midpoint)
        if fa * fm <= 0:
            b = midpoint
        else:
            a = midpoint
            fa = fm
    return 0.5 * (a + b)


def reflected_geometric_buckling_sq(
    core_radius_cm: float,
    core: FissileMaterial,
    reflector: ReflectorConfiguration,
) -> tuple[float, float]:
    if not reflector.is_enabled:
        return bare_geometric_buckling_sq(core_radius_cm, core), core_radius_cm + core.extrapolation_distance_cm

    reflector_material = reflector.material
    assert reflector_material is not None

    shell_extent_cm = reflector.thickness_cm + reflector_material.extrapolation_distance_cm
    kappa = math.sqrt(max(reflector_material.inverse_diffusion_length_sq, 1e-12))
    reflector_term = reflector_material.diffusion_cm * kappa / math.tanh(kappa * shell_extent_cm)

    lower = (math.pi / (2.0 * core_radius_cm)) + 1e-6
    upper = (math.pi / core_radius_cm) - 1e-6

    def characteristic_equation(buckling_root: float) -> float:
        return core.diffusion_cm * buckling_root / math.tan(buckling_root * core_radius_cm) + reflector_term

    scan_points = 512
    previous_x = lower
    previous_f = characteristic_equation(previous_x)
    bracket: tuple[float, float] | None = None

    for step in range(1, scan_points + 1):
        current_x = lower + (upper - lower) * (step / scan_points)
        current_f = characteristic_equation(current_x)
        if previous_f == 0:
            bracket = (previous_x, previous_x)
            break
        if previous_f * current_f < 0:
            bracket = (previous_x, current_x)
            break
        previous_x = current_x
        previous_f = current_f

    if bracket is None:
        bare_b_sq = bare_geometric_buckling_sq(core_radius_cm, core)
        return bare_b_sq, core_radius_cm + reflector.thickness_cm + reflector_material.extrapolation_distance_cm

    lower_root, upper_root = bracket
    if lower_root == upper_root:
        buckling_root = lower_root
    else:
        buckling_root = _find_root_bisection(characteristic_equation, lower_root, upper_root)

    extrapolated_boundary_cm = core_radius_cm + shell_extent_cm
    return buckling_root**2, extrapolated_boundary_cm


def k_effective_from_buckling(core: FissileMaterial, b_geometric_sq: float) -> float:
    denominator = core.sigma_a_cm_inv + core.leakage_coefficient_cm * b_geometric_sq
    return core.nu * core.sigma_f_cm_inv / denominator


def estimate_critical_mass_kg(core: FissileMaterial, critical_radius_cm: float) -> float:
    ideal_mass = (4.0 / 3.0) * math.pi * (critical_radius_cm**3) * core.density_g_cm3 / 1000.0
    return ideal_mass * core.mass_correction_factor


def solve_critical_radius_cm(core: FissileMaterial, reflector: ReflectorConfiguration) -> float:
    def excess_reactivity(radius_cm: float) -> float:
        b_geom_sq, _ = reflected_geometric_buckling_sq(radius_cm, core, reflector)
        return k_effective_from_buckling(core, b_geom_sq) - 1.0

    lower = 1.0
    upper = 20.0
    f_lower = excess_reactivity(lower)
    f_upper = excess_reactivity(upper)

    while f_lower * f_upper > 0 and upper < 60.0:
        upper += 5.0
        f_upper = excess_reactivity(upper)

    if f_lower * f_upper > 0:
        raise ValueError("Unable to bracket a critical radius for the requested configuration.")

    return _find_root_bisection(excess_reactivity, lower, upper)


def geometry_for_radius(
    core_radius_cm: float,
    core: FissileMaterial,
    reflector: ReflectorConfiguration,
) -> GeometrySnapshot:
    b_geometric_sq, extrapolated_boundary_cm = reflected_geometric_buckling_sq(core_radius_cm, core, reflector)
    k_eff = k_effective_from_buckling(core, b_geometric_sq)
    return GeometrySnapshot(
        k_eff=k_eff,
        b_geometric_sq=b_geometric_sq,
        status=classify_status(k_eff),
        extrapolated_boundary_cm=extrapolated_boundary_cm,
        physical_outer_radius_cm=core_radius_cm + (reflector.thickness_cm if reflector.is_enabled else 0.0),
    )


def snapshot_for_radius(
    core_radius_cm: float,
    core: FissileMaterial,
    reflector: ReflectorConfiguration,
) -> CriticalitySnapshot:
    geometry = geometry_for_radius(core_radius_cm, core, reflector)
    critical_radius_cm = solve_critical_radius_cm(core, reflector)
    critical_mass_kg = estimate_critical_mass_kg(core, critical_radius_cm)
    bare_savings_reference = core.historical_bare_radius_cm
    reflector_savings_cm = max(0.0, bare_savings_reference - critical_radius_cm)

    return CriticalitySnapshot(
        k_eff=geometry.k_eff,
        b_material_sq=core.historical_material_buckling_sq,
        b_geometric_sq=geometry.b_geometric_sq,
        critical_radius_cm=critical_radius_cm,
        critical_mass_kg=critical_mass_kg,
        status=geometry.status,
        reflector_savings_cm=reflector_savings_cm,
        extrapolated_boundary_cm=geometry.extrapolated_boundary_cm,
        physical_outer_radius_cm=geometry.physical_outer_radius_cm,
    )
