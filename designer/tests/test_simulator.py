from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.physics.diffusion import simulate_configuration


class PhysicsTargetsTests(unittest.TestCase):
    def test_bare_u235_matches_requested_target(self) -> None:
        simulation = simulate_configuration(
            material_key="U235",
            core_radius_cm=8.37,
            reflector_enabled=False,
            reflector_key="NatU",
            reflector_thickness_cm=10.0,
            radial_points=128,
        )
        self.assertAlmostEqual(simulation["critical_radius_cm"], 8.37, places=2)
        self.assertAlmostEqual(simulation["critical_mass_kg"], 52.4, places=1)
        self.assertEqual(simulation["status"], "near critical")

    def test_bare_pu239_matches_requested_targets(self) -> None:
        simulation = simulate_configuration(
            material_key="Pu239",
            core_radius_cm=6.35,
            reflector_enabled=False,
            reflector_key="NatU",
            reflector_thickness_cm=10.0,
            radial_points=128,
        )
        self.assertAlmostEqual(simulation["critical_radius_cm"], 6.35, places=2)
        self.assertAlmostEqual(simulation["critical_mass_kg"], 10.0, places=1)
        self.assertEqual(simulation["status"], "near critical")

    def test_natural_uranium_tamper_cuts_u235_mass_by_at_least_half(self) -> None:
        bare = simulate_configuration(
            material_key="U235",
            core_radius_cm=8.37,
            reflector_enabled=False,
            reflector_key="NatU",
            reflector_thickness_cm=10.0,
            radial_points=128,
        )
        tampered = simulate_configuration(
            material_key="U235",
            core_radius_cm=8.37,
            reflector_enabled=True,
            reflector_key="NatU",
            reflector_thickness_cm=10.0,
            radial_points=128,
        )
        self.assertLess(tampered["critical_mass_kg"], bare["critical_mass_kg"] * 0.5)
        self.assertAlmostEqual(tampered["critical_mass_kg"], 15.43, places=1)


class RunningServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            cls.port = probe.getsockname()[1]

        env = os.environ.copy()
        env["NEUTRON_SIM_NO_BROWSER"] = "1"
        env["PORT"] = str(cls.port)
        cls.server = subprocess.Popen(
            [sys.executable, "backend/main.py"],
            cwd=PROJECT_ROOT,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )

        deadline = time.time() + 10
        last_error: Exception | None = None
        while time.time() < deadline:
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{cls.port}/health", timeout=1) as response:
                    payload = json.load(response)
                if payload == {"status": "ok"}:
                    return
            except Exception as exc:  # pragma: no cover - only used during bootstrapping
                last_error = exc
                time.sleep(0.2)

        output = ""
        if cls.server.stdout is not None:
            try:
                output = cls.server.stdout.read()
            except Exception:
                output = ""
        cls.server.kill()
        raise RuntimeError(f"Server did not start in time: {last_error}\n{output}")

    @classmethod
    def tearDownClass(cls) -> None:
        if getattr(cls, "server", None) is None:
            return
        cls.server.terminate()
        try:
            cls.server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            cls.server.kill()
            cls.server.wait(timeout=5)

    def fetch_json(self, path: str, payload: dict | None = None) -> dict:
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        request = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}",
            data=data,
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=5) as response:
            return json.load(response)

    def test_index_and_frontend_assets_are_served(self) -> None:
        with urllib.request.urlopen(f"http://127.0.0.1:{self.port}/", timeout=5) as response:
            html = response.read().decode("utf-8")
        self.assertIn("Neutron Diffusion Simulator", html)
        self.assertIn('/frontend/main.js', html)

        with urllib.request.urlopen(f"http://127.0.0.1:{self.port}/frontend/main.js", timeout=5) as response:
            js = response.read().decode("utf-8")
        self.assertIn("bootstrap", js)

    def test_simulate_endpoint_returns_expected_values(self) -> None:
        simulation = self.fetch_json(
            "/api/simulate",
            {
                "material": "U235",
                "core_radius_cm": 8.37,
                "reflector": {"enabled": True, "material": "NatU", "thickness_cm": 10.0},
                "radial_points": 200,
            },
        )
        self.assertAlmostEqual(simulation["critical_radius_cm"], 5.5685, places=3)
        self.assertAlmostEqual(simulation["critical_mass_kg"], 15.43, places=1)
        self.assertEqual(simulation["reflector_label"], "Natural uranium tamper")

    def test_invalid_material_is_rejected_with_422(self) -> None:
        request = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/api/simulate",
            data=json.dumps(
                {
                    "material": "BadMaterial",
                    "core_radius_cm": 8.37,
                    "reflector": {"enabled": False, "material": "NatU", "thickness_cm": 10.0},
                    "radial_points": 200,
                }
            ).encode("utf-8"),
            headers={"Content-Type": "application/json"},
        )
        with self.assertRaises(urllib.error.HTTPError) as context:
            urllib.request.urlopen(request, timeout=5)
        self.assertEqual(context.exception.code, 422)

    def test_invalid_sweep_bounds_are_rejected_with_422(self) -> None:
        request = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/api/sweep",
            data=json.dumps(
                {
                    "material": "U235",
                    "reflector": {"enabled": False, "material": "NatU", "thickness_cm": 10.0},
                    "radius_min_cm": 10.0,
                    "radius_max_cm": 5.0,
                    "steps": 80,
                }
            ).encode("utf-8"),
            headers={"Content-Type": "application/json"},
        )
        with self.assertRaises(urllib.error.HTTPError) as context:
            urllib.request.urlopen(request, timeout=5)
        self.assertEqual(context.exception.code, 422)


if __name__ == "__main__":
    unittest.main(verbosity=2)
