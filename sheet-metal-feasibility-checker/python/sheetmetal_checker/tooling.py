"""Strip layout and die set of a part, with the reasoning and the STEP files.

The strip optimiser, the die generator and the STEP writer exist once, in the web app's engine
(``app/js``). This module runs that engine with Node.js and hands the results back as plain Python
data, so the numbers, the reasons and the files are the ones the app gives.

>>> from sheetmetal_checker import load_part
>>> plan = load_part("samples/tray.step").plan_tooling(material="dc01", volume=20000)
>>> plan.strip["layout"], plan.strip["pitch_mm"], plan.die["press"]["size_t"]
('Carrier on both sides at 90°', 154.2, 80)
>>> print(plan.report())            # how the strip was found, why each choice was made, every check
>>> plan.save("tray-tooling")       # strip and die STEP, parts list, drawing, analysis, report

It needs Node.js 18.3 or newer and a clone of the repository. Set ``SHEETMETAL_ENGINE`` to the
clone's folder when the package is not installed from it with ``pip install -e``.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path

SCRIPT = Path("tools") / "plan_die.mjs"


class ToolingError(RuntimeError):
    """The engine could not be run, or it could not plan this part."""


def find_engine() -> tuple[str, Path]:
    """The Node.js program and the engine's command line script."""
    node = shutil.which(os.environ.get("SHEETMETAL_NODE", "node"))
    if not node:
        raise ToolingError("The strip and die planner runs the app's engine with Node.js, and no 'node' program was "
                           "found. Install Node.js 18.3 or newer from https://nodejs.org.")
    given = os.environ.get("SHEETMETAL_ENGINE")
    root = Path(given) if given else Path(__file__).resolve().parents[2]
    if not (root / SCRIPT).is_file():
        raise ToolingError(f"{root / SCRIPT} not found. Clone "
                           "https://github.com/ajus00/sheet-metal-feasibility-checker and set SHEETMETAL_ENGINE to its "
                           "folder, or install the package from it with pip install -e.")
    return node, root / SCRIPT


class ToolingPlan:
    """The strip and the die set of one part, as designed by the app's engine."""

    def __init__(self, name: str, answer: dict):
        self.name = name
        self.strip: dict = answer["strip_layout"] or {"possible": False, "reason": "The part is not sheet metal."}
        self.die: dict | None = answer["die_set"]
        self.files: dict[str, str] = answer["files"]
        self._text, self._rules = answer["text"], answer["rules_text"]

    @property
    def ok(self) -> bool:
        """True when a strip was found; otherwise ``strip["reason"]`` says why not."""
        return bool(self.strip.get("possible"))

    @property
    def layouts(self) -> list[dict]:
        """Every layout that works, cheapest first, with its cost per part."""
        return self.strip.get("layouts", [])

    @property
    def reasons(self) -> list[dict]:
        """Every decision as ``{"question", "answer", "because"}``, strip first, then the die."""
        return self.strip.get("reasons", []) + (self.die or {}).get("decisions", [])

    @property
    def checks(self) -> list[dict]:
        """The die's checks, each with value, limit, result, formula, numbers and reason."""
        return (self.die or {}).get("checks", [])

    @property
    def parts(self) -> list[dict]:
        """The parts list of the die set."""
        return (self.die or {}).get("parts", [])

    def report(self, rules: bool = False) -> str:
        """The plan and its reasoning as text; ``rules=True`` adds every rule with formula and source."""
        return self._rules if rules else self._text

    def save(self, folder: str | os.PathLike) -> list[Path]:
        """Write the strip and die STEP files, parts list, strip drawing, analysis and report."""
        out = Path(folder)
        out.mkdir(parents=True, exist_ok=True)
        paths = []
        for name, data in self.files.items():
            path = out / name
            path.write_bytes(data.encode("utf-8"))
            paths.append(path)
        return paths

    def __repr__(self):
        if not self.ok:
            return f"<ToolingPlan {self.name!r}: no strip>"
        s = self.strip
        return (f"<ToolingPlan {self.name!r}: {s['layout']}, pitch {s['pitch_mm']} mm, {len(s['stations'])} stations, "
                f"{s['press_tonnes']} t press>")


def plan_tooling(part, settings, layout: str | None = None, timeout: float = 120) -> ToolingPlan:
    """Plan the strip and the die set of ``part`` for the settings of an evaluation.

    ``layout`` picks a way of carrying the part (``one``, ``two``, ``pair``, ``link``, ``single``, ``double``,
    ``cup1``); by default the cheapest one that works is used.
    """
    node, script = find_engine()
    ask = {"step": part.text, "body": part.body_index, "name": part.name, "layout": layout,
           "settings": {"matId": settings.matId, "volume": settings.volume, "kOverride": settings.get("kOverride"),
                        "rates": dict(settings.rates), "mods": [dict(m) for m in settings.mods]}}
    try:
        run = subprocess.run([node, str(script), "--pipe"], input=json.dumps(ask).encode("utf-8"),
                             capture_output=True, timeout=timeout, check=False)
    except subprocess.TimeoutExpired:
        raise ToolingError(f"The planner did not finish within {timeout:.0f} s.") from None
    if run.returncode:
        raise ToolingError(run.stderr.decode("utf-8", "replace").strip() or "The planner stopped without a message.")
    plan = ToolingPlan(part.name, json.loads(run.stdout.decode("utf-8")))
    if layout and plan.ok and plan.strip["layout_id"] != layout:
        raise ToolingError(f"Layout {layout!r} does not work for this part. These do: "
                           + ", ".join(q["id"] for q in plan.layouts) + ".")
    return plan
