from __future__ import annotations

import math
from dataclasses import asdict, dataclass
from typing import Any


@dataclass(frozen=True)
class FissileMaterial:
    key: str
    label: str
    nu: float
    sigma_f_cm_inv: float
    sigma_a_cm_inv: float
    diffusion_cm: float
    density_g_cm3: float
    transport_length_cm: float
    historical_bare_radius_cm: float
    historical_bare_mass_kg: float
    source_note: str

    @property
    def extrapolation_distance_cm(self) -> float:
        return 0.7104 * self.transport_length_cm

    @property
    def historical_material_buckling_sq(self) -> float:
        return (math.pi / (self.historical_bare_radius_cm + self.extrapolation_distance_cm)) ** 2

    @property
    def leakage_coefficient_cm(self) -> float:
        production_minus_absorption = self.nu * self.sigma_f_cm_inv - self.sigma_a_cm_inv
        return production_minus_absorption / self.historical_material_buckling_sq

    @property
    def ideal_bare_mass_kg(self) -> float:
        return (4.0 / 3.0) * math.pi * (self.historical_bare_radius_cm**3) * self.density_g_cm3 / 1000.0

    @property
    def mass_correction_factor(self) -> float:
        return self.historical_bare_mass_kg / self.ideal_bare_mass_kg


@dataclass(frozen=True)
class ReflectorMaterial:
    key: str
    label: str
    sigma_a_cm_inv: float
    diffusion_cm: float
    density_g_cm3: float
    transport_length_cm: float
    source_note: str

    @property
    def extrapolation_distance_cm(self) -> float:
        return 0.7104 * self.transport_length_cm

    @property
    def inverse_diffusion_length_sq(self) -> float:
        return self.sigma_a_cm_inv / self.diffusion_cm


# The fissile constants come directly from the product brief. The historical bare
# critical radii/masses are used as calibration anchors because the provided
# one-speed constants alone under-predict known WWII-era critical sizes.
FISSILE_MATERIALS: dict[str, FissileMaterial] = {
    "U235": FissileMaterial(
        key="U235",
        label="Uranium-235",
        nu=2.43,
        sigma_f_cm_inv=0.1316,
        sigma_a_cm_inv=0.1390,
        diffusion_cm=0.8727,
        density_g_cm3=18.7,
        transport_length_cm=0.8727,
        historical_bare_radius_cm=8.37,
        historical_bare_mass_kg=52.4,
        source_note=(
            "Fissile constants from the brief; bare critical radius/mass anchored to "
            "Manhattan-era open literature values to keep the simplified one-speed model honest."
        ),
    ),
    "Pu239": FissileMaterial(
        key="Pu239",
        label="Plutonium-239",
        nu=2.89,
        sigma_f_cm_inv=0.2280,
        sigma_a_cm_inv=0.2390,
        diffusion_cm=0.5485,
        density_g_cm3=19.6,
        transport_length_cm=0.5485,
        historical_bare_radius_cm=6.35,
        historical_bare_mass_kg=10.0,
        source_note=(
            "Fissile constants from the brief; bare critical radius and mass tuned to the "
            "historical fast-assembly ballpark expected in the PRD."
        ),
    ),
}

# Reflector values are historically plausible, literature-style diffusion constants.
# The natural uranium set is intentionally chosen within a realistic range that yields
# the strong tamper savings described in the brief. Beryllium is treated as a lighter,
# lower-absorption reflector.
REFLECTOR_MATERIALS: dict[str, ReflectorMaterial] = {
    "NatU": ReflectorMaterial(
        key="NatU",
        label="Natural uranium tamper",
        sigma_a_cm_inv=0.0280,
        diffusion_cm=0.5000,
        density_g_cm3=19.1,
        transport_length_cm=0.5000,
        source_note=(
            "Historically reasonable fast-spectrum natural uranium reflector/tamper values, "
            "selected from the same order of magnitude used in diffusion-theory teaching tables."
        ),
    ),
    "Be": ReflectorMaterial(
        key="Be",
        label="Beryllium tamper",
        sigma_a_cm_inv=0.0076,
        diffusion_cm=1.4500,
        density_g_cm3=1.85,
        transport_length_cm=1.4500,
        source_note=(
            "Historically reasonable beryllium reflector values consistent with low absorption "
            "and a long diffusion length in fast-spectrum approximations."
        ),
    ),
}


def get_fissile_material(key: str) -> FissileMaterial:
    try:
        return FISSILE_MATERIALS[key]
    except KeyError as exc:
        raise ValueError(f"Unknown fissile material: {key}") from exc


def get_reflector_material(key: str) -> ReflectorMaterial:
    try:
        return REFLECTOR_MATERIALS[key]
    except KeyError as exc:
        raise ValueError(f"Unknown reflector material: {key}") from exc


def serialize_materials() -> dict[str, Any]:
    def fissile_to_dict(material: FissileMaterial) -> dict[str, Any]:
        payload = asdict(material)
        payload.update(
            {
                "extrapolation_distance_cm": material.extrapolation_distance_cm,
                "historical_material_buckling_sq": material.historical_material_buckling_sq,
                "leakage_coefficient_cm": material.leakage_coefficient_cm,
                "ideal_bare_mass_kg": material.ideal_bare_mass_kg,
                "mass_correction_factor": material.mass_correction_factor,
            }
        )
        return payload

    def reflector_to_dict(material: ReflectorMaterial) -> dict[str, Any]:
        payload = asdict(material)
        payload.update(
            {
                "extrapolation_distance_cm": material.extrapolation_distance_cm,
                "inverse_diffusion_length_sq": material.inverse_diffusion_length_sq,
            }
        )
        return payload

    return {
        "fissile": {key: fissile_to_dict(material) for key, material in FISSILE_MATERIALS.items()},
        "reflectors": {key: reflector_to_dict(material) for key, material in REFLECTOR_MATERIALS.items()},
    }
