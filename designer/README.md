# Los Alamos, 1945 — Neutron Diffusion Simulator

A diffusion-based interactive simulator for spherical fast assemblies inspired by Manhattan Project critical-mass calculations.

## Stack
- Python 3.11+
- FastAPI
- NumPy / SciPy
- Vanilla JavaScript
- Three.js r165
- lil-gui
- Chart.js

## Run locally

```bash
cd /Users/henrijohnson/Projects/my-pi-demo/designer
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python backend/main.py
```

The app serves on:

```text
http://127.0.0.1:8000
```

It will also try to open the browser automatically on startup. To suppress that behavior:

```bash
NEUTRON_SIM_NO_BROWSER=1 python backend/main.py
```

## API
- `GET /api/materials`
- `POST /api/simulate`
- `POST /api/sweep`

## Test

```bash
cd /Users/henrijohnson/Projects/my-pi-demo/designer
source .venv/bin/activate
python -m unittest discover -s tests -v
```

## Notes on the physics model
- This is a **one-speed diffusion** model, not Monte Carlo transport.
- Bare critical radii are historically calibrated so the simplified leakage model lands near the requested U-235 and Pu-239 targets.
- Critical mass is reported using a small historical correction factor so mass estimates remain consistent with the requested literature values.
- Reflector/tamper savings are computed from a two-region diffusion boundary condition with continuity of flux and current.

## File layout

```text
backend/
  main.py
  api/routes.py
  physics/
    diffusion.py
    criticality.py
    materials.py
tests/
  test_simulator.py
frontend/
  index.html
  main.js
  FluxSphere.js
  FluxProfile.js
  controls.js
requirements.txt
PRD.md
```
