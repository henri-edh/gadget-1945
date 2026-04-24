from __future__ import annotations

from backend.physics.materials import get_fissile_material


def summarize_multigroup_gap(material_key: str) -> dict[str, str | float]:
    material = get_fissile_material(material_key)
    return {
        "material": material.label,
        "model": "one-speed diffusion",
        "extension": "two-group slowing-down + diffusion",
        "note": (
            "This simulator intentionally stays in one-speed diffusion mode. A future "
            "multigroup treatment would split fast production from moderated transport, "
            "but the current app keeps the mathematics aligned with the historical "
            "hand-calculation spirit requested in the PRD."
        ),
        "historical_bare_radius_cm": material.historical_bare_radius_cm,
    }
