"""Command line: ``python -m sheetmetal_checker part.step [options]``.

Examples::

    python -m sheetmetal_checker samples/faulty.step
    python -m sheetmetal_checker samples/faulty.step --accept-all --out faulty-checked
    python -m sheetmetal_checker samples/tray.step -m dc04 -v 50000 --plots figures
    python -m sheetmetal_checker new.step --old old.step
    python -m sheetmetal_checker --materials

The exit code is 0 when the part can be made, 2 when tooling has to be asked or it cannot be made, 1 for an error.
"""
from __future__ import annotations

import argparse
import json
import os
import sys

from . import __version__
from .engine import EngineError, check
from .materials import MATERIALS, anisotropy


def _plots(res, folder: str, path: str) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from . import plots as P
    from .part import load_part
    os.makedirs(folder, exist_ok=True)
    figs = {}
    if res.price is not None:
        figs["price"] = lambda: P.plot_cost(res)
    if res.strip and res.strip["possible"]:
        figs["forces"] = lambda: P.plot_forces(res)
    if res.data.get("drawn"):
        figs["draw-plan"] = lambda: P.plot_draw_plan(res)
    try:
        part = load_part(path)
        figs["part"] = lambda: P.plot_part(part)
    except Exception:  # the plain Python reader takes fewer files than the engine
        pass
    for name, fn in figs.items():
        ax = fn()
        ax.figure.savefig(os.path.join(folder, f"{res.name}-{name}.png"), dpi=140, bbox_inches="tight")
        plt.close(ax.figure)


def _pair(text: str) -> tuple[str, float]:
    kind, _, value = text.partition("=")
    try:
        return kind, float(value)
    except ValueError:
        raise ValueError(f"A tolerance reads KIND=X, for example hole-bend=0.2, not {text}.") from None


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m sheetmetal_checker",
                                 description="Can a sheet metal part (STEP) be made, what has to change, at what price, "
                                             "with which strip and die, and why.")
    ap.add_argument("step", nargs="?", help="STEP file (AP203, AP214 or AP242)")
    ap.add_argument("-m", "--material", default="dc01", help="material id (see --materials), default dc01")
    ap.add_argument("-v", "--volume", type=float, default=20000, help="parts a year, default 20000")
    ap.add_argument("-a", "--accept-all", action="store_true", help="accept every necessary change first")
    ap.add_argument("--accept", action="append", default=[], metavar="TEXT",
                    help="accept the change whose text starts like this; may be given more than once")
    ap.add_argument("-o", "--out", metavar="DIR", help="save the report, the page to sign, flat pattern, strip and die "
                                                       "(STEP), parts list and all data in DIR")
    ap.add_argument("--old", metavar="FILE", help="compare with an older STEP file of the part")
    ap.add_argument("--old-changed", action="store_true",
                    help="its die is made for the old version with the changes it needed, not for the file as drawn")
    ap.add_argument("--process", metavar="ID", help="plan this way of making it instead of the cheapest")
    ap.add_argument("-l", "--layout", metavar="ID", help="carry the part through the die this way")
    ap.add_argument("--tol", action="append", default=[], metavar="KIND=X",
                    help="also judge this tolerance, plus or minus X, for example hole-bend=0.2; may be given more than once")
    ap.add_argument("--general", metavar="M", help="the general tolerance of the title block: f, m, c or v of ISO 2768")
    ap.add_argument("--shop", metavar="FILE", help="your own numbers (rates, prices, presses, grades, limits, sizes, tolerances), as saved by the app")
    ap.add_argument("-k", "--k-factor", type=float, default=None, help="use this K-factor instead of DIN 6935")
    ap.add_argument("--inch", action="store_true", help="the numbers in the file are inches")
    ap.add_argument("--rules", action="store_true", help="also list every rule with formula, numbers and source")
    ap.add_argument("--json", action="store_true", help="print all data as JSON instead of text")
    ap.add_argument("--plots", metavar="DIR", help="save figures as PNG files in DIR (needs Matplotlib)")
    ap.add_argument("--materials", action="store_true", help="list the materials and exit")
    ap.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    a = ap.parse_args(argv)

    if a.materials:
        print(f"{'id':10s} {'name':42s} {'Rp':>5s} {'Rm':>5s} {'n':>5s} {'r-bar':>6s}")
        for m in MATERIALS:
            print(f"{m.id:10s} {m.name:42s} {m.Rp:5.0f} {m.Rm:5.0f} {m.n:5.2f} {anisotropy(m).rbar:6.2f}")
        return 0
    if not a.step:
        ap.error("give a STEP file (or --materials)")
    try:
        res = check(a.step, a.material, a.volume, accept=a.accept, accept_all=a.accept_all, process=a.process,
                    layout=a.layout, tolerances=[_pair(x) for x in a.tol], general=a.general, shop=a.shop, old=a.old,
                    old_changed=a.old_changed, k_factor=a.k_factor, inch=a.inch)
        print(json.dumps(res.data, ensure_ascii=False, indent=1) if a.json else res.text(a.rules))
        saved = res.save(a.out) if a.out else []
        if a.plots:
            _plots(res, a.plots, a.step)
    except (EngineError, OSError, ValueError) as e:
        print(e, file=sys.stderr)
        return 1
    if saved and not a.json:
        print(f"\nSaved in {a.out}: {', '.join(p.name for p in saved)}")
    return 0 if res.answer in ("yes", "if") else 2


if __name__ == "__main__":
    sys.exit(main())
