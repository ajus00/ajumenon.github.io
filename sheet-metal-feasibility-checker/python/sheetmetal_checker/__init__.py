"""Sheet metal feasibility checker: STEP in, manufacturability verdict, one-click design
fixes, process and cost by volume, strip layout and forming physics out.

Quick start::

    from sheetmetal_checker import load_part
    part = load_part("samples/tray.step")
    res = part.evaluate(material="dc01", volume=20000)
    print(res.report())
    plan = res.plan_tooling()              # strip and die set, needs Node.js
    plan.save("tray-tooling")              # STEP files, parts list, drawing, report

The analysis is a line-by-line port of the browser app in ``app/js`` and gives the same results
(see ``tests/test_parity.py``). The strip and die planner runs the app's own code.
"""
from . import drawn, geom2d, materials, mesh, pipeline, process, recognition, rules, step, strip, tooling
from .api import Part, Result, load_part, materials_table, report, summary
from .materials import MATERIALS, by_id
from .pipeline import evaluate, prepare
from .process import app_rates
from .tooling import ToolingError, ToolingPlan

__version__ = "1.1.0"
__all__ = ["Part", "Result", "ToolingError", "ToolingPlan", "load_part", "materials_table", "report", "summary",
           "MATERIALS", "by_id", "evaluate", "prepare", "app_rates", "drawn", "geom2d", "materials", "mesh",
           "pipeline", "process", "recognition", "rules", "step", "strip", "tooling"]
