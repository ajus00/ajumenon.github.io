"""One call from the recognised part and the settings to every result the app shows.

Port of ``app/js/pipeline.js``::

    base = prepare(an)                                   # editable design (flat-pattern parts)
    res  = evaluate(an, base, {"matId": "dc01", "volume": 20000, "mods": []})

``evaluate`` applies the design changes (``mods``), measures the flat pattern, nests the
blank and the progressive-die strip, runs the design rules, plans the die stations,
computes forces and costs every manufacturing route.
"""
from __future__ import annotations

import math
from collections import OrderedDict

from . import materials as Mt
from ._util import Rec, jround
from .drawn import draw_setup, drawn_design
from .process import forces, process_options, recommend, station_plan, summarise
from .rules import apply_mods, build_design, measure, run_checks, verdict
from .strip import optimise_strip

_strip_cache: "OrderedDict[tuple, Rec]" = OrderedDict()


def _cached_strip(P, t, kind, penkey, **opts):
    key = (kind, len(P), tuple((jround(p[0] * 100), jround(p[1] * 100)) for p in P), t, penkey)
    hit = _strip_cache.get(key)
    if hit is not None:
        _strip_cache.move_to_end(key)
        return hit
    r = optimise_strip(P, **opts)
    _strip_cache[key] = r
    if len(_strip_cache) > 60:
        _strip_cache.popitem(last=False)
    return r


def prepare(an):
    """Editable design for a bent or flat sheet part; ``None`` for drawn parts and non-sheet bodies."""
    if an.isSheet and an.get("flat") and not an.get("drawnWalls"):
        return build_design(an)
    return None


def _flatten(mods):
    out = []
    for m in mods or []:
        if isinstance(m, (list, tuple)):
            out.extend(x for x in m if x)
        elif m:
            out.append(m)
    return out


def evaluate(an, base, settings):
    """Every result for one set of settings.

    ``settings`` keys: ``matId`` (material id, see :data:`materials.MATERIALS`),
    ``volume`` (parts a year), ``mods`` (list of design changes from the findings'
    fixes), ``kOverride`` (K-factor, optional) and ``rates`` (machine-hour rates, optional).
    """
    st = Rec(settings)
    flat = _flatten(st.get("mods"))
    mat_mod = [m for m in flat if m["type"] == "material"]
    t_mod = [m for m in flat if m["type"] == "thickness"]
    mat = Mt.by_id(mat_mod[-1]["id"] if mat_mod else st.get("matId", "dc01"))
    t = t_mod[-1]["t"] if t_mod else an.t
    ctx = Rec(t=t, mat=mat, rdAngle=None, kOverride=st.get("kOverride"), draw=None, rates=st.get("rates") or None)
    if not an.isSheet:
        issues = run_checks(Rec(an=an), None, ctx)
        return Rec(ok=False, ctx=ctx, issues=issues, verdict=verdict(issues))
    if an.get("drawnWalls"):
        over = {"t": t}
        for m in flat:
            if m["type"] == "drawR":
                over["punchR" if m.get("which") == "punch" else "dieR"] = m["R"]
        ctx.draw = draw_setup(an, mat, over)
        design = drawn_design(an, ctx.draw)
    else:
        design = apply_mods(base, flat, ctx)
    meas = measure(design, ctx)
    # strips: rolling direction along the strip; penalise layouts that put tight bends along the grain
    outer = meas.shape.outer
    lim = Mt.bend_limits(mat, t, True)
    risky = [b for b in design.bends if b.R < 2 * lim.Rmin + t]

    def pen(deg):
        s = 0.0
        for b in risky:
            a = math.atan2(b.dir[1], b.dir[0]) + deg * math.pi / 180
            s += 0.04 if abs(math.cos(a)) > 0.707 else 0
        return s

    penkey = ",".join(str(b.id) for b in risky)
    blank = _cached_strip(outer, t, "blank", penkey, bridge=max(1.2 * t, 1), edge=max(1.2 * t, 1), two_row=True,
                          rd_penalty=pen)
    prog = _cached_strip(outer, t, "prog", penkey, bridge=max(1.5 * t, 1.5), edge=max(1.5 * t, 1.5), two_row=False,
                         carrier=max(6, 4 * t + 4), rd_penalty=pen)
    ctx.rdAngle = -blank.best.deg * math.pi / 180
    issues = run_checks(design, meas, ctx)
    ver = verdict(issues)
    S = summarise(an, design, meas, ctx)
    stations = station_plan(S, design, meas, ctx)
    frc = forces(S, design, meas, stations)
    octx = Rec(ctx)
    octx.issues = issues
    opts = process_options(S, design, meas, Rec(blank=blank, prog=prog), stations, frc, octx)
    rec = recommend(opts, st.get("volume", 20000))
    return Rec(ok=True, ctx=ctx, mat=mat, t=t, design=design, meas=meas, issues=issues, verdict=ver,
               strips=Rec(blank=blank, prog=prog), S=S, stations=stations, frc=frc, opts=opts, rec=rec)
