"""Design model (flat pattern + bends + holes), design modifications (the one-click
fixes) and the design-rule checks. Port of ``app/js/rules.js``.

Severity scale and score: every finding is ``critical`` (-25), ``major`` (-10),
``minor`` (-3) or ``info`` (0) from a score of 100.
"""
from __future__ import annotations

import math

import shapely
from shapely.geometry import Polygon

from . import geom2d as G
from . import materials as Mt
from ._util import D2R, INF, Rec, fmt, jnum, jround
from .drawn import draw_checks
from .recognition import k_factor_din

STD_T = [0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1.0, 1.2, 1.25, 1.5, 1.6, 2.0, 2.5, 3.0, 4.0, 5.0, 6.0, 8.0, 10, 12, 15, 20]
STD_PUNCH = [1, 1.5, 2, 2.5, 3, 3.2, 3.4, 3.5, 4, 4.2, 4.3, 4.5, 5, 5.3, 5.5, 6, 6.4, 6.6, 7, 8, 8.4, 9, 10, 10.5, 11, 12,
             13, 14, 15, 16, 17, 18, 20, 22, 25, 28, 30, 32, 35, 38, 40, 45, 50]
STD_RADII = [0.2, 0.5, 0.6, 0.8, 1, 1.2, 1.5, 1.6, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30]


def _sub(a, b):
    return [a[0] - b[0], a[1] - b[1]]


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1]


def _addm(a, b, k):
    return [a[0] + b[0] * k, a[1] + b[1] * k]


# ---------- base design from the analysis ----------
def build_design(an):
    """Editable design model: bends (radius, angle, K, BA, bend lines in the flat),
    outer outline and holes of the flat pattern, and the flat face polygons."""
    node = an.unfold.node
    bends = []
    for b in an.bends:
        if not b.get("flat"):
            continue
        bends.append(Rec(id=b.id, R=b.Ri, R0=b.Ri, angle=b.angle, K=b.Kf, BA=b.BA, BA0=b.BA, length=b.length,
                         dir=b.flat.dir, u=b.flat.u, entry=b.flat.entry, exit=b.flat.exit, parentFace=b.get("parentFace"),
                         childFace=b.get("childFace"), node=b.get("node"), direction=b.direction, sideAInner=b.sideAInner,
                         faces=b.faces, partnerFaces=b.partnerFaces))
    subtree = {b.id: set() for b in bends}
    for fi in node.keys():
        for bid in an.chainOf(fi):
            if bid in subtree:
                subtree[bid].add(fi)
    outer = [Rec(pts=L.pts, tags=L.tags, segs=L.segs) for L in an.flat.outer]
    inner = [Rec(id="h" + str(i), pts=L.pts, tags=L.tags, segs=L.segs) for i, L in enumerate(an.flat.inner)]
    face_polys = {}
    for fi, ff in an.flat.faces.items():
        if not ff.loops:
            continue
        L = max(ff.loops, key=lambda l: abs(l.A))
        face_polys[fi] = Rec(kind=ff.kind, pts=L.pts[::-1] if L.A < 0 else L.pts)
    for h in inner:
        h.wallFaces = list(dict.fromkeys(x for x in (an.flat.bsegs[i].other for i in h.segs) if x is not None))
    return Rec(t=an.t, bends=bends, subtree=subtree, outer=outer, inner=inner, facePolys=face_polys, an=an)


# ---------- modifications ----------
def apply_mods(base, mods0, ctx):
    """Apply design modifications to a copy of ``base``.

    Modification types: ``bendRadius`` {bend, R}, ``allRadius`` {R}, ``extendFlange``
    {bend, by}, ``moveHole`` {hole, dx, dy}, ``resizeHole`` {hole, d}, ``relief``
    {bend, end, w, d}, ``pierceAfterForm`` {hole}, ``material`` {id}, ``thickness`` {t}.
    """
    t = ctx.t
    mods = _flat_mods(mods0)
    bend_mods = {}
    for m in mods:
        if m["type"] == "allRadius":
            for b in base.bends:
                bend_mods[b.id] = m["R"]
        if m["type"] == "bendRadius":
            bend_mods[m["bend"]] = m["R"]
    bends = []
    for b in base.bends:
        nb = Rec(b)
        R = bend_mods.get(b.id, b.R0)
        nb.R = R
        nb.K = ctx.kOverride if ctx.get("kOverride") is not None else k_factor_din(R, t)
        nb.BA = b.angle * D2R * (R + nb.K * t)
        dR = R - b.R0
        nb.delta = dR * (math.tan(b.angle * D2R / 2) if b.angle <= 90.01 else 1)
        nb.shift = nb.BA - b.BA0 - 2 * nb.delta
        nb.scale = nb.BA / b.BA0 if b.BA0 > 0 else 1
        nb.modified = abs(dR) > 1e-9 or abs(nb.BA - b.BA0) > 1e-9
        bends.append(nb)
    ext = [m for m in mods if m["type"] == "extendFlange"]

    def nperp(b):
        return [-b.dir[1], b.dir[0]]

    def on_line(b, line, p):
        n = nperp(b)
        if abs(_dot(_sub(p, line[0]), n)) > 1e-3:
            return False
        z = _dot(_sub(p, line[0]), b.dir)
        return -1e-3 < z < b.length + 1e-3

    def base_bend(bid):
        return next((x for x in base.bends if x.id == bid), None)

    exit_smax = {}
    for e in ext:
        b = base_bend(e["bend"])
        fp = base.facePolys.get(b.childFace)
        if not fp:
            continue
        exit_smax[e["bend"]] = max(_dot(_sub(p, b.exit[0]), b.u) for p in fp.pts)

    def move_v(p, fi, is_hole):
        d = [0.0, 0.0]
        for b in bends:
            if not b.modified:
                continue
            if fi in base.subtree[b.id]:
                d = _addm(d, b.u, b.shift)
                if on_line(b, b.exit, p):
                    d = _addm(d, b.u, b.delta)
            elif fi == b.node:
                s = _dot(_sub(p, b.entry[0]), b.u)
                d = _addm(d, b.u, -b.delta + s * (b.scale - 1))
            elif on_line(b, b.entry, p):
                d = _addm(d, b.u, -b.delta)
        if not is_hole:
            for e in ext:
                b = base_bend(e["bend"])
                if not b or fi != b.childFace:
                    continue
                smax = exit_smax.get(e["bend"])
                if smax is None:
                    continue
                s = _dot(_sub(p, b.exit[0]), b.u)
                tol = min(2 * t, 0.3 * smax)
                if s >= smax - tol:
                    d = _addm(d, b.u, e["by"])
        return [p[0] + d[0], p[1] + d[1]]

    def mv_loop(L, is_hole):
        return [move_v(p, L.tags[k], is_hole) for k, p in enumerate(L.pts)]

    outer = [Rec(L, pts=mv_loop(L, False)) for L in base.outer]
    inner = [Rec(L, pts=mv_loop(L, True)) for L in base.inner]
    face_polys = {fi: Rec(fp, pts=[move_v(p, fi, False) for p in fp.pts]) for fi, fp in base.facePolys.items()}

    def shift_of(fi):
        d = [0.0, 0.0]
        for b in bends:
            if b.modified and fi in base.subtree[b.id]:
                d = _addm(d, b.u, b.shift)
        return d

    for b in bends:
        sh = shift_of(b.node)
        e0 = [[p[0] + sh[0] - b.u[0] * b.delta, p[1] + sh[1] - b.u[1] * b.delta] for p in b.entry]
        b.entry = e0
        b.exit = [_addm(p, b.u, b.BA) for p in e0]
        b.center = [_addm(e0[0], b.u, b.BA / 2), _addm(e0[1], b.u, b.BA / 2)]
    pafm = set()
    for m in mods:
        h = next((x for x in inner if x.id == m.get("hole")), None)
        if m["type"] == "moveHole" and h is not None:
            h.pts = [[p[0] + m["dx"], p[1] + m["dy"]] for p in h.pts]
        if m["type"] == "resizeHole" and h is not None:
            c = G.centroid(h.pts)
            f = G.fit_circle(h.pts)
            r0 = f["r"] if f else math.sqrt(abs(G.area(h.pts)) / math.pi)
            k = (m["d"] / 2) / r0
            h.pts = [[c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k] for p in h.pts]
        if m["type"] == "pierceAfterForm":
            pafm.add(m["hole"])
    rel = [m for m in mods if m["type"] == "relief"]
    if rel and outer:
        try:
            poly = Polygon([tuple(p) for p in outer[0].pts], [[tuple(p) for p in h.pts] for h in inner])
            if not poly.is_valid:
                poly = shapely.make_valid(poly)
            cuts = []
            for m in rel:
                b = next((x for x in bends if x.id == m["bend"]), None)
                if b is None:
                    continue
                out = [-b.dir[0], -b.dir[1]] if m["end"] == 0 else b.dir
                E = b.entry[0] if m["end"] == 0 else b.entry[1]
                a = _addm(E, b.u, -m["d"])
                c = _addm(E, b.u, b.BA + 0.01)
                cuts.append(Polygon([tuple(_addm(a, out, -0.01)), tuple(_addm(a, out, m["w"])), tuple(_addm(c, out, m["w"])), tuple(_addm(c, out, -0.01))]))
            res = poly
            for cpoly in cuts:
                res = res.difference(cpoly)
            polys = [g for g in getattr(res, "geoms", [res]) if g.geom_type == "Polygon" and not g.is_empty]
            if polys:
                best = max(polys, key=lambda g: g.area)
                o = [list(q) for q in best.exterior.coords][:-1]
                if G.area(o) < 0:
                    o.reverse()
                outer = [Rec(pts=o, tags=[-1] * len(o), segs=[])]
                holes = [[list(q) for q in r.coords][:-1] for r in best.interiors]
                new_inner = []
                for h in inner:
                    c = G.centroid(h.pts)
                    mt = next((r for r in holes if G.inside(c, r)), None)
                    if mt is not None:
                        new_inner.append(Rec(h, pts=mt[::-1] if G.area(mt) > 0 else mt))
                    else:
                        new_inner.append(h)
                inner = new_inner
        except Exception:  # keep the geometry
            pass
    mat_mod = [m for m in mods if m["type"] == "material"]
    t_mod = [m for m in mods if m["type"] == "thickness"]
    out = Rec(base)
    out.update(bends=bends, outer=outer, inner=inner, facePolys=face_polys, pafm=pafm, reliefs=rel,
               matId=mat_mod[-1]["id"] if mat_mod else None, tNew=t_mod[-1]["t"] if t_mod else None)
    return out


def _flat_mods(mods):
    out = []

    def walk(x):
        if isinstance(x, (list, tuple)):
            for y in x:
                walk(y)
        elif x:
            out.append(x)

    walk(mods or [])
    return out


# ---------- metrics ----------
def _mode(arr):
    cnt = {}
    for x in arr or []:
        cnt[x] = cnt.get(x, 0) + 1
    best, bc = None, 0
    for k, v in cnt.items():
        if v > bc and k >= 0:
            bc, best = v, k
    return best


def hole_feature(h):
    """Classify a hole loop of the flat pattern: round (with diameter), slot, rect or other."""
    P = h.pts
    A = abs(G.area(P))
    c = G.centroid(P)
    per = G.perimeter(P)
    f = G.fit_circle(P)
    mr = G.min_rect(P)
    typ, d = "other", None
    if f and f["err"] < max(0.02, f["r"] * 0.02):
        typ, d = "round", 2 * f["r"]
    else:
        w, l = min(mr["w"], mr["h"]), max(mr["w"], mr["h"])
        slot_a = (l - w) * w + math.pi * w * w / 4
        if abs(A - slot_a) < 0.03 * A and l > 1.2 * w:
            typ = "slot"
        elif abs(A - w * l) < 0.03 * A:
            typ = "rect"
    return Rec(id=h.id, pts=P, c=c, A=A, per=per, type=typ, d=d, w=min(mr["w"], mr["h"]), l=max(mr["w"], mr["h"]),
               face=_mode(h.get("tags")), wallFaces=h.get("wallFaces") or [])


def _zone_quad(b):
    return [b.entry[0], b.entry[1], b.exit[1], b.exit[0]]


def measure(design, ctx):
    """Distances the rules need: flange lengths, hole-to-edge, hole-to-bend, hole-to-hole,
    narrowest webs and gaps, bend reliefs and flat-pattern overlaps."""
    t = ctx.t
    outer = design.outer[0].pts if design.outer else []
    holes = [hole_feature(h) for h in design.inner]
    shape = Rec(outer=outer, holes=[h.pts for h in design.inner])
    flanges = []
    for b in design.bends:
        res = Rec(bend=b.id)
        for side in ("child", "parent"):
            fi = b.get("childFace") if side == "child" else b.get("parentFace")
            fp = design.facePolys.get(fi)
            if not fp:
                continue
            line = b.exit if side == "child" else b.entry
            u = b.u if side == "child" else [-b.u[0], -b.u[1]]
            ds = []
            N = 15
            for k in range(N):
                fr = (k + 0.5) / N
                p = [line[0][0] + (line[1][0] - line[0][0]) * fr + u[0] * 1e-4, line[0][1] + (line[1][1] - line[0][1]) * fr + u[1] * 1e-4]
                d = G.ray_hit(p, u, fp.pts)
                if math.isfinite(d):
                    ds.append(d)
            ds.sort()
            res[side] = Rec(face=fi, min=ds[0] if ds else None, med=ds[len(ds) >> 1] if ds else None, max=ds[-1] if ds else 0)
        flanges.append(res)
    for h in holes:
        h.edge = G.poly_poly_dist(h.pts, outer) if outer else Rec(d=INF, a=None, b=None)
        hb = []
        for b in design.bends:
            q = _zone_quad(b)
            crosses = any(G.inside(p, q) for p in h.pts) or any(G.inside(p, h.pts) for p in q)
            r = G.poly_poly_dist(h.pts, [b.entry[0], b.entry[1]], True, False)
            r2 = G.poly_poly_dist(h.pts, [b.exit[0], b.exit[1]], True, False)
            best = r if r["d"] < r2["d"] else r2
            hb.append(Rec(bend=b.id, d=0 if crosses else best["d"], crosses=crosses, a=best["a"], b=best["b"]))
        h.bends = hb
    pairs = []
    for i in range(len(holes)):
        for j in range(i + 1, len(holes)):
            A, B = holes[i], holes[j]
            ba, bb = G.bbox(A.pts), G.bbox(B.pts)
            gap = max(ba.x0 - bb.x1, bb.x0 - ba.x1, ba.y0 - bb.y1, bb.y0 - ba.y1)
            if gap > 3 * t + 2:
                continue
            r = G.poly_poly_dist(A.pts, B.pts)
            pairs.append(Rec(a=A.id, b=B.id, d=r["d"], pa=r["a"], pb=r["b"]))
    loops = [outer] + shape.holes

    def all_segs_hit(p, d):
        best, bn, bl = INF, None, -1
        for li, L in enumerate(loops):
            n = len(L)
            for i in range(n):
                a, b = L[i], L[(i + 1) % n]
                ex, ey = b[0] - a[0], b[1] - a[1]
                den = d[0] * ey - d[1] * ex
                if abs(den) < 1e-14:
                    continue
                wx, wy = a[0] - p[0], a[1] - p[1]
                tt = (wx * ey - wy * ex) / den
                uu = (wx * d[1] - wy * d[0]) / den
                if tt > 1e-6 and 0 <= uu <= 1 and tt < best:
                    best, bl = tt, li
                    L2 = math.hypot(ex, ey) or 1
                    bn = [ey / L2, -ex / L2]
        return best, bn, bl

    webs, gaps = [], []
    step = max(0.4, t / 2)
    for li, L in enumerate(loops):
        if len(L) < 3:
            continue
        per = G.perimeter(L)
        st = max(step, per / 800)
        for s in G.resample(L, st):
            nin = [-s["t"][1], s["t"][0]]
            p0 = _addm(s["p"], nin, 1e-5)
            hd, hn, hl = all_segs_hit(p0, nin)
            if math.isfinite(hd) and hn and _dot(hn, nin) > 0.6:
                webs.append(Rec(d=hd, p=s["p"], q=_addm(s["p"], nin, hd), loop=li, to=hl))
            if li == 0:
                nout = [-nin[0], -nin[1]]
                p1 = _addm(s["p"], nout, 1e-5)
                od, on, ol = all_segs_hit(p1, nout)
                if math.isfinite(od) and on and _dot(on, nout) < -0.6 and ol == 0:
                    gaps.append(Rec(d=od, p=s["p"], q=_addm(s["p"], nout, od), loop=li))
    reliefs = []
    for b in design.bends:
        for end in (0, 1):
            E = b.entry[0] if end == 0 else b.entry[1]
            out = [-b.dir[0], -b.dir[1]] if end == 0 else b.dir
            dlt = min(0.25 * t, 0.15)

            def probe(z, s, E=E, out=out, b=b):
                return G.inside_shape(_addm(_addm(E, out, z), b.u, s), shape)

            if not probe(0.02, -dlt):
                w = None
                z = 0.05
                zmax = max(10 * t, 6)
                zst = max(0.05, t / 20)
                while z <= zmax:
                    if probe(z, -dlt):
                        w = z
                        break
                    z += zst
                if w is None:
                    reliefs.append(Rec(bend=b.id, end=end, kind="edge"))
                    continue
                dep = 0.0
                s = dlt
                while s <= 10 * t:
                    if probe(w / 2, -s):
                        dep = s
                        break
                    s += max(0.05, t / 20)
                reliefs.append(Rec(bend=b.id, end=end, kind="relief", w=w, depth=dep, at=_addm(E, out, w / 2)))
            else:
                reliefs.append(Rec(bend=b.id, end=end, kind="none", at=E))
    overlaps = []
    fpl = list(design.facePolys.items())
    for i in range(len(fpl)):
        for j in range(i + 1, len(fpl)):
            fa, A = fpl[i]
            fb, B = fpl[j]
            if len(A.pts) < 3 or len(B.pts) < 3:
                continue
            ba, bb = G.bbox(A.pts), G.bbox(B.pts)
            if ba.x1 < bb.x0 + 1e-3 or bb.x1 < ba.x0 + 1e-3 or ba.y1 < bb.y0 + 1e-3 or bb.y1 < ba.y0 + 1e-3:
                continue
            ca, cb = G.centroid(A.pts), G.centroid(B.pts)
            S, O = (A, B) if abs(G.area(A.pts)) < abs(G.area(B.pts)) else (B, A)
            bs = G.bbox(S.pts)
            hits = 0
            for ix in range(1, 6):
                for iy in range(1, 6):
                    p = [bs.x0 + bs.w * ix / 6, bs.y0 + bs.h * iy / 6]
                    if not G.inside(p, S.pts):
                        continue
                    if G.inside(p, O.pts) and G.dist_to_poly(p, O.pts) > 0.05 and G.dist_to_poly(p, S.pts) > 0.05:
                        hits += 1
            if hits:
                overlaps.append(Rec(a=fa, b=fb, p=ca if G.inside(ca, B.pts) else cb))
    area = (abs(G.area(outer)) if outer else 0.0) - sum(abs(G.area(h.pts)) for h in design.inner)
    cut = (G.perimeter(outer) if outer else 0.0) + sum(G.perimeter(h.pts) for h in design.inner)
    return Rec(holes=holes, pairs=pairs, flanges=flanges, webs=webs, gaps=gaps, reliefs=reliefs, overlaps=overlaps,
               area=area, cut=cut, bbox=G.bbox(outer), minRect=G.min_rect(outer) if outer else {"A": 0, "ang": 0, "w": 0, "h": 0},
               shape=shape)


# ---------- checks ----------
SRC = {
    "holeDia": "Protolabs sheet metal design guidelines; The Fabricator (minimum hole = thickness); punch stress 4τt/d",
    "holeEdge": "Common DFM practice: hole edge to part edge at least 1 t, preferably 2 t (bulging); Protolabs hole-to-edge spacing",
    "holeHole": "Common DFM practice: web between holes at least 1 t, preferably 2 t",
    "holeBend": "The Fabricator: hole edges at least 2 t from the start of the bend radius; slots 2.5 t + R",
    "flange": "Protolabs: flange at least 4 t; The Fabricator (Benson): minimum flange about 70 % of the V-die opening",
    "relief": "The Fabricator: bend relief at least t + R long; relief width at least t (common CAD default)",
    "radius": "Datsko–Yang: Rmin/t = 50/RA − 1; material bend tables; grain direction factor",
    "web": "Punching/laser DFM: webs and tabs at least 1–1.5 t; notches at least t wide (Protolabs)",
    "spring": "Kalpakjian springback model Ri/Rf = 4x³ − 3x + 1 with x = RiY/(Et)",
    "draw": "Limiting draw ratio LDR = exp(0.74·√((1+r̄)/2)) (Hosford & Caddell); Kalpakjian draw force; Siebel blank holder pressure",
    "flc": "Keeler–Brazier FLC0 = (23.3 + 14.13 t)·n/0.21; constant-thinning left side, slope 0.6 right side",
}

SEVERITY_ORDER = {"critical": 0, "major": 1, "minor": 2, "info": 3}


def _std_punch(d):
    return next((x for x in STD_PUNCH if x >= d - 1e-9), math.ceil(d))


def _round_std(r):
    best = STD_RADII[0]
    for b in STD_RADII[1:]:
        if abs(b - r) < abs(best - r):
            best = b
    return best


def _norm2(v):
    L = math.hypot(v[0], v[1]) or 1
    return [v[0] / L, v[1] / L]


def _solve_move(P, dist_fn, direction, target, d0):
    """Shift along ``direction`` that brings ``dist_fn(P moved)`` up to ``target``."""
    k = max(0.05, target - d0)
    for _ in range(6):
        Q = [[p[0] + direction[0] * k, p[1] + direction[1] * k] for p in P]
        d = dist_fn(Q)
        if d >= target - 1e-3:
            break
        k += max(0.02, (target - d) * 1.1)
    return math.ceil(k * 20) / 20, direction


def _move_away_mod(h, b, need):
    ss = [_dot(_sub(p, b.entry[0]), b.u) for p in h.pts]
    smin, smax = min(ss), max(ss)
    sc = (smin + smax) / 2
    if sc >= b.BA / 2:
        by, d = b.BA + need - smin, b.u
    else:
        by, d = smax + need, [-b.u[0], -b.u[1]]
    return by, Rec(type="moveHole", hole=h.id, dx=d[0] * by, dy=d[1] * by)


def hole_label(h):
    if h.type == "round":
        return f"Hole Ø{fmt(h.d, 2)}"
    if h.type == "slot":
        return f"Slot {fmt(h.w, 1)} × {fmt(h.l, 1)}"
    return f"Cut-out {fmt(h.w, 1)} × {fmt(h.l, 1)}"


def run_checks(design, meas, ctx):
    """Run every design rule; returns the merged, severity-sorted list of findings."""
    t, mat = ctx.t, ctx.mat
    issues = []

    def push(o):
        o.setdefault("id", o["code"] + "-" + str(len(issues)))
        issues.append(o)

    an = design.an
    if not an.isSheet:
        push(Rec(code="not-sheet", sev="critical", title="Not a sheet metal part", detail=an.get("reason"), src=""))
        return issues
    std_t = STD_T[0]
    for b in STD_T[1:]:
        if abs(b - t) < abs(std_t - t):
            std_t = b
    if abs(std_t - t) > 0.02:
        push(Rec(code="thick-std", sev="minor", title=f"Non-standard thickness {fmt(t, 2)} mm",
                 detail=f"Stock sheet and coil come in standard gauges. The nearest standard is {jnum(std_t)} mm; a custom gauge adds cost and lead time.",
                 src="Supplier standard sizes (EN 10131)", fixes=[Rec(label=f"Use {jnum(std_t)} mm", mod=Rec(type="thickness", t=std_t))]))
    radii = list(dict.fromkeys(jround(b.R * 100) / 100 for b in design.bends))
    rd_ang = ctx.get("rdAngle")
    for b in design.bends:
        par = abs(math.cos(math.atan2(b.dir[1], b.dir[0]) - rd_ang)) > 0.707 if rd_ang is not None else False
        lim = Mt.bend_limits(mat, t, par)
        where = Rec(bend=b.id, p2=b.center[0] if b.get("center") else b.entry[0], faces3=b.faces)
        if b.R < lim.Rmin - 1e-6:
            Rn = next((r for r in STD_RADII if r >= lim.Rmin - 1e-9), lim.Rmin)
            eo = Mt.outer_strain(b.R, t, b.K)
            push(Rec(code="bend-crack", sev="major", title=f"Bend {b.id + 1}: radius {fmt(b.R, 2)} mm is below the minimum for {mat.short}",
                     detail=(f"Outer-fibre strain {fmt(eo * 100, 0)} % at R/t = {fmt(b.R / t, 2)}. Minimum R/t {fmt(lim.ratio, 2)}"
                             f"{' (bend line parallel to rolling direction)' if par else ''}, so the outside of the bend is likely to crack."),
                     src=SRC["radius"], where=where, fixes=[Rec(label=f"Set R = {jnum(Rn)} mm", mod=Rec(type="bendRadius", bend=b.id, R=Rn))]))
        elif b.R < 0.5 * t and b.angle < 150:
            vd = Mt.pick_v_die(mat, t, b.R)
            Rs = _round_std(max(t, vd.RairMin))
            push(Rec(code="bend-sharp", sev="minor", title=f"Bend {b.id + 1}: sharp radius {fmt(b.R, 2)} mm",
                     detail=f"R < 0.5 t needs bottoming or coining (3–5× the air-bend force) and marks the outside. Air bending gives about {fmt(vd.RairMin, 1)} mm naturally.",
                     src=SRC["radius"], where=where, fixes=[Rec(label=f"Set R = {jnum(Rs)} mm", mod=Rec(type="bendRadius", bend=b.id, R=Rs))]))
        if b.R > 10 * t and b.R > 6:
            push(Rec(code="bend-large", sev="minor", title=f"Bend {b.id + 1}: large radius {fmt(b.R, 1)} mm",
                     detail="Radii above about 10 t need bump bending or a special radius punch and spring back strongly.",
                     src=SRC["spring"], where=where))
        sp = Mt.springback(mat, t, b.R, b.angle)
        if sp.dAng > 4:
            push(Rec(code="springback", sev="minor", title=f"Bend {b.id + 1}: springback about {fmt(sp.dAng, 1)}°",
                     detail=f"Overbend to {fmt(b.angle + sp.over, 1)}° or restrike. Large springback makes the ±1° angle tolerance hard to hold.",
                     src=SRC["spring"], where=where))
        if b.angle > 135:
            push(Rec(code="hem", sev="info", title=f"Bend {b.id + 1}: {fmt(b.angle, 0)}° (hem or closed bend)",
                     detail="Needs two operations (pre-bend with an acute die, then flatten) or a hemming station.",
                     src="Press brake hemming practice", where=where))
        if par and lim.Rmin - 1e-6 <= b.R < 1.5 * lim.Rmin:
            push(Rec(code="grain", sev="minor", title=f"Bend {b.id + 1} runs parallel to the rolling direction",
                     detail="With this nesting the bend line follows the grain, which lowers ductility on the outside of the bend. Rotate the blank or increase the radius.",
                     src=SRC["radius"], where=where))
    if len(radii) > 1:
        counts = [(r, sum(1 for b in design.bends if abs(b.R - r) < 0.01)) for r in radii]
        most = max(counts, key=lambda x: x[1])[0]
        ok = Mt.bend_limits(mat, t, False).Rmin <= most + 1e-9
        push(Rec(code="radii-mixed", sev="minor", title=f"{len(radii)} different bend radii",
                 detail=(f"Radii {', '.join(jnum(r) for r in radii)} mm need {len(radii)} punch/die set-ups. Using one radius saves a tool change "
                         "on the press brake and a station design in a die."),
                 src="Tooling standardisation", fixes=[Rec(label=f"Use R = {jnum(most)} mm for all", mod=Rec(type="allRadius", R=most))] if ok else []))
    for f in meas.flanges:
        b = next(x for x in design.bends if x.id == f.bend)
        vd = Mt.pick_v_die(mat, t, b.R)
        min_fl = max(4 * t, 0.7 * vd.V)
        sb = (b.R + t) * (math.tan(b.angle * D2R / 2) if b.angle <= 90.01 else 1)
        for side in ("child", "parent"):
            s = f.get(side)
            if not s or s.med is None:
                continue
            oml = s.med + sb
            if oml < min_fl - 1e-6:
                by = math.ceil((min_fl - oml) * 10) / 10
                leaf = side == "child" and not any(c.get("parentFace") == b.get("childFace") for c in design.bends)
                fixes = ([Rec(label=f"Lengthen flange by {fmt(by, 1)} mm", mod=Rec(type="extendFlange", bend=b.id, by=by))] if leaf else
                         [Rec(label="Form in a die instead (wipe/pad)", mod=None, note="Short flanges can be wipe-formed in a stamping die where a press brake cannot hold them.")])
                push(Rec(code="flange-short", sev="major", title=f"Bend {b.id + 1}: flange {fmt(oml, 1)} mm is too short",
                         detail=(f"Measured to the outside of the bend. The {jnum(vd.V)} mm V-die that suits R {fmt(b.R, 1)} mm needs about "
                                 f"{fmt(min_fl, 1)} mm (max of 4 t and 0.7 V), or the flange falls into the die."),
                         src=SRC["flange"], where=Rec(bend=b.id, p2=b.exit[0] if side == "child" else b.entry[0], faces3=[s.face]), fixes=fixes))
    d_min_punch = Mt.min_punch_dia(mat, t)
    for h in meas.holes:
        where = Rec(hole=h.id, p2=h.c, faces3=h.wallFaces)
        size_txt = hole_label(h)
        min_dim = h.d if h.type == "round" else h.w
        if min_dim < d_min_punch:
            dd = _std_punch(max(t, d_min_punch))
            push(Rec(code="hole-small", sev="major", title=f"{size_txt} is too small to punch",
                     detail=f"Punch stress 4τt/d would exceed about 1 800 MPa below Ø{fmt(d_min_punch, 2)} mm in {fmt(t, 2)} mm {mat.short}. Laser-cut it or enlarge it.",
                     src=SRC["holeDia"], where=where,
                     fixes=[Rec(label=f"Enlarge to Ø{jnum(dd)}", mod=Rec(type="resizeHole", hole=h.id, d=dd))] if h.type == "round" else []))
        elif min_dim < t - 1e-6:
            dd = _std_punch(t)
            push(Rec(code="hole-lt-t", sev="minor", title=f"{size_txt} is smaller than the thickness",
                     detail="Holes smaller than t wear punches quickly and may not be accepted for punching; laser is fine.",
                     src=SRC["holeDia"], where=where,
                     fixes=[Rec(label=f"Enlarge to Ø{jnum(dd)}", mod=Rec(type="resizeHole", hole=h.id, d=dd))] if h.type == "round" else []))
        if h.type == "round" and not any(abs(d - h.d) < 0.051 for d in STD_PUNCH):
            sd = _std_punch(h.d)
            push(Rec(code="hole-std", sev="info", title=f"Hole Ø{fmt(h.d, 2)} is not a common punch size",
                     detail=f"A standard Ø{jnum(sd)} punch is cheaper and faster to source than a special.",
                     src="Turret and die punch catalogues", where=where,
                     fixes=[Rec(label=f"Use Ø{jnum(sd)}", mod=Rec(type="resizeHole", hole=h.id, d=sd))]))
        if h.edge["d"] < 2 * t - 1e-6:
            sev = "major" if h.edge["d"] < t else "minor"
            ea, eb = h.edge["a"], h.edge["b"]
            if ea and eb and math.hypot(ea[0] - eb[0], ea[1] - eb[1]) > 1e-9:
                direction = _norm2(_sub(ea, eb))
            else:
                direction = _norm2(_sub(h.c, eb or h.c))
            need, direction = _solve_move(h.pts, lambda P: G.poly_poly_dist(P, meas.shape.outer)["d"], direction, 2 * t + 0.02, h.edge["d"])
            push(Rec(code="hole-edge", sev=sev, title=f"{size_txt} is {fmt(h.edge['d'], 2)} mm from the edge",
                     detail=f"Web to the part edge is {fmt(h.edge['d'] / t, 2)} t; below 1 t the edge bulges and the punch may break, 2 t is recommended.",
                     src=SRC["holeEdge"], where=Rec(where, line=[ea, eb]),
                     fixes=[Rec(label=f"Move {fmt(need, 1)} mm inward", mod=Rec(type="moveHole", hole=h.id, dx=direction[0] * need, dy=direction[1] * need))]))
        for hb in h.bends:
            b = next(x for x in design.bends if x.id == hb.bend)
            need = 2 * t if h.type == "round" else 2.5 * t + b.R
            pafm_ok = h.id in design.pafm
            if hb.crosses:
                fixes = []
                if not pafm_ok:
                    by, mod = _move_away_mod(h, b, need)
                    fixes = [Rec(label=f"Move {fmt(by, 1)} mm clear of the bend", mod=mod),
                             Rec(label="Pierce after forming", mod=Rec(type="pierceAfterForm", hole=h.id))]
                push(Rec(code="hole-crosses-bend", sev="info" if pafm_ok else "critical", title=f"{size_txt} crosses bend {b.id + 1}",
                         detail=("Accepted: pierced after forming (cam station)." if pafm_ok else
                                 "A cut-out inside the bend zone deforms into an oval and the bend line becomes uneven. Move it clear of the bend or extend it into a deliberate relief slot."),
                         src=SRC["holeBend"], where=Rec(where, bend=b.id), fixes=fixes))
            elif hb.d < need - 1e-6:
                fixes = []
                if not pafm_ok:
                    by, mod = _move_away_mod(h, b, need + 0.05)
                    fixes = [Rec(label=f"Move {fmt(by, 1)} mm away", mod=mod),
                             Rec(label="Pierce after forming", mod=Rec(type="pierceAfterForm", hole=h.id))]
                sev = "info" if pafm_ok else ("major" if hb.d < 1.5 * t else "minor")
                push(Rec(code="hole-bend", sev=sev, title=f"{size_txt} is {fmt(hb.d, 2)} mm from bend {b.id + 1}",
                         detail=("Accepted: pierced after forming, which adds a cam-pierce station." if pafm_ok else
                                 f"Holes closer than {fmt(need, 1)} mm ({'2 t' if h.type == 'round' else '2.5 t + R'}) to the start of the bend radius stretch into ovals during bending."),
                         src=SRC["holeBend"], where=Rec(where, bend=b.id, line=[hb.a, hb.b]), fixes=fixes))
    for pr in meas.pairs:
        if pr.d < 2 * t - 1e-6:
            A = next(h for h in meas.holes if h.id == pr.a)
            B = next(h for h in meas.holes if h.id == pr.b)
            if math.hypot(pr.pb[0] - pr.pa[0], pr.pb[1] - pr.pa[1]) > 1e-9:
                direction = _norm2(_sub(pr.pb, pr.pa))
            else:
                direction = _norm2(_sub(B.c, A.c))
            need, direction = _solve_move(B.pts, lambda P, A=A: G.poly_poly_dist(P, A.pts)["d"], direction, 2 * t + 0.02, pr.d)
            push(Rec(code="hole-hole", sev="major" if pr.d < t else "minor", title=f"Holes {pr.a[1:]} and {pr.b[1:]} are {fmt(pr.d, 2)} mm apart",
                     detail=f"The web between them is {fmt(pr.d / t, 2)} t; below 1 t it distorts and tears, 2 t is recommended.",
                     src=SRC["holeHole"],
                     where=Rec(hole=B.id, p2=[(pr.pa[0] + pr.pb[0]) / 2, (pr.pa[1] + pr.pb[1]) / 2], line=[pr.pa, pr.pb], faces3=A.wallFaces + B.wallFaces),
                     fixes=[Rec(label=f"Move hole {pr.b[1:]} by {fmt(need, 1)} mm", mod=Rec(type="moveHole", hole=B.id, dx=direction[0] * need, dy=direction[1] * need))]))
    for r in meas.reliefs:
        b = next(x for x in design.bends if x.id == r.bend)
        w = max(t, 0.5)
        dep = jround((0.5 * t + 0.25) * 10) / 10
        if r.kind == "none":
            push(Rec(code="relief-missing", sev="major", title=f"Bend {b.id + 1}: no bend relief at {'end' if r.end else 'start'}",
                     detail=(f"The bend stops inside a wider flange, so the material at the bend end tears or bulges. Add a relief at least "
                             f"{fmt(w, 1)} mm wide (t) that runs past the bend zone."),
                     src=SRC["relief"], where=Rec(bend=b.id, p2=r.at, faces3=b.faces),
                     fixes=[Rec(label=f"Add {fmt(w, 1)} × {fmt(dep, 1)} mm relief", mod=Rec(type="relief", bend=b.id, end=r.end, w=w, d=dep))]))
        elif r.kind == "relief" and (r.w < 0.5 * t or r.depth < 0.1):
            push(Rec(code="relief-small", sev="minor", title=f"Bend {b.id + 1}: relief is small",
                     detail=(f"Relief {fmt(r.w, 2)} mm wide, reaching {fmt(r.depth, 2)} mm past the bend line. Recommended: width ≥ t, "
                             "reaching ≥ 0.5 t past the bend zone."),
                     src=SRC["relief"], where=Rec(bend=b.id, p2=r.at, faces3=b.faces)))
    min_web = Rec(d=INF)
    for w in meas.webs:
        if w.loop == 0 and w.to == 0 and w.d < min_web.d:
            min_web = w
    if min_web.d < t - 1e-6:
        push(Rec(code="web-narrow", sev="major", title=f"Narrow web {fmt(min_web.d, 2)} mm",
                 detail=f"Material strips narrower than t ({fmt(t, 2)} mm) twist when punched and overheat when laser cut.",
                 src=SRC["web"], where=Rec(p2=min_web.p, line=[min_web.p, min_web.q])))
    elif min_web.d < 1.5 * t - 1e-6:
        push(Rec(code="web-narrow", sev="minor", title=f"Narrow web {fmt(min_web.d, 2)} mm",
                 detail="Webs under 1.5 t need care: expect slight distortion when punching.",
                 src=SRC["web"], where=Rec(p2=min_web.p, line=[min_web.p, min_web.q])))
    min_gap = Rec(d=INF)
    for w in meas.gaps:
        if w.d < min_gap.d:
            min_gap = w
    if min_gap.d < t - 1e-6:
        push(Rec(code="gap-narrow", sev="major" if min_gap.d < 0.5 * t else "minor", title=f"Narrow slot or notch {fmt(min_gap.d, 2)} mm",
                 detail="Openings narrower than t need fragile punches; laser kerf is about 0.2 mm, so laser cutting can make them.",
                 src=SRC["web"], where=Rec(p2=min_gap.p, line=[min_gap.p, min_gap.q])))
    if not ctx.get("draw"):
        for o in meas.overlaps:
            push(Rec(code="flat-overlap", sev="critical", title="Flat pattern overlaps itself",
                     detail="Two flanges occupy the same material in the flat, so the part cannot be cut from one blank. Add a corner relief or gap, or split the part.",
                     src="Unfolding check", where=Rec(p2=o.p, faces3=[o.a, o.b])))
    for b in design.bends:
        for c in design.bends:
            if c.id <= b.id or b.get("parentFace") != c.get("parentFace") or b.direction != c.direction:
                continue
            if abs(b.dir[0] * c.dir[0] + b.dir[1] * c.dir[1]) < 0.99:
                continue
            w = abs(_dot(_sub(c.entry[0], b.entry[0]), [-b.dir[1], b.dir[0]]))

            def child_max(bid):
                f = next((x for x in meas.flanges if x.bend == bid), None)
                return (f.get("child") or {}).get("max") or 0 if f else 0

            fb, fc = child_max(b.id), child_max(c.id)
            if max(fb, fc) > w and w > 0:
                push(Rec(code="u-narrow", sev="minor",
                         title=f"Bends {b.id + 1} and {c.id + 1} form a deep U ({fmt(w, 1)} mm wide, {fmt(max(fb, fc), 1)} mm deep)",
                         detail="Flanges taller than the channel width hit a standard punch on the second bend; it needs a gooseneck punch or a die-formed U.",
                         src="Press brake tooling clearance", where=Rec(bend=c.id, p2=c.entry[0])))
    if an.formedFraction > 0.02 and not ctx.get("draw"):
        push(Rec(code="formed", sev="info", title="Formed (non-developable) features present",
                 detail=(f"{fmt(an.formedFraction * 100, 0)} % of the surface is stretched or drawn (emboss, bead or draw). These need forming dies; "
                         "the flat blank shown is approximate."),
                 src=SRC["flc"]))
    if ctx.get("draw"):
        draw_checks(ctx.draw, ctx, push, SRC)
    if not ctx.get("draw"):
        for w in an.get("warnings") or []:
            push(Rec(code=w.code, sev="major" if w.code in ("unfold-partial", "flat-multi") else "info", title=w.text.split(";")[0],
                     detail=w.text, src="Geometry check"))
    merged = _merge_same(issues)
    merged.sort(key=lambda x: SEVERITY_ORDER[x["sev"]])
    for n, x in enumerate(merged):
        x["id"] = x["code"] + "-" + str(n)
    return merged


def _merge_same(issues):
    """Merge identical findings (same rule and title), e.g. four identical holes."""
    out, by_key = [], {}
    for i in issues:
        k = i["code"] + "|" + i["title"]
        g = by_key.get(k)
        if g is None:
            c = Rec(i)
            c.count = 1
            c.wheres = [i["where"]] if i.get("where") else []
            by_key[k] = c
            out.append(c)
            continue
        g.count += 1
        if i.get("where"):
            g.wheres.append(i["where"])
        if g.get("fixes") and i.get("fixes"):
            nf = []
            for n, f in enumerate(g.fixes):
                o = i.fixes[n] if n < len(i.fixes) else None
                if not o or o.get("label") != f.get("label") or not f.get("mod") or not o.get("mod"):
                    nf.append(f)
                else:
                    fm = f["mod"] if isinstance(f["mod"], list) else [f["mod"]]
                    om = o["mod"] if isinstance(o["mod"], list) else [o["mod"]]
                    nf.append(Rec(f, mod=fm + om))
            g.fixes = nf
    import re
    for g in out:
        if g.count > 1:
            faces = list(dict.fromkeys(x for w in g.wheres for x in (w.get("faces3") or [])))
            g.where = Rec(g.get("where") or {}, faces3=faces)
            t0 = g.title
            m = re.match(r"^(Hole|Slot|Cut-out) ", t0)
            if m:
                g.title = f"{g.count} {m.group(1).lower()}s " + t0[m.end():]
                g.title = g.title.replace(" is ", " are ", 1).replace(" crosses ", " cross ", 1)
            else:
                g.title = f"{t0} ({g.count}×)"
    return out


def verdict(issues):
    """Score 100 - 25 critical - 10 major - 3 minor, and a plain-words verdict."""
    c = sum(1 for i in issues if i["sev"] == "critical")
    M = sum(1 for i in issues if i["sev"] == "major")
    m = sum(1 for i in issues if i["sev"] == "minor")
    score = max(0, 100 - 25 * c - 10 * M - 3 * m)
    label = ("Not manufacturable as designed" if c else "Manufacturable with changes" if M else
             "Manufacturable, minor improvements" if m else "Manufacturable")
    tone = "bad" if c else "warn" if M else "good"
    return Rec(score=score, label=label, tone=tone, c=c, M=M, m=m)
