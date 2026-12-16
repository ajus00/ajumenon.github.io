"""The Python port must give the same results as the web app (JavaScript) on every sample.

The reference files in ``tests/reference`` are written by ``tests/js/export_reference.mjs``,
which runs the app's own engine under Node. Text (findings, station names, route names,
reasons) must match exactly; numbers to a relative 1e-6.
"""
import json
import math
from pathlib import Path

import pytest

from sheetmetal_checker import load_part, materials as Mt
from sheetmetal_checker.api import summary

HERE = Path(__file__).resolve().parent
REF = HERE / "reference"
SAMPLES = HERE.parents[1] / "samples"
NAMES = sorted(p.stem for p in REF.glob("*.json") if p.stem != "materials")


def diff(a, b, path="", rel=1e-6, out=None):
    """List of differences between two JSON-like values."""
    out = [] if out is None else out
    if isinstance(a, bool) or isinstance(b, bool) or a is None or b is None:
        if a != b:
            out.append(f"{path}: {a!r} != {b!r}")
    elif isinstance(a, (int, float)) and isinstance(b, (int, float)):
        if not (math.isclose(a, b, rel_tol=rel, abs_tol=1e-9) or (math.isinf(a) and a == b)):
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


@pytest.fixture(scope="module", params=NAMES)
def case(request):
    ref = json.loads((REF / f"{request.param}.json").read_text())
    part = load_part(SAMPLES / f"{request.param}.step")
    return ref, part


def test_recognition(case):
    ref, part = case
    a = ref["analysis"]
    an = part.analysis
    got = {"isSheet": an.isSheet, "t": an.t, "formedFraction": an.formedFraction, "faces": len(an.faces),
           "bends": [{"id": b.id, "Ri": b.Ri, "angle": b.angle, "length": b.length, "direction": b.direction,
                      "Kf": b.Kf, "BA": b.BA} for b in (an.get("bends") or [])],
           "drawnWalls": len(an.get("drawnWalls") or []),
           "flatOuter": len(an.flat.outer) if an.get("flat") else 0,
           "flatInner": len(an.flat.inner) if an.get("flat") else 0}
    # formedFraction comes from mesh areas (a different triangulator), so it gets a looser check
    assert abs(got.pop("formedFraction") - a.pop("formedFraction")) < 2e-3
    assert diff(got, a) == []


def test_fix_loop_matches_app(case):
    ref, part = case
    passes = part.fix_all(material=ref["settings"]["matId"], volume=ref["settings"]["volume"])
    assert [p.score for p in passes] == [p["verdict"]["score"] for p in ref["passes"]]
    for k, (res, want) in enumerate(zip(passes, ref["passes"])):
        got = summary(res.raw, ref["settings"]["volume"])
        want = {key: val for key, val in want.items() if key != "mods"}
        problems = diff(got, want, f"pass{k}")
        assert problems == [], "\n".join(problems[:40])


def test_materials_physics():
    ref = json.loads((REF / "materials.json").read_text())
    got = []
    for m in Mt.MATERIALS:
        fm = Mt.flow_model(m)
        an = Mt.anisotropy(m)
        p = Mt.draw_plan(m, 1, 120, 50)
        got.append({
            "id": m.id, "rbar": an.rbar, "dr": an.dr, "K": fm.K, "e0": fm.e0,
            "sigma": [fm.sigma(e) for e in (0, 0.05, 0.2, 0.5)], "ldr": Mt.ldr(m),
            "flc0": [Mt.flc0(m, t) for t in (0.5, 1, 2, 4)],
            "flcAt": [Mt.flc_curve(m, 1.5).at(e2) for e2 in (-0.2, 0, 0.1, 0.3)],
            "bend": [[Mt.bend_limits(m, t, False).Rmin, Mt.bend_limits(m, t, True).Rmin] for t in (0.5, 1, 2, 3, 6)],
            "spring": [[s.dAng, s.over, s.Rf] for s in (Mt.springback(m, t, R, a) for t, R, a in
                                                       ((1, 1, 90), (2, 4, 90), (1.5, 10, 45)))],
            "vdie": [[v.V, v.Rair, v.vMin] for v in (Mt.pick_v_die(m, t, R) for t, R in ((1, 1), (2, 3), (3, 10)))],
            "laser": [Mt.laser_speed(m.cutSpeed, t) for t in (0.8, 1.5, 3, 6, 12, 30)],
            "plan": {"beta": p.beta, "F": p.F, "BHF": p.BHF, "stages": [[s["from"], s.to, s.beta] for s in p.stages]},
        })
    problems = diff(got, ref, rel=1e-12)
    assert problems == [], "\n".join(problems[:40])
