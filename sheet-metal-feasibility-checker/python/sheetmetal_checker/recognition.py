"""Sheet metal recognition and unfolding from a light B-rep (see :mod:`.step`).

Steps (port of ``app/js/sheet.js``):

1. classify every face (plane, cylinder, cone, sphere, torus or free form),
2. find the sheet thickness ``t`` from pairs of opposite faces at a constant distance,
3. split the skin into its two sides (A and B) and find the bends (cylindrical skin
   faces), formed regions and axisymmetric drawn walls,
4. unfold side A breadth-first from its largest flat face, unrolling each bend with
   the bend allowance ``BA = angle * (Ri + K t)`` (K from DIN 6935),
5. chain the boundary of the unfolded faces into the flat pattern outline and holes. A round hole that
   runs into a bend is drawn as a circle, at the place where CAD dimensions it.
"""
from __future__ import annotations

import math
from collections import deque

from . import geom2d as G
from ._util import (D2R, TAU, Rec, jround, to_fixed, vadd, vcross, vdist, vdot, vlen, vmul,
                    vnorm, vperp, vsub)


# ---------- rigid transforms ----------
def t_identity():
    return Rec(R=[[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]], t=[0.0, 0.0, 0.0])


def t_ap(M, X):
    R, t = M["R"], M["t"]
    return [R[0][0] * X[0] + R[0][1] * X[1] + R[0][2] * X[2] + t[0],
            R[1][0] * X[0] + R[1][1] * X[1] + R[1][2] * X[2] + t[1],
            R[2][0] * X[0] + R[2][1] * X[1] + R[2][2] * X[2] + t[2]]


def t_rv(M, v):
    R = M["R"]
    return [R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
            R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
            R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2]]


def _mm(A, B):
    return [[A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j] for j in range(3)] for i in range(3)]


def t_compose(A, B):
    return Rec(R=_mm(A["R"], B["R"]), t=vadd(t_rv(A, B["t"]), A["t"]))


def axis_angle(k, a):
    c, s = math.cos(a), math.sin(a)
    C = 1 - c
    x, y, z = k
    return [[c + x * x * C, x * y * C - z * s, x * z * C + y * s],
            [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
            [z * x * C - y * s, z * y * C + x * s, c + z * z * C]]


def t_inverse(M):
    R = M["R"]
    Rt = [[R[0][0], R[1][0], R[2][0]], [R[0][1], R[1][1], R[2][1]], [R[0][2], R[1][2], R[2][2]]]
    return Rec(R=Rt, t=vmul(t_rv(Rec(R=Rt), M["t"]), -1))


def _ang_of(ax, p):
    q = vsub(p, ax["o"])
    return math.atan2(vdot(q, ax["y"]), vdot(q, ax["x"]))


def _wrap(a):
    return math.fmod(math.fmod(a, TAU) + TAU, TAU)


def k_factor_din(R: float, t: float) -> float:
    """Neutral-fibre factor after DIN 6935: k = 0.65 + 0.5 lg(R/t), K = k/2, limited to 0.1..0.5."""
    if R <= 0:
        return 0.1
    k = 0.65 + 0.5 * math.log10(R / t)
    return min(0.5, max(0.1, k / 2))


def k_bend(R: float, t: float, angle: float) -> float:
    """K-factor of a bend. A hem is pressed together, so its blank follows the 43 % rule
    (allowance = 2 (R + t) - 0.43 t) and not DIN 6935."""
    if angle > 165 and R <= 0.5 * t + 1e-9:
        return (2 * (R + t) - 0.43 * t) / (angle * D2R * t) - R / t
    return k_factor_din(R, t)


# ---------- face preparation ----------
def newell(pts):
    n = [0.0, 0.0, 0.0]
    m = len(pts)
    for i in range(m):
        a, b = pts[i], pts[(i + 1) % m]
        n[0] += (a[1] - b[1]) * (a[2] + b[2])
        n[1] += (a[2] - b[2]) * (a[0] + b[0])
        n[2] += (a[0] - b[0]) * (a[1] + b[1])
    return n


def _pca(points):
    n = len(points)
    m = [0.0, 0.0, 0.0]
    for p in points:
        m = vadd(m, p)
    m = vmul(m, 1 / n)
    C = [[0.0] * 3 for _ in range(3)]
    for p in points:
        d = vsub(p, m)
        for i in range(3):
            for j in range(3):
                C[i][j] += d[i] * d[j] / n
    values, vectors = G.eig_sym3(C)
    return Rec(mean=m, values=values, vectors=vectors)


def _fit_from_samples(samples):
    """Classify a free-form face from normal samples: plane, cylinder-like or free."""
    if len(samples) < 3:
        return Rec(kind="free")
    N = len(samples)
    M = [[0.0] * 3 for _ in range(3)]
    n_avg = [0.0, 0.0, 0.0]
    for s in samples:
        n_avg = vadd(n_avg, s["n"])
        for i in range(3):
            for j in range(3):
                M[i][j] += s["n"][i] * s["n"][j] / N
    values, vectors = G.eig_sym3(M)
    if values[1] < 2e-5:  # all normals parallel -> plane
        n = vectors[2]
        if vdot(n, n_avg) < 0:
            n = vmul(n, -1)
        pc = _pca([s["p"] for s in samples])
        return Rec(kind="plane", n=n, p0=pc.mean)
    if values[0] < 2e-4:  # normals perpendicular to one axis -> cylinder-like
        d = vnorm(vectors[0])
        x = vperp(d)
        y = vcross(d, x)
        P2 = [[vdot(s["p"], x), vdot(s["p"], y)] for s in samples]
        c = G.fit_circle(P2)
        if c and c["err"] < max(0.01, c["r"] * 0.004) and c["r"] < 1e5:
            o = vadd(vmul(x, c["c"][0]), vmul(y, c["c"][1]))
            sgn = 0.0
            for s in samples:
                q = vsub(s["p"], o)
                rad = vsub(q, vmul(d, vdot(q, d)))
                sgn += vdot(rad, s["n"])
            return Rec(kind="cyl", axis=Rec(o=o, d=d, x=x, y=y), r=c["r"], convex=sgn > 0)
        return Rec(kind="ruled", d=d)
    return Rec(kind="free")


def _surf_samples(f):
    s = f.surf
    out = []
    if s.type == "bspline":
        bs = s.bs
        k = 8
        for i in range(k + 1):
            for j in range(k + 1):
                u = bs.u0 + (bs.u1 - bs.u0) * (0.02 + 0.96 * i / k)
                v = bs.v0 + (bs.v1 - bs.v0) * (0.02 + 0.96 * j / k)
                h = 1e-4
                p = bs.eval(u, v)
                du = vsub(bs.eval(min(bs.u1, u + h * (bs.u1 - bs.u0)), v), bs.eval(max(bs.u0, u - h * (bs.u1 - bs.u0)), v))
                dv = vsub(bs.eval(u, min(bs.v1, v + h * (bs.v1 - bs.v0))), bs.eval(u, max(bs.v0, v - h * (bs.v1 - bs.v0))))
                n = vcross(du, dv)
                if vlen(n) < 1e-14:
                    continue
                n = vnorm(n)
                if not f.sense:
                    n = vmul(n, -1)
                out.append(Rec(p=p, n=n))
    return out


def frame_from_normal(n, hint=None):
    u = vsub(hint, vmul(n, vdot(hint, n))) if hint is not None else vperp(n)
    if vlen(u) < 1e-9:
        u = vperp(n)
    u = vnorm(u)
    v = vcross(n, u)
    return Rec(u=u, v=v, n=n)


def _prep_face(f, mesh_face):
    s = f.surf
    pts = [p for L in f.loops for p in L.pts]
    f.pts = pts
    fit = None
    st = s.type
    if st == "plane":
        fit = Rec(kind="plane", n=vmul(s.ax.z, 1 if f.sense else -1), p0=s.ax.o, hint=s.ax.x)
    elif st == "cylinder":
        fit = Rec(kind="cyl", axis=Rec(o=s.ax.o, d=s.ax.z, x=s.ax.x, y=s.ax.y), r=s.r, convex=f.sense)
    elif st == "cone":
        fit = Rec(kind="cone", axis=Rec(o=s.ax.o, d=s.ax.z, x=s.ax.x, y=s.ax.y), r=s.r, semi=s.semi, convex=f.sense)
    elif st == "sphere":
        fit = Rec(kind="sphere", c=s.ax.o, r=s.r, convex=f.sense)
    elif st == "torus":
        fit = Rec(kind="torus", axis=Rec(o=s.ax.o, d=s.ax.z, x=s.ax.x, y=s.ax.y), R=s.R, r=s.r, convex=f.sense)
    elif st == "offset" and s.get("base") is not None and s.base.type == "plane":
        fit = Rec(kind="plane", n=vmul(s.base.ax.z, 1 if f.sense else -1), p0=vadd(s.base.ax.o, vmul(s.base.ax.z, s.dist)))
    elif st == "offset" and s.get("base") is not None and s.base.type == "cylinder":
        b = s.base
        fit = Rec(kind="cyl", axis=Rec(o=b.ax.o, d=b.ax.z, x=b.ax.x, y=b.ax.y), r=b.r + s.dist, convex=f.sense)
    else:
        smp = _surf_samples(f)
        if len(smp) < 6 and mesh_face:
            smp = mesh_face["samples"]
        fit = _fit_from_samples(smp) if len(smp) >= 6 else None
        if not fit:  # fallback: boundary planarity
            if len(pts) >= 3:
                pc = _pca(pts)
                if pc.values[0] < 1e-8 * max(1, pc.values[2]):
                    fit = Rec(kind="plane", n=vnorm(newell(f.loops[0].pts)), p0=pc.mean)
            if not fit:
                fit = Rec(kind="free")
    f.kind = fit.kind
    f.fit = fit
    if fit.kind == "plane":
        cand = [L for L in f.loops]
        big = max(cand, key=lambda L: vlen(newell(L.pts))) if cand else None
        if big is not None and len(big.pts) >= 3:
            nn = newell(big.pts)
            if vlen(nn) > 1e-12 and st != "plane" and vdot(nn, fit.n) < 0:
                fit.n = vmul(fit.n, -1)
        f.n = vnorm(fit.n)
        f.p0 = fit.p0
        f.frame = frame_from_normal(f.n, fit.get("hint"))
        p0, fu, fv = f.p0, f.frame.u, f.frame.v

        def to2(p, p0=p0, fu=fu, fv=fv):
            d = [p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]]
            return [d[0] * fu[0] + d[1] * fu[1] + d[2] * fu[2], d[0] * fv[0] + d[1] * fv[1] + d[2] * fv[2]]

        L2 = []
        for L in f.loops:
            if len(L.pts) >= 3:
                P = [to2(p) for p in L.pts]
                L2.append(Rec(l=L, P=P, A=G.area(P)))
        L2.sort(key=lambda x: -abs(x.A))
        if L2:
            outer = L2[0].P[::-1] if L2[0].A < 0 else L2[0].P
            f.poly2 = Rec(outer=outer, holes=[x.P for x in L2[1:]])
            f.area2 = abs(L2[0].A) - sum(abs(x.A) for x in L2[1:])
        else:
            f.poly2 = Rec(outer=[], holes=[])
            f.area2 = 0.0
        f.to2 = to2
        f.planeD = vdot(f.n, f.p0)
    elif fit.kind in ("cyl", "cone"):
        ax = fit.axis
        f.axis = ax
        f.r = fit.r
        f.convex = fit.convex
        bins = bytearray(360)
        zmin, zmax = 1e18, -1e18
        o, ad, axx, axy = ax.o, ax.d, ax.x, ax.y

        def mark(a):
            bins[int(math.floor(_wrap(a) / D2R)) % 360] = 1

        for L in f.loops:
            for oe in L.edges:
                prev = None
                for p in oe.e.pts:
                    q = vsub(p, o)
                    z = vdot(q, ad)
                    zmin = min(zmin, z)
                    zmax = max(zmax, z)
                    a = math.atan2(vdot(q, axy), vdot(q, axx))
                    if prev is not None:
                        d = a - prev
                        if d > math.pi:
                            d -= TAU
                        if d < -math.pi:
                            d += TAU
                        if abs(d) < 0.6:
                            st_ = max(1, math.ceil(abs(d) / (0.5 * D2R)))
                            for k in range(st_ + 1):
                                mark(prev + d * k / st_)
                    else:
                        mark(a)
                    prev = a
        f.bins = bins
        f.coverage = sum(bins)
        f.zmin, f.zmax = zmin, zmax
        f.axLen = zmax - zmin
        f.full = f.coverage >= 356
    elif fit.kind in ("torus", "sphere"):
        f.convex = fit.convex
    # area estimate (mesh preferred)
    if mesh_face and mesh_face.get("area"):
        f.area = mesh_face["area"]
    elif f.kind == "plane":
        f.area = f.area2
    elif f.kind == "cyl":
        ax = f.axis
        A = 0.0
        deg = False
        for L in f.loops:
            prev = None
            P = []
            for p in L.pts:
                q = vsub(p, ax.o)
                a = math.atan2(vdot(q, ax.y), vdot(q, ax.x))
                if prev is not None:
                    while a - prev > math.pi:
                        a -= TAU
                    while a - prev < -math.pi:
                        a += TAU
                prev = a
                P.append([a * f.r, vdot(q, ax.d)])
            a2 = G.area(P)
            if abs(a2) < 1e-9:
                deg = True
            A += a2
        f.area = TAU * f.r * f.axLen if (deg and f.full) else abs(A)
        if not f.area:
            f.area = (f.coverage * D2R) * f.r * f.axLen
    else:
        a = 0.0
        for i, L in enumerate(f.loops):
            a += vlen(newell(L.pts)) / 2 * (1 if i == 0 else -1)
        f.area = abs(a)
    return f


def normal_at(f, p):
    k = f.kind
    if k == "plane":
        return f.n
    if k in ("cyl", "cone"):
        ax = f.axis
        q = vsub(p, ax.o)
        rad = vnorm(vsub(q, vmul(ax.d, vdot(q, ax.d))))
        if k == "cone":
            s, c = math.sin(f.fit.semi), math.cos(f.fit.semi)
            rad = vnorm(vsub(vmul(rad, c), vmul(ax.d, s)))
        return vmul(rad, 1 if f.convex else -1)
    if k == "sphere":
        return vmul(vnorm(vsub(p, f.fit.c)), 1 if f.convex else -1)
    if k == "torus":
        ax = f.fit.axis
        q = vsub(p, ax.o)
        z = vdot(q, ax.d)
        rad = vnorm(vsub(q, vmul(ax.d, z)))
        c = vadd(ax.o, vmul(rad, f.fit.R))
        return vmul(vnorm(vsub(p, c)), 1 if f.convex else -1)
    mf = f.get("meshFace")
    if mf and mf["samples"]:
        best, bd = None, 1e18
        for s in mf["samples"]:
            d = vdist(s["p"], p)
            if d < bd:
                bd, best = d, s["n"]
        return best
    nn = newell(f.loops[0].pts if f.loops else [])
    return vnorm(nn) if vlen(nn) > 0 else [0.0, 0.0, 1.0]


def _interior_samples(f, n=6):
    sh = f.get("poly2")
    if not sh or len(sh.outer) < 3:
        return []
    bb = G.bbox(sh.outer)
    out = []
    for i in range(n):
        for j in range(n):
            p = [bb.x0 + bb.w * (i + 0.5) / n, bb.y0 + bb.h * (j + 0.5) / n]
            if G.inside_shape(p, sh):
                out.append(p)
    if not out:  # thin faces: edge midpoints nudged inward
        P = sh.outer
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]
            m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
            L = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
            q = [m[0] - (b[1] - a[1]) / L * 1e-3, m[1] + (b[0] - a[0]) / L * 1e-3]
            if G.inside_shape(q, sh):
                out.append(q)
            if len(out) > 8:
                break
    return out


def _drilled(L, bsegs, faces, map_pt):
    """The circle of a hole drilled square to a flat wall that runs into the bend beside it, else None. Unrolling the
    bend would stretch it, but CAD dimensions its centre on the flat wall."""
    walls = [faces[i] for i in dict.fromkeys(x.f for k in L.segs for x in bsegs[k].e.faces) if not faces[i].skin]
    if not walls or any(f.kind != "cyl" or f.convex or not _same_axis(f.axis, walls[0].axis) or abs(f.r - walls[0].r) > 1e-3
                        for f in walls):
        return None
    if sum(any(f.bins[k] for f in walls) for k in range(360)) <= 350:
        return None
    ax, r = walls[0].axis, walls[0].r
    flat = next((faces[i] for i in dict.fromkeys(L.tags) if faces[i].kind == "plane" and abs(vdot(faces[i].n, ax.d)) > 0.9999), None)
    if flat is None:
        return None
    c = map_pt(flat.idx, vadd(ax.o, vmul(ax.d, vdot(vsub(flat.p0, ax.o), flat.n) / vdot(ax.d, flat.n))))
    pts = [[c[0] + r * math.cos(TAU * i / 72), c[1] - r * math.sin(TAU * i / 72)] for i in range(72)]
    return Rec(pts=pts, tags=[flat.idx] * 72, segs=L.segs, A=G.area(pts))


# ---------- main analysis ----------
def _same_axis(a, b):
    if abs(abs(vdot(a.d, b.d)) - 1) > 1e-5:
        return False
    q = vsub(b.o, a.o)
    return vlen(vsub(q, vmul(a.d, vdot(q, a.d)))) < 1e-3


def _group_bends(cyls, faces, adj):
    """Cylinder faces that belong to one bend: same axis and radius, and they touch or lie between the same flats
    (a hole in the bend splits its face). Two tabs on one line stay two bends."""
    out = []
    for f in cyls:
        flats = {to for to, _ in adj.get(f.idx, []) if faces[to].kind == "plane"}
        near = {to for to, _ in adj.get(f.idx, [])}
        hit = [g for g in out if abs(g[0][0].r - f.r) < 1e-3 and _same_axis(g[0][0].axis, f.axis)
               and (any(x.idx in near for x in g[0]) or len(flats & g[1]) > 1)]
        if not hit:
            out.append(([f], set(flats)))
            continue
        first = hit[0]
        first[0].append(f)
        first[1].update(flats)
        for g in hit[1:]:
            first[0].extend(g[0])
            first[1].update(g[1])
            out.remove(g)
    return [g for g, _ in out]


def analyze_body(brep, mesh_faces=None, k_factor=None):
    """Recognise the sheet metal features of one body and unfold it.

    ``mesh_faces`` (from :func:`.mesh.mesh_faces`) gives exact face areas and normal
    samples; ``k_factor`` overrides the DIN 6935 neutral-fibre factor.
    Returns a :class:`Rec` with ``isSheet``, ``t``, ``bends``, ``flat`` and more.
    """
    faces = brep.faces
    for i, f in enumerate(faces):
        f.meshFace = mesh_faces[i] if mesh_faces else None
        _prep_face(f, f.meshFace)
    edges = list(brep.edges.values())
    total_area = sum((f.area or 0) for f in faces)
    bmin = [1e18, 1e18, 1e18]
    bmax = [-1e18, -1e18, -1e18]
    for f in faces:
        for p in f.pts:
            for k in range(3):
                bmin[k] = min(bmin[k], p[k])
                bmax[k] = max(bmax[k], p[k])
    diag = vdist(bmin, bmax)
    res = Rec(faces=faces, edges=edges, bbox=Rec(min=bmin, max=bmax), diag=diag, totalArea=total_area, warnings=[])

    # ---- thickness candidates ----
    planes = [f for f in faces if f.kind == "plane" and f.get("poly2") and len(f.poly2.outer) >= 3]
    for f in planes:
        f.samples2 = _interior_samples(f)
        f.samples3 = [vadd(f.p0, vadd(vmul(f.frame.u, q[0]), vmul(f.frame.v, q[1]))) for q in f.samples2]
    cands, pairs = [], []
    lim_d = max(30, diag * 0.5)
    for i in range(len(planes)):
        a = planes[i]
        for j in range(i + 1, len(planes)):
            b = planes[j]
            if vdot(a.n, b.n) > -0.9995:
                continue
            d = vdot(vsub(a.p0, b.p0), a.n)
            if d <= 1e-4 or d > lim_d:
                continue
            s_, o_ = (a, b) if a.area2 < b.area2 else (b, a)
            hit = 0
            for p3 in s_.samples3:
                if G.inside_shape(o_.to2(p3), o_.poly2):
                    hit += 1
            if not hit or not s_.samples3:
                continue
            frac = hit / len(s_.samples3)
            w = frac * min(a.area2, b.area2)
            pairs.append(Rec(a=a.idx, b=b.idx, d=d, w=w, kind="plane"))
            cands.append(Rec(d=d, w=w))
    cyls = [f for f in faces if f.kind == "cyl"]
    for i in range(len(cyls)):
        a = cyls[i]
        for j in range(i + 1, len(cyls)):
            b = cyls[j]
            if abs(vdot(a.axis.d, b.axis.d)) < 0.9999:
                continue
            q = vsub(b.axis.o, a.axis.o)
            off = vlen(vsub(q, vmul(a.axis.d, vdot(q, a.axis.d))))
            if off > 1e-3 * max(1, a.r):
                continue
            if a.convex == b.convex:
                continue
            cv, cc = (a, b) if a.convex else (b, a)
            d = cv.r - cc.r
            if d <= 1e-4:
                continue
            ov = 0
            for k in range(360):
                if a.bins[k] and b.bins[k]:
                    ov += 1
            if ov < 2:
                continue
            w = min(a.area, b.area) * 0.8
            pairs.append(Rec(a=a.idx, b=b.idx, d=d, w=w, kind="cyl", inner=cc.idx, outer=cv.idx))
            cands.append(Rec(d=d, w=w))
    rounds = [f for f in faces if f.kind in ("torus", "sphere")]
    for i in range(len(rounds)):
        a = rounds[i]
        for j in range(i + 1, len(rounds)):
            b = rounds[j]
            if a.kind != b.kind or a.convex == b.convex:
                continue
            if a.kind == "sphere":
                if vdist(a.fit.c, b.fit.c) > 1e-3:
                    continue
            else:
                if (vdist(a.fit.axis.o, b.fit.axis.o) > 1e-3 or abs(abs(vdot(a.fit.axis.d, b.fit.axis.d)) - 1) > 1e-4
                        or abs(a.fit.R - b.fit.R) > 1e-3):
                    continue
            d = abs(a.fit.r - b.fit.r)
            if d < 1e-4:
                continue
            w = min(a.area, b.area) * 0.5
            pairs.append(Rec(a=a.idx, b=b.idx, d=d, w=w, kind=a.kind))
            cands.append(Rec(d=d, w=w))
    # cluster the distances, weighted by overlapping area
    cands.sort(key=lambda c: c.d)
    best = None
    for c in cands:
        tol = max(0.003, c.d * 0.006)
        w = wd = 0.0
        for o in cands:
            if abs(o.d - c.d) <= tol:
                w += o.w
                wd += o.w * o.d
        if best is None or w > best["w"]:
            best = {"w": w, "d": wd / w}
    if best is None:
        res.isSheet = False
        res.reason = "No parallel faces at a constant distance were found, so the part has no sheet thickness."
        return res
    t = jround(best["d"] * 1e4) / 1e4
    res.t = t
    tol_t = max(0.005, t * 0.01)
    partner = {}
    for p in pairs:
        if abs(p.d - t) <= tol_t:
            for x, y in ((p.a, p.b), (p.b, p.a)):
                partner.setdefault(x, []).append(y)
    res.pairs = [p for p in pairs if abs(p.d - t) <= tol_t]
    other_t = [p for p in pairs if abs(p.d - t) > tol_t and p.d < t * 0.95 and p.w > total_area * 0.01]

    # ---- smooth patches (union-find over smooth shared edges) ----
    parent = list(range(len(faces)))

    def find(i):
        root = i
        while parent[root] != root:
            root = parent[root]
        while parent[i] != root:
            parent[i], i = root, parent[i]
        return root

    def uni(a, b):
        a, b = find(a), find(b)
        if a != b:
            parent[a] = b

    for e in edges:
        if len(e.faces) != 2:
            continue
        fa, fb = faces[e.faces[0].f], faces[e.faces[1].f]
        if fa is fb:
            continue
        pm = e.pts[len(e.pts) // 2]
        na, nb = normal_at(fa, pm), normal_at(fb, pm)
        e.dihedralCos = vdot(na, nb)
        e.smooth = e.dihedralCos > 0.966  # < 15 deg
        if e.smooth:
            uni(fa.idx, fb.idx)
    patches = {}
    for f in faces:
        patches.setdefault(find(f.idx), []).append(f.idx)
    skin_patch = {r: True for r, fl in patches.items() if any(i in partner for i in fl)}
    color = {}

    def corner(r):
        # two skin faces that meet in a sharp corner lie on the same side of the sheet
        for fi in patches[r]:
            for L in faces[fi].loops:
                for oe in L.edges:
                    for x in oe.e.faces:
                        o = find(x.f)
                        if o != r and o in color:
                            return color[o]
        return 0

    for r0 in sorted(skin_patch, key=lambda r: -sum(faces[i].area or 0 for i in patches[r])):
        if r0 in color:
            continue
        color[r0] = corner(r0)
        q = deque([r0])
        while q:
            r = q.popleft()
            for fi in patches[r]:
                for pj in partner.get(fi, []):
                    rj = find(pj)
                    if rj not in skin_patch:
                        continue
                    if rj not in color:
                        color[rj] = 1 - color[r]
                        q.append(rj)
    skin_area = 0.0
    for f in faces:
        r = find(f.idx)
        f.skin = r in skin_patch
        f.side = color[r] if f.skin else -1
        if f.skin:
            skin_area += f.area or 0
    res.skinFraction = skin_area / total_area if total_area else 0.0
    sizes = sorted([bmax[0] - bmin[0], bmax[1] - bmin[1], bmax[2] - bmin[2]], reverse=True)
    res.isSheet = res.skinFraction > 0.6 and t <= 25 and t < sizes[1] * 0.35
    if not res.isSheet:
        if res.skinFraction <= 0.6:
            res.reason = (f"Only {to_fixed(res.skinFraction * 100, 0)} % of the surface is constant-thickness sheet; "
                          "this looks like a machined, cast or solid part.")
        else:
            res.reason = f"Wall thickness {to_fixed(t, 2)} mm is too large relative to the part size for sheet metal."
    if other_t:
        vals = list(dict.fromkeys(to_fixed(p.d, 2) for p in other_t))[:3]
        res.warnings.append(Rec(code="var-thickness", text=(
            f"Some areas have a different wall thickness ({', '.join(vals)} mm), which suggests coining, machining or a countersink.")))

    # ---- side choice ----
    side_area = [0.0, 0.0]
    for f in faces:
        if f.skin and f.kind == "plane":
            side_area[f.side] += f.get("area2") or 0
    A = 0 if side_area[0] >= side_area[1] else 1
    res.sideA = A
    side_a = [f for f in faces if f.skin and f.side == A]

    # ---- which faces of side A touch ----
    adj = {}
    for e in edges:
        if len(e.faces) < 2:
            continue
        fs = list(dict.fromkeys(x.f for x in e.faces))
        if len(fs) != 2:
            continue
        a_, b_ = fs
        if not (faces[a_].skin and faces[b_].skin and faces[a_].side == A and faces[b_].side == A):
            continue
        for x, y in ((a_, b_), (b_, a_)):
            adj.setdefault(x, []).append((y, e))

    # ---- bends ----
    def middle(f):
        return vmul([sum(q[k] for q in f.pts) for k in range(3)], 1 / len(f.pts))

    bends = []
    bend_of_face = {}
    cyl_skin = [f for f in faces if f.skin and f.kind == "cyl" and not f.full]
    other_side = [f for f in cyl_skin if f.side != A]
    for g in _group_bends([f for f in cyl_skin if f.side == A], faces, adj):
        f = g[0]
        inner = not f.convex
        bins = bytearray(360)
        for x in g:
            for k in range(360):
                if x.bins[k]:
                    bins[k] = 1
        cov = sum(bins)
        zmin = min(x.zmin for x in g)
        zmax = max(x.zmax for x in g)
        partner_faces = list(dict.fromkeys(pj for x in g for pj in partner.get(x.idx, [])))
        # the other side of the bend; it shares the axis only when the sheet keeps its thickness around the corner
        twin = next((faces[i] for i in partner_faces if faces[i].kind == "cyl"), None)
        if twin is None:
            near = sorted(((vdist(middle(f), middle(x)), x.idx) for x in other_side
                           if x.convex != f.convex and abs(vdot(x.axis.d, f.axis.d)) > 0.9999))
            if near and near[0][0] < 3 * t:
                twin = faces[near[0][1]]
                partner_faces.append(twin.idx)
        Ri = f.r if inner else twin.r if twin else max(0.0, f.r - t)
        Ro = f.r if not inner else twin.r if twin else f.r + t
        b = Rec(id=len(bends), faces=[x.idx for x in g], axis=f.axis, Ri=Ri, Ro=Ro, sideAInner=inner, angleCov=cov,
                length=zmax - zmin, zmin=zmin, zmax=zmax, partnerFaces=partner_faces)
        for x in g:
            bend_of_face[x.idx] = b.id
        for pj in partner_faces:
            if faces[pj].kind == "cyl":
                bend_of_face[pj] = b.id
        bends.append(b)
    res.bends = bends

    # ---- formed / non-developable skin regions ----
    formed = [f for f in faces if f.skin and f.kind != "plane" and not (f.kind == "cyl" and not f.full and f.idx in bend_of_face)]
    res.formedFaces = [f.idx for f in formed]
    formed_area_a = sum((f.area or 0) for f in formed if f.side == A)
    side_a_area = sum((f.area or 0) for f in side_a)
    res.formedFraction = formed_area_a / side_a_area if side_a_area else 0.0
    walls = [f for f in faces if f.skin and f.side == A and f.kind == "cyl" and f.full and f.axLen > 1.5 * t]
    res.drawnWalls = [Rec(face=f.idx, d=2 * ((f.r - t / 2) if f.convex else (f.r + t / 2)), h=f.axLen, axis=f.axis) for f in walls]

    # ---- unfolding (breadth-first over side-A faces) ----
    planar_a = [f for f in side_a if f.kind == "plane"]
    if not planar_a:
        res.unfold = Rec(ok=False, reason="No flat areas found to start the flat pattern.")
        return res
    base = max(planar_a, key=lambda f: f.get("area2") or 0)
    longest, lL = None, 0.0
    for L in base.loops:
        for oe in L.edges:
            if oe.e.curve.type == "line":
                l = vdist(oe.e.pts[0], oe.e.pts[-1])
                if l > lL:
                    lL = l
                    longest = vnorm(vsub(oe.e.pts[-1], oe.e.pts[0]))
    b_frame = frame_from_normal(base.n, longest or base.frame.u)
    o3 = base.p0
    bfu, bfv = b_frame.u, b_frame.v

    def flat2(Y):
        d = vsub(Y, o3)
        return [vdot(d, bfu), vdot(d, bfv)]

    res.baseFace = base.idx
    res.baseFrame = Rec(o=o3, u=b_frame.u, v=b_frame.v, n=b_frame.n)
    node = {base.idx: Rec(kind="plane", T=t_identity(), parentBend=None, depth=0)}
    queue = deque([base.idx])
    visited_bend = set()
    while queue:
        fi = queue.popleft()
        nd = node[fi]
        f = faces[fi]
        for to, e in adj.get(fi, []):
            if to in node:
                continue
            g = faces[to]
            if g.kind == "plane":
                if f.kind == "plane" and abs(vdot(f.n, g.n) - 1) < 1e-6:
                    node[to] = Rec(kind="plane", T=nd.get("T"), parentBend=nd.get("parentBend"), depth=nd.depth, via=fi)
                    queue.append(to)
                elif nd.kind == "bend" and nd.get("Texit"):
                    node[to] = Rec(kind="plane", T=nd.Texit, parentBend=nd.bend, depth=nd.depth + 1, via=fi)
                    queue.append(to)
                elif nd.kind == "formed":
                    node[to] = Rec(kind="plane", T=nd.T, parentBend=nd.get("parentBend"), depth=nd.depth, via=fi, approx=True)
                    queue.append(to)
                continue
            if g.kind == "cyl" and to in bend_of_face and not g.full:
                Tin = nd.get("T") if nd.kind in ("plane", "formed") else nd.get("Texit")
                if not Tin:
                    continue
                bend = bends[bend_of_face[to]]
                ax = g.axis
                rA = g.r
                pmid = e.pts[len(e.pts) // 2]
                th_in = _ang_of(ax, pmid)
                line_edges = []
                for L in g.loops:
                    for oe in L.edges:
                        if oe.e is e:
                            continue
                        c = oe.e.curve
                        p0, p1 = oe.e.pts[0], oe.e.pts[-1]
                        dr = vsub(p1, p0)
                        axial = c.type == "line" or (vlen(dr) > 1e-6 and abs(vdot(vnorm(dr), ax.d)) > 0.999)
                        if axial:
                            line_edges.append(_ang_of(ax, oe.e.pts[len(oe.e.pts) // 2]))

                def covered(a, g=g):
                    return g.bins[int(math.floor(_wrap(a) / D2R)) % 360] == 1

                tp, tn = covered(th_in + 3 * D2R), covered(th_in - 3 * D2R)
                s = 1 if (tp and not tn) else (-1 if (tn and not tp) else 1)
                thB = 0.0
                for th in line_edges:
                    sw = _wrap(s * (th - th_in))
                    if 1e-4 < sw < TAU - 1e-4 and sw > thB:
                        thB = sw
                if not thB:
                    thB = g.coverage * D2R
                Ri = bend.Ri
                Kf = k_factor if k_factor is not None else k_bend(Ri, t, thB / D2R)
                BA = thB * (Ri + Kf * t)

                def p_on(th, z, ax=ax, rA=rA):
                    return vadd(ax.o, vadd(vadd(vmul(ax.x, rA * math.cos(th)), vmul(ax.y, rA * math.sin(th))), vmul(ax.d, z)))

                def tang(th, ax=ax, s=s):
                    return vmul(vadd(vmul(ax.x, -math.sin(th)), vmul(ax.y, math.cos(th))), s)

                u_in = tang(th_in)
                th_out = th_in + s * thB
                Rz = axis_angle(ax.d, -s * thB)
                Xin0, Xout0 = p_on(th_in, 0), p_on(th_out, 0)
                Mt = vsub(vadd(Xin0, vmul(u_in, BA)), t_rv(Rec(R=Rz), Xout0))
                Texit = t_compose(Tin, Rec(R=Rz, t=Mt))
                bd = Rec(kind="bend", bend=bend.id, Tin=Tin, Texit=Texit, thIn=th_in, thOut=th_out, s=s, thB=thB,
                         BA=BA, Kf=Kf, rA=rA, uIn=u_in, depth=nd.depth, parentFace=fi, ax=ax)

                def unroll(X, h_out=False, ax=ax, s=s, th_in=th_in, thB=thB, Ri=Ri, Kf=Kf, Tin=Tin, u_in=u_in,
                           inner=bend.sideAInner, p_on=p_on, base_n=base.n):
                    q = vsub(X, ax.o)
                    z = vdot(q, ax.d)
                    th = math.atan2(vdot(q, ax.y), vdot(q, ax.x))
                    ph = _wrap(s * (th - th_in))
                    if ph > thB:
                        ph = 0.0 if ph > (thB + TAU) / 2 else thB
                    r = math.hypot(vdot(q, ax.x), vdot(q, ax.y))
                    h = (Ri - r) if inner else (r - (Ri + t))
                    base3 = t_ap(Tin, p_on(th_in, z))
                    u3 = t_rv(Tin, u_in)
                    Y = vadd(base3, vmul(u3, ph * (Ri + Kf * t)))
                    if h_out:
                        Y = vadd(Y, vmul(base_n, h))
                    return Y

                bd.unroll = unroll
                node[to] = bd
                queue.append(to)
                if bend.id not in visited_bend:
                    visited_bend.add(bend.id)
                    bend.update(angle=thB / D2R, Kf=Kf, BA=BA, s=s, node=to, parentFace=fi)
                continue
            Tc = nd.get("Texit") if nd.kind == "bend" else nd.get("T")
            if Tc:
                pb = nd.get("parentBend")
                if pb is None:
                    pb = nd.bend if nd.kind == "bend" else None
                node[to] = Rec(kind="formed", T=Tc, parentBend=pb, depth=nd.depth, via=fi, approx=True)
                queue.append(to)
    for fi, nd in node.items():
        if nd.kind == "plane" and nd.get("parentBend") is not None:
            b = bends[nd.parentBend]
            if b.get("childFace") is None:
                b.childFace = fi
    unvisited = [f for f in side_a if f.idx not in node]
    res.unfold = Rec(ok=True, node=node, unvisited=[f.idx for f in unvisited])
    if unvisited:
        res.warnings.append(Rec(code="unfold-partial", text=(
            f"{len(unvisited)} face(s) could not be reached when unfolding; the flat pattern may be incomplete.")))
    for b in bends:
        if b.get("angle") is None:
            b.angle = b.angleCov
            b.Kf = k_bend(b.Ri, t, b.angle)
            b.BA = b.angle * D2R * (b.Ri + b.Kf * t)
            b.unvisited = True

    # ---- map side-A faces to 2D ----
    def map_pt(fi, X):
        nd = node.get(fi)
        if nd is None:
            return None
        if nd.kind == "bend":
            return flat2(nd.unroll(X, False))
        return flat2(t_ap(nd.T, X))

    res.mapPt = map_pt
    res.flat2 = flat2
    flat_faces = {}
    for fi, nd in node.items():
        f = faces[fi]
        loops = []
        for L in f.loops:
            segs = []
            for oe in L.edges:
                P = oe.e.pts if oe.fwd else oe.e.pts[::-1]
                segs.append(Rec(e=oe.e, fwd=oe.fwd, pts=[map_pt(fi, X) for X in P]))
            pts = []
            for sg in segs:
                pts.extend(sg.pts[1:] if pts else sg.pts)
            if len(pts) > 2 and math.hypot(pts[0][0] - pts[-1][0], pts[0][1] - pts[-1][1]) < 1e-7:
                pts.pop()
            loops.append(Rec(outer=L.outer, segs=segs, pts=pts, A=G.area(pts)))
        flat_faces[fi] = Rec(fi=fi, kind=nd.kind, loops=loops)
    bsegs = []
    for fi, ff in flat_faces.items():
        for L in ff.loops:
            for sg in L.segs:
                others = [x.f for x in sg.e.faces if x.f != fi]
                internal = len(sg.e.faces) >= 2 and others and all(x in node for x in others)
                seam = len(sg.e.faces) >= 2 and all(x.f == fi for x in sg.e.faces)
                if internal or seam:
                    sg.internal = True
                    continue
                v0 = sg.e.v0 if sg.fwd else sg.e.v1
                v1 = sg.e.v1 if sg.fwd else sg.e.v0
                bsegs.append(Rec(fi=fi, v0=v0, v1=v1, pts=sg.pts, e=sg.e, other=others[0] if others else None))
    by_start = {}
    for i, b in enumerate(bsegs):
        by_start.setdefault(b.v0, []).append(i)
    used = bytearray(len(bsegs))
    loops = []
    for i in range(len(bsegs)):
        if used[i]:
            continue
        cur = i
        pts, tags, seg_idx = [], [], []
        start_v = bsegs[i].v0
        guard = 0
        while cur is not None and not used[cur]:
            guard += 1
            if guard > 100000:
                break
            used[cur] = 1
            b = bsegs[cur]
            seg_idx.append(cur)
            for k in range(1 if pts else 0, len(b.pts)):
                pts.append(b.pts[k])
                tags.append(b.fi)
            if b.v1 == start_v:
                break
            nx = [j for j in by_start.get(b.v1, []) if not used[j]]
            if not nx:  # geometric fallback
                end = b.pts[-1]
                bj, bdist = None, 0.02
                for j, c in enumerate(bsegs):
                    if used[j]:
                        continue
                    d = math.hypot(c.pts[0][0] - end[0], c.pts[0][1] - end[1])
                    if d < bdist:
                        bdist, bj = d, j
                cur = bj
                continue
            cur = nx[0]
        P, TG = [], []
        for k in range(len(pts)):
            if P and math.hypot(pts[k][0] - P[-1][0], pts[k][1] - P[-1][1]) <= 1e-6:
                continue
            P.append(pts[k])
            TG.append(tags[k])
        if len(P) > 1 and math.hypot(P[0][0] - P[-1][0], P[0][1] - P[-1][1]) <= 1e-6:
            P.pop()
            TG.pop()
        if len(P) >= 3:
            loops.append(Rec(pts=P, tags=TG, segs=seg_idx, A=G.area(P)))
    loops.sort(key=lambda L: -abs(L.A))
    outer_loops, inner_loops = [], []
    if loops:
        def rev(L):
            L.pts.reverse()
            L.tags.reverse()
            L.A = -L.A

        outer = loops[0]
        if outer.A < 0:
            rev(outer)
        outer_loops.append(outer)
        for L in loops[1:]:
            c = L.pts[0]
            if any(G.inside(c, o.pts) for o in outer_loops):
                if L.A > 0:
                    rev(L)
                inner_loops.append(L)
            else:
                if L.A < 0:
                    rev(L)
                outer_loops.append(L)
    inner_loops = [(_drilled(L, bsegs, faces, map_pt) if len(set(L.tags)) > 1 else None) or L for L in inner_loops]
    res.flat = Rec(faces=flat_faces, outer=outer_loops, inner=inner_loops, bsegs=bsegs)
    if len(outer_loops) > 1:
        res.warnings.append(Rec(code="flat-multi", text=(
            "The flat pattern splits into several pieces; the part may be an assembly or have closed or welded corners.")))
    # bend zone geometry in 2D
    for b in bends:
        if b.get("node") is None:
            continue
        nd = node[b.node]
        zs = []
        for fi in b.faces:
            g = faces[fi]
            zs += [g.zmin, g.zmax]
        z0, z1 = min(zs), max(zs)
        ax = nd.ax

        def P3(th, z, ax=ax, nd=nd):
            return vadd(ax.o, vadd(vadd(vmul(ax.x, math.cos(th) * nd.rA), vmul(ax.y, math.sin(th) * nd.rA)), vmul(ax.d, z)))

        e0a, e0b = flat2(nd.unroll(P3(nd.thIn, z0))), flat2(nd.unroll(P3(nd.thIn, z1)))
        e1a, e1b = flat2(nd.unroll(P3(nd.thOut, z0))), flat2(nd.unroll(P3(nd.thOut, z1)))
        b.flat = Rec(entry=[e0a, e0b], exit=[e1a, e1b],
                     center=[[(e0a[0] + e1a[0]) / 2, (e0a[1] + e1a[1]) / 2], [(e0b[0] + e1b[0]) / 2, (e0b[1] + e1b[1]) / 2]])
        dx, dy = e0b[0] - e0a[0], e0b[1] - e0a[1]
        L = math.hypot(dx, dy) or 1
        b.flat.dir = [dx / L, dy / L]
        ux, uy = e1a[0] - e0a[0], e1a[1] - e0a[1]
        Lu = math.hypot(ux, uy) or 1
        b.flat.u = [ux / Lu, uy / Lu]
        b.flat.len = L
        b.length = z1 - z0
        b.direction = "up" if b.sideAInner else "down"
    if outer_loops:
        o = outer_loops[0]
        res.flat.area = sum(abs(l.A) for l in outer_loops) - sum(abs(l.A) for l in inner_loops)
        res.flat.minRect = G.min_rect(o.pts)
        res.flat.bbox = G.bbox(o.pts)
        res.flat.cutLength = sum(G.perimeter(l.pts) for l in outer_loops) + sum(G.perimeter(l.pts) for l in inner_loops)

    def unflat(fi, p2, h=0.0):
        """Flat 2D point (on face ``fi``) back to the 3D part."""
        nd = node.get(fi)
        if nd is None:
            return None
        if nd.kind == "bend":
            nd = node.get(nd.parentFace) or nd
        Tm = nd.get("T") or nd.get("Tin")
        if not Tm:
            return None
        Y = vadd(o3, vadd(vadd(vmul(bfu, p2[0]), vmul(bfv, p2[1])), vmul(b_frame.n, h)))
        return t_ap(t_inverse(Tm), Y)

    res.unflat = unflat

    def chain_of(fi):
        """Bends that face ``fi`` lies beyond, root first and deepest last."""
        out = []
        cur = node.get(fi)
        first = True
        guard = 0
        while cur is not None and guard < 400:
            guard += 1
            if cur.kind == "bend":
                pb = cur.bend
                if first:
                    first = False
                    cur = node.get(bends[pb].parentFace)
                    continue
            else:
                pb = cur.get("parentBend")
            first = False
            if pb is None:
                break
            out.append(pb)
            cur = node.get(bends[pb].parentFace)
        return out[::-1]

    res.chainOf = chain_of
    res.mass = None
    return res
