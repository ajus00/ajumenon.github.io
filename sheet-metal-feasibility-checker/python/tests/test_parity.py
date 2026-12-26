"""The plain Python modules must read the parts, and calculate the physics, like the web app's engine.

The reference files in ``tests/reference`` are written by ``tests/js/export_reference.mjs``, which runs the engine under
Node. Every flat and bent part and round cup of the repository's test set is compared; parts with collars, embosses,
half shears, louvres, lanced tabs, rounded edges and drawn pans are read by the engine alone.
"""
import json
import math
from pathlib import Path

import pytest

from sheetmetal_checker import load_part, materials as Mt

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
PARTS = json.loads((HERE / "reference" / "parts.json").read_text(encoding="utf-8"))


def diff(a, b, path="", rel=1e-6, out=None):
    """List of differences between two JSON-like values."""
    out = [] if out is None else out
    if isinstance(a, bool) or isinstance(b, bool) or a is None or b is None:
        if a != b:
            out.append(f"{path}: {a!r} != {b!r}")
    elif isinstance(a, (int, float)) and isinstance(b, (int, float)):
        if not math.isclose(a, b, rel_tol=rel, abs_tol=1e-9):
            out.append(f"{path}: {a!r} != {b!r}")
    elif isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b:
                out.append(f"{path}.{k}: missing on one side")
            else:
                diff(a[k], b[k], f"{path}.{k}", rel, out)
    elif isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            out.append(f"{path}: length {len(a)} != {len(b)}")
        for i, (x, y) in enumerate(zip(a, b)):
            diff(x, y, f"{path}[{i}]", rel, out)
    elif a != b:
        out.append(f"{path}: {a!r} != {b!r}")
    return out


@pytest.mark.parametrize("name", PARTS)
def test_reading(name):
    want, an = PARTS[name], load_part(ROOT / name).analysis
    got = {"isSheet": bool(an.isSheet), "t": an.get("t"), "faces": len(an.faces)}
    if want["isSheet"]:
        fl = an.flat
        got.update(bends=[{k: b[k] for k in ("id", "Ri", "angle", "length", "direction", "Kf", "BA")} for b in an.bends],
                   drawnWalls=len(an.drawnWalls),
                   flat={"outer": len(fl.outer), "inner": len(fl.inner), "area": fl.area, "cut": fl.cutLength})
    else:
        want = {k: want[k] for k in got}
    assert diff(got, want) == []


def test_material_physics():
    want = json.loads((HERE / "reference" / "materials.json").read_text(encoding="utf-8"))
    assert [m["id"] for m in want] == [m.id for m in Mt.MATERIALS]

    def plan(m, t, D0, d):
        p = Mt.draw_plan(m, t, D0, d)
        return {**{k: p[k] for k in ("beta", "one", "bn", "F", "pBH", "BHF", "relT", "rimT")},
                "stages": [[s["from"], s.to, s.beta, s.lim] for s in p.stages]}

    own = [{"t": 2, "R": 2, "angle": 90, "vals": [1.8, 2.1, 1.9]}]
    got = []
    for m in Mt.MATERIALS:
        flow, an = Mt.flow_model(m), Mt.anisotropy(m)
        got.append({
            **m, "rbar": an.rbar, "dr": an.dr, "K": flow.K, "e0": flow.e0,
            "sigma": [flow.sigma(e) for e in (0, 0.05, 0.2, 0.5)], "fast": flow.sigma(0.1, 30), "ldr": Mt.ldr(m),
            "flc0": [Mt.flc0(m, t) for t in (0.5, 1, 2, 4)],
            "flcAt": [Mt.flc_curve(m, 1.5).at(e) for e in (-0.2, 0, 0.1, 0.3)],
            "bend": [[Mt.bend_limits(m, t, False).Rmin, Mt.bend_limits(m, t, True).Rmin] for t in (0.5, 1, 2, 3, 6)],
            "spring": [[s.dAng, s.over, s.Rf] for s in (Mt.springback(m, *q) for q in ((1, 1, 90), (2, 4, 90), (1.5, 10, 45)))],
            "band": [[s.lo, s.hi, s.mid, s.half, s.own, s.strike, s.free, s.held] for s in
                     (Mt.spring_band(m, *q) for q in ((1, 1, 90, None), (2, 4, 90, None), (1.5, 10, 45, None), (3, 3, 90, own)))],
            "vdie": [[v.V, v.Rair, v.vMin] for v in (Mt.pick_v_die(m, t, R) for t, R in ((1, 1), (2, 3), (3, 10)))],
            "force": [Mt.bend_force(m, 2, 100, 16, "v"), Mt.bend_force(m, 2, 100, 16, "u"),
                      Mt.bend_force(m, 2, 100, 16, "wipe"), Mt.cut_force(m, 2, 100), Mt.min_punch_dia(m, 2)],
            "laser": [Mt.laser_speed(m.cutSpeed, t) for t in (0.8, 1.5, 3, 6, 12, 30)],
            "plans": [plan(m, *q) for q in ((1, 120, 50), (1, 80, 50), (0.5, 307, 100), (3, 300, 90))],
        })
    problems = diff(got, want, rel=1e-12)
    assert problems == [], "\n".join(problems[:40])


def test_k_factor_and_body():
    part = load_part(ROOT / "samples" / "l-bracket.step", k_factor=0.4)
    assert part.bends[0].Kf == 0.4
    with pytest.raises(ValueError, match="Not a STEP file"):
        load_part(ROOT / "tests" / "parts" / "18-not-a-step.step")
