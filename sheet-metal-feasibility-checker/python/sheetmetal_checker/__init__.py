"""Sheet metal feasibility checker: STEP in; the answer, what has to change, price, strip and die out.

Quick start::

    from sheetmetal_checker import check
    res = check("samples/faulty.step", material="dc01", volume=20000)
    print(res.text())                      # the answer and how it was reached
    better = res.accept_all()              # with every necessary change
    better.save("faulty-checked")          # report, page to sign, DXF, STEP files of strip and die

``check`` runs the web app's engine with Node.js, so Python and the app always agree. The modules ``step``, ``mesh``,
``recognition`` and ``materials`` show the reading of the part and the forming physics in plain Python; the tests compare
them with the engine.
"""
from . import engine, geom2d, materials, mesh, part, recognition, step
from .engine import Check, EngineError, check, compare
from .materials import MATERIALS, by_id
from .part import Part, load_part

__version__ = "2.1.0"
__all__ = ["Check", "EngineError", "MATERIALS", "Part", "by_id", "check", "compare", "engine", "geom2d", "load_part",
           "materials", "mesh", "part", "recognition", "step"]
