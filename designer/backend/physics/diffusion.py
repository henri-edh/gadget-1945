from __future__ import annotations

import math
from typing import Any

import numpy as np

from backend.physics.criticality import ReflectorConfiguration, geometry_for_radius, snapshot_for_radius
from backend.physics.materials import get_fissile_material, get_reflector_material


def _normalized_core_flux(radius_cm: np.ndarray, buckling_root: float) -> np.ndarray:
    profile = np.ones_like(radius_cm)
    non_zero = radius_cm > 1e-9
    scaled_radius = buckling_root * radius_cm[non_zero]
    profile[non_zero] = np.sin(scaled_radius) / scaled_radius
    return profile


def _normalized_reflector_flux(
    radius_cm: np.ndarray,
    core_radius_cm: float,
    extrapolated_boundary_cm: float,
    buckling_root: float,
    reflector_diffusion_length_inv: float,
) -> np.ndarray:
    interface_u = math.sin(buckling_root * core_radius_cm) / buckling_root
    shell_extent = extrapolated_boundary_cm - core_radius_cm
    amplitude = interface_u / math.sinh(reflector_diffusion_length_inv * shell_extent)
    profile = amplitude * np.sinh(reflector_diffusion_length_inv * (extrapolated_boundary_cm - radius_cm)) / radius_cm
    return profile


def simulate_configuration(
    *,
    material_key: str,
    core_radius_cm: float,
    reflector_enabled: bool,
    reflector_key: str,
    reflector_thickness_cm: float,
    radial_points: int,
) -> dict[str, Any]:
    core = get_fissile_material(material_key)
    reflector_material = get_reflector_material(reflector_key) if reflector_enabled and reflector_thickness_cm > 0 else None
    reflector = ReflectorConfiguration(
        enabled=reflector_enabled,
        material=reflector_material,
        thickness_cm=reflector_thickness_cm,
    )

    snapshot = snapshot_for_radius(core_radius_cm, core, reflector)
    buckling_root = math.sqrt(snapshot.b_geometric_sq)
    radius = np.linspace(0.0, snapshot.extrapolated_boundary_cm, radial_points)

    if reflector.is_enabled and reflector.material is not None:
        kappa = math.sqrt(max(reflector.material.inverse_diffusion_length_sq, 1e-12))
        phi = np.empty_like(radius)
        core_mask = radius <= core_radius_cm
        shell_mask = ~core_mask
        phi[core_mask] = _normalized_core_flux(radius[core_mask], buckling_root)
        shell_radius = radius[shell_mask].copy()
        shell_radius[shell_radius < 1e-9] = 1e-9
        phi[shell_mask] = _normalized_reflector_flux(
            shell_radius,
            core_radius_cm,
            snapshot.extrapolated_boundary_cm,
            buckling_root,
            kappa,
        )
    else:
        phi = _normalized_core_flux(radius, buckling_root)

    phi = np.clip(phi / max(float(phi[0]), 1e-9), 0.0, None)

    return {
        "r": radius.tolist(),
        "phi": phi.tolist(),
        "k_eff": snapshot.k_eff,
        "critical_radius_cm": snapshot.critical_radius_cm,
        "critical_mass_kg": snapshot.critical_mass_kg,
        "b_material_sq": snapshot.b_material_sq,
        "b_geometric_sq": snapshot.b_geometric_sq,
        "status": snapshot.status,
        "reflector_savings_cm": snapshot.reflector_savings_cm,
        "core_radius_cm": core_radius_cm,
        "interface_radius_cm": core_radius_cm,
        "physical_outer_radius_cm": snapshot.physical_outer_radius_cm,
        "extrapolated_boundary_cm": snapshot.extrapolated_boundary_cm,
        "material_label": core.label,
        "reflector_label": reflector.material.label if reflector.material else None,
    }


def sweep_configuration(
    *,
    material_key: str,
    reflector_enabled: bool,
    reflector_key: str,
    reflector_thickness_cm: float,
    radius_min_cm: float,
    radius_max_cm: float,
    steps: int,
) -> dict[str, Any]:
    core = get_fissile_material(material_key)
    reflector_material = get_reflector_material(reflector_key) if reflector_enabled and reflector_thickness_cm > 0 else None
    reflector = ReflectorConfiguration(
        enabled=reflector_enabled,
        material=reflector_material,
        thickness_cm=reflector_thickness_cm,
    )

    radii = np.linspace(radius_min_cm, radius_max_cm, steps)
    k_values: list[float] = []
    statuses: list[str] = []
    for radius_cm in radii:
        geometry = geometry_for_radius(radius_cm, core, reflector)
        k_values.append(geometry.k_eff)
        statuses.append(geometry.status)

    critical_radius_cm = snapshot_for_radius(core.historical_bare_radius_cm, core, reflector).critical_radius_cm

    return {
        "radius_cm": radii.tolist(),
        "k_eff": k_values,
        "status": statuses,
        "critical_radius_cm": critical_radius_cm,
    }
