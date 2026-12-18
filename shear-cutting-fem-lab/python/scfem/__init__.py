"""scfem: Python interface to Shear Cutting FEM Lab.

Explicit finite-element simulation of punching and blanking of high-strength steel sheet, tool
edge design, wear evolution and production life. The solver is the same code as the web app.

    import scfem
    with scfem.Lab() as lab:
        res = lab.simulate(material="dp980", thickness=2.0, clearance=10,
                           punch=scfem.Chamfer(0.1, 45), quality="fast")
        print(res.summary)
        res.plot_field("eps")
"""
from ._version import __version__
from .engine import Lab, Result, Result3D, LifeStudy, Sharp, Radius, Chamfer, DoubleChamfer, Drawn

__all__ = ["Lab", "Result", "Result3D", "LifeStudy", "Sharp", "Radius", "Chamfer", "DoubleChamfer", "Drawn", "__version__"]
