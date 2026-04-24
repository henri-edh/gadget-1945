# Implementation Notes — Manhattan Project Neutron Diffusion Simulator

## Scope
This project implements the requested WWII-era neutron diffusion simulator with:
- one-speed spherical diffusion theory
- bare and tampered spherical assemblies
- FastAPI backend endpoints for simulation, materials, and radius sweeps
- a vanilla JavaScript + Three.js front end with a cutaway visualization

## Physics summary
The solver uses the steady diffusion equation in spherical coordinates:

```text
D ∇²φ - Σ_a φ + ν Σ_f φ = 0
```

For the bare core, the app uses the fundamental spherical mode with an extrapolated vacuum boundary.

For a core + tamper assembly, the app matches:
- flux continuity at the interface
- neutron current continuity at the interface
- zero flux at the reflector extrapolation boundary

## Calibration choices
The macroscopic constants in the brief are preserved, but the simplified one-speed model is anchored to historical bare critical radii for U-235 and Pu-239. This keeps the simulator aligned with the PRD targets without pretending the one-speed model is a full transport calculation.

Critical mass is likewise corrected with a small historical scaling factor because the supplied density table and the requested historical masses are not mutually consistent by pure sphere-volume arithmetic.

## Reflector constants
Natural uranium and beryllium tamper constants are selected from historically reasonable fast-spectrum diffusion ranges and documented in comments inside `backend/physics/materials.py`.

## Limitations
- one-speed diffusion only
- no time-dependent kinetics
- no hydrodynamics, compression, or implosion modeling
- tamper values are historically plausible approximations rather than a full archival data reconstruction
