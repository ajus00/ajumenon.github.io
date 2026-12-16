"""Sheet metal feasibility checker: STEP in, manufacturability verdict, one-click design
fixes, process and cost by volume, strip layout and forming physics out.

Quick start::

    from sheetmetal_checker import load_part
    part = load_part("samples/tray.step")
    res = part.evaluate(material="dc01", volume=20000)
    print(res.report())

The engine is a line-by-line port of the browser app in ``app/js`` and gives the same
results (see ``tests/test_parity.py``).
"""
from . import drawn, geom2d, materials, mesh, pipeline, process, recognition, rules, step, strip
from .api import Part, Result, load_part, materials_table, report, summary
from .materials import MATERIALS, by_id
from .pipeline import evaluate, prepare
from .process import app_rates

__version__ = "1.0.0"
__all__ = ["Part", "Result", "load_part", "materials_table", "report", "summary", "MATERIALS", "by_id",
           "evaluate", "prepare", "app_rates", "drawn", "geom2d", "materials", "mesh", "pipeline", "process",
           "recognition", "rules", "step", "strip"]
