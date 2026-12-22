"""Command line: ``python -m sheetmetal_checker part.step [options]``.

Examples::

    python -m sheetmetal_checker samples/tray.step
    python -m sheetmetal_checker samples/tray.step --material dc04 --volume 50000 --fix-all
    python -m sheetmetal_checker samples/u-channel.step --json result.json --plots figures/
    python -m sheetmetal_checker samples/tray.step --tooling tray-tooling
    python -m sheetmetal_checker --materials
"""
from __future__ import annotations

import argparse
import json
import os
import sys

from . import __version__
from .api import load_part
from .materials import MATERIALS
from .tooling import ToolingError


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m sheetmetal_checker",
                                 description="Check whether a sheet metal part (STEP) can be manufactured, how, and at what cost.")
    ap.add_argument("step", nargs="?", help="STEP file (AP203, AP214 or AP242)")
    ap.add_argument("-m", "--material", default="dc01", help="material id (see --materials), default dc01")
    ap.add_argument("-v", "--volume", type=float, default=20000, help="parts a year, default 20000")
    ap.add_argument("--years", type=float, default=5, help="years to write the tooling off, default 5")
    ap.add_argument("--laser-rate", type=float, default=110, help="laser cell rate per hour, default 110")
    ap.add_argument("--brake-rate", type=float, default=75, help="press brake rate per hour, default 75")
    ap.add_argument("--press-rate", type=float, default=120, help="stamping press rate per hour, default 120")
    ap.add_argument("-k", "--k-factor", type=float, default=None, help="override the DIN 6935 K-factor (0.1 to 0.5)")
    ap.add_argument("--fix-all", action="store_true", help="apply every suggested fix and show each pass")
    ap.add_argument("--json", metavar="FILE", help="write the summary as JSON")
    ap.add_argument("--plots", metavar="DIR", help="save the figures as PNG files in DIR")
    ap.add_argument("--tooling", metavar="DIR", help="design the strip and the die set (needs Node.js), explain them, and "
                                                     "save the STEP files, parts list, drawing and report in DIR")
    ap.add_argument("--layout", choices=["one", "two", "pair", "link", "single", "double", "cup1"],
                    help="with --tooling: this way of carrying the part instead of the cheapest")
    ap.add_argument("--materials", action="store_true", help="list the materials and exit")
    ap.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    a = ap.parse_args(argv)

    if a.materials:
        print(f"{'id':10s} {'name':42s} {'Rp':>5s} {'Rm':>5s} {'n':>5s} {'r-bar':>6s}")
        for m in MATERIALS:
            rbar = (m.r[0] + 2 * m.r[1] + m.r[2]) / 4
            print(f"{m.id:10s} {m.name:42s} {m.Rp:5.0f} {m.Rm:5.0f} {m.n:5.2f} {rbar:6.2f}")
        return 0
    if not a.step:
        ap.error("give a STEP file (or --materials)")
    if a.material not in {m.id for m in MATERIALS}:
        ap.error(f"unknown material {a.material!r}; see --materials")

    from .process import app_rates
    rates = app_rates(laser=a.laser_rate, brake=a.brake_rate, press=a.press_rate, years=a.years)
    part = load_part(a.step)
    kw = dict(rates=rates, k_factor=a.k_factor)
    results = part.fix_all(a.material, a.volume, **kw) if a.fix_all else [part.evaluate(a.material, a.volume, **kw)]
    for k, res in enumerate(results):
        if a.fix_all:
            print(f"\n--- pass {k + 1} of {len(results)} ---")
        print(res.report())
    final = results[-1]
    if a.json:
        with open(a.json, "w", encoding="utf-8") as fh:
            json.dump({"part": part.name, "passes": [r.summary() for r in results]}, fh, indent=1, ensure_ascii=False)
        print(f"\nSummary written to {a.json}")
    if a.plots and final.ok:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        from . import plots as P
        os.makedirs(a.plots, exist_ok=True)
        figs = {"part": lambda: P.plot_part(part), "flat-pattern": lambda: P.plot_flat_pattern(final),
                "strip-blank": lambda: P.plot_strip(final, "blank"), "strip-progressive": lambda: P.plot_strip(final, "prog"),
                "cost": lambda: P.plot_cost(final), "forces": lambda: P.plot_forces(final),
                "flow-curve": lambda: P.plot_flow_curves([a.material]), "yield-locus": lambda: P.plot_yield_locus(a.material)}
        if final.raw.ctx.get("draw"):
            figs["draw-plan"] = lambda: P.plot_draw_plan(final)
        for name, fn in figs.items():
            try:
                ax = fn()
                ax.figure.savefig(os.path.join(a.plots, f"{part.name}-{name}.png"), dpi=140, bbox_inches="tight")
                plt.close(ax.figure)
            except Exception as e:  # one figure failing should not stop the others
                print(f"figure {name} skipped: {e}", file=sys.stderr)
        print(f"Figures saved in {a.plots}")
    if a.tooling and final.ok:
        try:
            plan = final.plan_tooling(a.layout)
        except ToolingError as e:
            print(e, file=sys.stderr)
            return 1
        print("\n" + plan.report())
        for path in plan.save(a.tooling):
            print(f"wrote {path}")
    return 0 if final.ok else 2


if __name__ == "__main__":
    sys.exit(main())
