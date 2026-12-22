"""Axisymmetric drawn parts (cups, flanged cups): blank size, draw radii, holes and the
draw plan. Port of ``app/js/drawn.js``.

The blank diameter follows from constant surface area of the mid-surface
(D0 = sqrt(4 A / pi)) plus a trim allowance that covers the ears expected from planar
anisotropy; the draw plan uses the limiting draw ratio from the r-values.
"""
from __future__ import annotations

import math

from . import materials as Mt
from ._util import TAU, Rec, fmt, vcross, vdist, vdot, vlen, vmul, vperp, vsub


def _newell_len(P):
    x = y = z = 0.0
    n = len(P)
    for i in range(n):
        a, b = P[i], P[(i + 1) % n]
        x += (a[1] - b[1]) * (a[2] + b[2])
        y += (a[2] - b[2]) * (a[0] + b[0])
        z += (a[0] - b[0]) * (a[1] + b[1])
    return math.sqrt(x * x + y * y + z * z) / 2


def draw_setup(an, mat, over=None):
    over = over or {}
    walls = an.get("drawnWalls") or []
    if not walls:
        return None
    t = over.get("t") or an.t
    wall = max(walls, key=lambda w: w.d * w.h)
    ax = wall.axis
    d = wall.d
    ex = vperp(ax.d)
    ey = vcross(ax.d, ex)  # a fixed zero direction, so holes keep their angle

    def radial(p):
        q = vsub(p, ax.o)
        z = vdot(q, ax.d)
        return vlen(vsub(q, vmul(ax.d, z))), z, math.atan2(vdot(q, ey), vdot(q, ex))

    faces = an.faces
    skin_a = [f for f in faces if f.skin and f.side == an.sideA]
    skin_b = [f for f in faces if f.skin and f.side != an.sideA]
    Amid = (sum((f.area or 0) for f in skin_a) + sum((f.area or 0) for f in skin_b)) / 2
    punchR = dieR = None
    for f in faces:
        if f.skin and f.kind == "torus":
            tr = f.fit
            inner = tr.r
            if tr.R < d / 2:
                punchR = inner if punchR is None else min(punchR, inner)
            else:
                dieR = inner if dieR is None else min(dieR, inner)

    def is_cut(f, L):
        return bool(L.edges) and all(all(x.f == f.idx or not faces[x.f].skin for x in oe.e.faces) for oe in L.edges)

    loops = []
    for f in skin_a:
        for L in f.loops:
            if not is_cut(f, L) or len(L.pts) < 3:
                continue
            n = len(L.pts)
            c = [sum(p[k] for p in L.pts) / n for k in range(3)]
            rho_c, z_c, phi_c = radial(c)
            rr = [radial(p)[0] for p in L.pts]
            per = sum(vdist(p, L.pts[(i + 1) % n]) for i, p in enumerate(L.pts))
            A = _newell_len(L.pts) if f.kind == "plane" else (per / math.pi) ** 2 * math.pi / 4
            loops.append(Rec(face=f, L=L, c=c, rho=rho_c, phi=phi_c, z=z_c, rMean=sum(rr) / len(rr), rMax=max(rr), per=per, A=A))
    centred = [l for l in loops if l.rho < 0.1 * d]
    trim = max(centred, key=lambda l: l.rMean) if centred else None
    holes = []
    for i, l in enumerate([l for l in loops if l is not trim]):
        dh = l.per / math.pi
        loc = ("flange" if l.rho > d / 2 else "bottom") if l.face.kind == "plane" else "wall"
        Amid += l.A  # pierced after drawing: the blank is solid there
        wall_faces = list(dict.fromkeys(x.f for oe in l.L.edges for x in oe.e.faces if not faces[x.f].skin))
        holes.append(Rec(id="d" + str(i), loc=loc, d=dh, rho=l.rho, phi=l.phi, z=l.z, face=l.face.idx, wallFaces=wall_faces))

    def planar_axial(f):
        return f.kind == "plane" and abs(abs(vdot(f.n, ax.d)) - 1) < 1e-3

    cand = []
    for f in skin_a:
        if planar_axial(f):
            cand.append(Rec(f=f, r=[radial(p)[0] for L in f.loops for p in L.pts]))
    fl = [x for x in cand if x.r and min(x.r) > d / 2 - 1e-6]
    flange = max(fl, key=lambda x: max(x.r)) if fl else None
    bo = [x for x in cand if x.r and max(x.r) < d / 2 + 1e-6]
    bottom = max(bo, key=lambda x: max(x.r)) if bo else None
    flangeD = 2 * max(flange.r) if flange else None
    flange_in = min(flange.r) if flange else None
    bottom_out = max(bottom.r) if bottom else None
    for h in holes:
        if h.loc == "flange" and flange_in is not None:
            h.toRadius = h.rho - h.d / 2 - flange_in
            h.toEdge = flangeD / 2 - (h.rho + h.d / 2)
        if h.loc == "bottom" and bottom_out is not None:
            h.toRadius = bottom_out - (h.rho + h.d / 2)
            h.toEdge = None
    punchR0, dieR0 = punchR, dieR
    if over.get("punchR") is not None:
        if punchR0 is not None:
            for h in holes:
                if h.loc == "bottom" and h.get("toRadius") is not None:
                    h.toRadius -= over["punchR"] - punchR0
        punchR = over["punchR"]
    if over.get("dieR") is not None:
        if dieR0 is not None:
            for h in holes:
                if h.loc == "flange" and h.get("toRadius") is not None:
                    h.toRadius -= over["dieR"] - dieR0
        dieR = over["dieR"]
    D0 = math.sqrt(4 * Amid / math.pi)
    an_ = Mt.anisotropy(mat)
    rbar, dr = an_.rbar, an_.dr
    Dout = flangeD or (d + 2 * t)

    def ear_h(Db):
        return 0.0 if abs(dr) < 0.1 else 0.25 * abs(dr) * max(0.0, (Db - Dout) / 2)

    trim_allow = max(2 * t, 0.025 * D0)  # per side, for ears and an uneven rim
    Dblank = math.ceil((D0 + 2 * trim_allow) * 2) / 2
    if ear_h(Dblank) + 0.5 > trim_allow:
        trim_allow = ear_h(Dblank) + 0.5
        Dblank = math.ceil((D0 + 2 * trim_allow) * 2) / 2
    plan = Mt.draw_plan(mat, t, Dblank, d)
    zs = [radial(p)[1] for f in skin_a for L in f.loops for p in L.pts]
    H = (max(zs) - min(zs)) if zs else 0.0
    b1 = plan.stages[0].beta if plan.stages else 1
    pr = punchR if punchR is not None else 4 * t
    thin = (0.06 + 0.14 * min(1.2, b1 / plan.b1) ** 3) * (1 + 0.3 * max(0.0, (4 * t - pr) / (4 * t)))
    earing = None if abs(dr) < 0.1 else Rec(pos="0° and 90° to rolling" if dr > 0 else "45° to rolling", h=ear_h(Dblank))
    out = Rec(t=t, axis=ax, d=d, h=wall.h, H=H, punchR=punchR, dieR=dieR, punchR0=punchR0, dieR0=dieR0, flangeD=flangeD,
              D0=D0, Dblank=Dblank, trimAllow=trim_allow, holes=holes, trimLoop=trim, thin=thin, rbar=rbar, dr=dr,
              earing=earing, wallStrain=math.log(d / Dblank))
    out.update(plan)
    return out


def drawn_design(an, dr):
    """Design object for a drawn part: the flat blank is a disc."""
    n, r = 120, dr.Dblank / 2
    pts = [[r * math.cos(TAU * i / n), r * math.sin(TAU * i / n)] for i in range(n)]
    return Rec(t=dr.get("t") or an.t, bends=[], subtree={}, outer=[Rec(pts=pts, tags=[-1] * n, segs=[])], inner=[],
               facePolys={}, an=an, pafm=set(h.id for h in dr.holes), reliefs=[], matId=None, tNew=None, drawn=True)


def draw_checks(dr, ctx, push, SRC):
    t, mat = ctx.t, ctx.mat
    d_min = Mt.min_punch_dia(mat, t)
    for h in dr.holes:
        lab = f"Hole Ø{fmt(h.d, 2)} in the {h.loc}"
        where = Rec(faces3=h.wallFaces)
        if h.d < max(d_min, t):
            small = h.d < d_min
            push(Rec(code="hole-small", sev="major" if small else "minor",
                     title=f"{lab} is smaller than {'the minimum punch' if small else 'the thickness'}",
                     detail=f"Minimum punchable diameter in {fmt(t, 2)} mm {mat.short} is about Ø{fmt(max(d_min, t), 2)}.",
                     src=SRC["holeDia"], where=where))
        if h.get("toRadius") is not None and h.toRadius < 2 * t:
            push(Rec(code="hole-bend", sev="major" if h.toRadius < t else "minor",
                     title=f"{lab} is {fmt(h.toRadius, 2)} mm from the {'die' if h.loc == 'flange' else 'punch'} radius",
                     detail="Holes closer than 2 t to the start of a drawn radius distort when the radius is restruck. Keep 2 t or more, or pierce after the restrike.",
                     src=SRC["holeBend"], where=where))
        if h.get("toEdge") is not None and h.toEdge < 2 * t:
            push(Rec(code="hole-edge", sev="major" if h.toEdge < t else "minor",
                     title=f"{lab} is {fmt(h.toEdge, 2)} mm from the flange edge",
                     detail="Below 2 t the flange edge bulges when the hole is pierced.", src=SRC["holeEdge"], where=where))
        if h.loc == "wall":
            push(Rec(code="hole-wall", sev="minor", title=f"{lab} needs a cam-pierce station",
                     detail="Side holes in a drawn wall are pierced horizontally with a cam after drawing.",
                     src="Stamping die practice", where=where))
    if len(dr.stages) > 1:
        push(Rec(code="draw-stages", sev="major" if len(dr.stages) > 2 else "minor",
                 title=f"Draw ratio {fmt(dr.beta, 2)} needs {len(dr.stages)} draws",
                 detail=(f"Blank Ø{fmt(dr.Dblank, 1)} mm onto a Ø{fmt(dr.d, 1)} mm punch. One draw manages about {fmt(dr.b1, 2)} in "
                         f"{mat.short} (LDR {fmt(dr.ldr, 2)} from r̄ = {fmt(dr.rbar, 2)}); each redraw about {fmt(dr.bn, 2)}. Each extra draw "
                         "adds a station and about 10 % to the die cost; a shallower shell or a larger diameter removes draws."),
                 src=SRC["draw"]))
    if dr.relT < 1.5:
        push(Rec(code="draw-wrinkle", sev="major" if dr.relT < 0.5 else "minor",
                 title=f"Thin blank for drawing (100·t/D0 = {fmt(dr.relT, 2)})",
                 detail="Below about 1.5 the flange wrinkles without a blank holder; below 0.5 even a blank holder needs draw beads and careful pressure control.",
                 src="Relative blank thickness 100·t/D0 (wrinkling limit); Siebel blank-holder pressure",
                 fixes=[Rec(label="Plan a blank holder", note=f"about {fmt(dr.pBH, 1)} MPa, {fmt(dr.BHF / 1000, 0)} kN (Siebel)")]))
    if dr.punchR is not None and dr.punchR < 4 * t:
        R = math.ceil(8 * t) / 2
        push(Rec(code="draw-radius", sev="major" if dr.punchR < 2 * t else "minor",
                 title=f"Punch radius {fmt(dr.punchR, 1)} mm is tight (< 4 t)",
                 detail="The bottom corner is where drawn cups tear. Use 4–10 t, or add a restrike to size a small radius after drawing.",
                 src="Deep drawing design rules (punch radius 4–10 t)",
                 fixes=[Rec(label=f"Set punch radius {fmt(R, 1)} mm", mod=Rec(type="drawR", which="punch", R=R))]))
    if dr.dieR is not None and dr.dieR < 5 * t:
        R = math.ceil(10 * t) / 2
        push(Rec(code="draw-radius-die", sev="major" if dr.dieR < 3 * t else "minor",
                 title=f"Die radius {fmt(dr.dieR, 1)} mm is tight (< 5 t)",
                 detail="A small die radius raises the drawing force and can tear the wall. Use 5–10 t; size the final radius with a restrike.",
                 src="Deep drawing design rules (die radius 5–10 t)",
                 fixes=[Rec(label=f"Set die radius {fmt(R, 1)} mm", mod=Rec(type="drawR", which="die", R=R))]))
    if dr.earing:
        push(Rec(code="earing", sev="info", title=f"Earing expected (Δr = {fmt(dr.dr, 2)})",
                 detail=(f"Planar anisotropy makes {'four ears at 0° and 90°' if dr.dr > 0 else 'four ears at 45°'} to the rolling direction, "
                         f"about {fmt(dr.earing.h, 1)} mm high. The blank carries {fmt(dr.trimAllow, 1)} mm a side to trim them off."),
                 src="Earing and planar anisotropy Δr = (r0 + r90 − 2r45)/2"))
    z = Mt.flc_zone(mat, t, -math.log(1 - dr.thin), 0)
    if z.zone != "safe":
        push(Rec(code="draw-thin", sev="critical" if z.zone == "fail" else "major",
                 title=f"Thinning at the punch radius about {fmt(dr.thin * 100, 0)} %",
                 detail=f"Plane-strain point close to FLC0 = {fmt(Mt.flc0(mat, t) * 100, 0)} %. Reduce the first-draw ratio or increase the punch radius.",
                 src=SRC["flc"]))
