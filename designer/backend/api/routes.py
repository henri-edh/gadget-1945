from __future__ import annotations

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, model_validator

from backend.physics.diffusion import simulate_configuration, sweep_configuration
from backend.physics.materials import serialize_materials

router = APIRouter(prefix="/api", tags=["neutron-diffusion"])


class ReflectorRequest(BaseModel):
    enabled: bool = False
    material: Literal["NatU", "Be"] = "NatU"
    thickness_cm: float = Field(default=10.0, ge=0.0, le=30.0)


class SimulateRequest(BaseModel):
    material: Literal["U235", "Pu239"] = "U235"
    core_radius_cm: float = Field(default=8.37, gt=0.5, le=30.0)
    reflector: ReflectorRequest = Field(default_factory=ReflectorRequest)
    radial_points: int = Field(default=200, ge=64, le=800)


class SweepRequest(BaseModel):
    material: Literal["U235", "Pu239"] = "U235"
    reflector: ReflectorRequest = Field(default_factory=ReflectorRequest)
    radius_min_cm: float = Field(default=1.0, ge=0.5, le=30.0)
    radius_max_cm: float = Field(default=20.0, ge=1.0, le=40.0)
    steps: int = Field(default=80, ge=20, le=240)

    @model_validator(mode="after")
    def validate_radius_bounds(self) -> "SweepRequest":
        if self.radius_max_cm <= self.radius_min_cm:
            raise ValueError("radius_max_cm must be greater than radius_min_cm")
        return self


@router.get("/materials")
def get_materials() -> dict:
    return serialize_materials()


@router.post("/simulate")
def post_simulate(request: SimulateRequest) -> dict:
    return simulate_configuration(
        material_key=request.material,
        core_radius_cm=request.core_radius_cm,
        reflector_enabled=request.reflector.enabled,
        reflector_key=request.reflector.material,
        reflector_thickness_cm=request.reflector.thickness_cm,
        radial_points=request.radial_points,
    )


@router.post("/sweep")
def post_sweep(request: SweepRequest) -> dict:
    return sweep_configuration(
        material_key=request.material,
        reflector_enabled=request.reflector.enabled,
        reflector_key=request.reflector.material,
        reflector_thickness_cm=request.reflector.thickness_cm,
        radius_min_cm=request.radius_min_cm,
        radius_max_cm=request.radius_max_cm,
        steps=request.steps,
    )
