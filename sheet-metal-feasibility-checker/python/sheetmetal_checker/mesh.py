"""Surface meshing of B-rep faces without a CAD kernel.

Each face is mapped to its surface parameters (u, v), cut into small cells so curved
faces stay true to the surface, triangulated (constrained Delaunay from shapely) and
mapped back to 3D with analytic normals. The face areas and the normal samples are
what the recognition needs; the mesh itself is used for 3D plots.
Port of ``app/js/tess.js`` (the app uses earcut, this port uses GEOS).
"""
from __future__ import annotations

import math

import numpy as np
import shapely
from shapely.geometry import Polygon, box

from ._util import TAU, Rec, clamp, vadd, vcross, vdist, vdot, vlen, vmul, vnorm, vperp, vsub


def _near(x, ref):
    return x + TAU * round_half_up((ref - x) / TAU)


def round_half_up(x):
    return math.floor(x + 0.5)


# ---------- surface models: inverse map, map, normal ----------
class SurfModel:
    def __init__(self, **kw):
        self.pu = self.pv = False
        self.su = self.sv = 1.0
        self.ru = self.rv = None
        self.apexV = None
        self.cellsU = self.cellsV = None
        self.__dict__.update(kw)


def surf_model(f):
    s = f.surf
    if s is not None and s.type == "offset" and s.get("base") is not None:
        b = s.base
        if b.type == "plane":
            s = Rec(type="plane", ax=Rec(b.ax, o=vadd(b.ax.o, vmul(b.ax.z, s.dist))))
        elif b.type == "cylinder":
            s = Rec(type="cylinder", ax=b.ax, r=b.r + s.dist)
        elif b.type == "sphere":
            s = Rec(type="sphere", ax=b.ax, r=b.r + s.dist)
        elif b.type == "torus":
            s = Rec(type="torus", ax=b.ax, R=b.R, r=b.r + s.dist)
    if s is None:
        return None
    sg = 1.0 if f.sense else -1.0
    t = s.type
    if t == "bspline":
        return _bspline_model(s.bs, sg)
    if t not in ("plane", "cylinder", "cone", "sphere", "torus"):
        return None
    ax = s.ax
    o, X, Y, Z = ax.o, ax.x, ax.y, ax.z

    def rad(u):
        return vadd(vmul(X, math.cos(u)), vmul(Y, math.sin(u)))

    def loc(p):
        q = vsub(p, o)
        return vdot(q, X), vdot(q, Y), vdot(q, Z)

    if t == "plane":
        n = vmul(Z, sg)
        return SurfModel(kind="plane",
                         inv=lambda p, g=None: list(loc(p)[:2]),
                         map=lambda u, v: vadd(o, vadd(vmul(X, u), vmul(Y, v))),
                         nrm=lambda u, v: n)
    if t == "cylinder":
        r = s.r

        def inv(p, g=None):
            x, y, z = loc(p)
            return [math.nan if math.hypot(x, y) < 1e-9 else math.atan2(y, x), z]

        return SurfModel(kind="cyl", pu=True, su=r, ru=r, inv=inv,
                         map=lambda u, v: vadd(o, vadd(vmul(rad(u), r), vmul(Z, v))),
                         nrm=lambda u, v: vmul(rad(u), sg))
    if t == "cone":
        r = s.r
        ta, ca, sa = math.tan(s.semi), math.cos(s.semi), math.sin(s.semi)

        def inv(p, g=None):
            x, y, z = loc(p)
            return [math.nan if math.hypot(x, y) < 1e-9 else math.atan2(y, x), z]

        return SurfModel(kind="cone", pu=True, su=max(r, 1.0), ru=max(r, 0.5),
                         apexV=(-r / ta) if abs(ta) > 1e-9 else None, inv=inv,
                         map=lambda u, v: vadd(o, vadd(vmul(rad(u), r + v * ta), vmul(Z, v))),
                         nrm=lambda u, v: vmul(vsub(vmul(rad(u), ca), vmul(Z, sa)), sg))
    if t == "sphere":
        r = s.r

        def inv(p, g=None):
            x, y, z = loc(p)
            return [math.nan if math.hypot(x, y) < 1e-9 * r else math.atan2(y, x), math.asin(clamp(z / r, -1, 1))]

        return SurfModel(kind="sphere", pu=True, su=r, sv=r, ru=r, rv=r, inv=inv,
                         map=lambda u, v: vadd(o, vmul(vadd(vmul(rad(u), math.cos(v)), vmul(Z, math.sin(v))), r)),
                         nrm=lambda u, v: vmul(vadd(vmul(rad(u), math.cos(v)), vmul(Z, math.sin(v))), sg))
    # torus
    R, r = s.R, s.r

    def inv(p, g=None):
        x, y, z = loc(p)
        rho = math.hypot(x, y)
        return [math.nan if rho < 1e-9 else math.atan2(y, x), math.atan2(z, rho - R)]

    return SurfModel(kind="torus", pu=True, pv=True, su=R + r, sv=r, ru=R + r, rv=r, inv=inv,
                     map=lambda u, v: vadd(o, vadd(vmul(rad(u), R + r * math.cos(v)), vmul(Z, r * math.sin(v)))),
                     nrm=lambda u, v: vmul(vadd(vmul(rad(u), math.cos(v)), vmul(Z, math.sin(v))), sg))


def _bspline_model(bs, sg):
    u0, u1, v0, v1 = bs.u0, bs.u1, bs.v0, bs.v1
    du, dv = u1 - u0, v1 - v0

    def ev(u, v):
        return bs.eval(clamp(u, u0, u1), clamp(v, v0, v1))

    def deriv(u, v):
        hu, hv = 1e-5 * du, 1e-5 * dv
        ua, ub = max(u0, u - hu), min(u1, u + hu)
        va, vb = max(v0, v - hv), min(v1, v + hv)
        return vmul(vsub(ev(ub, v), ev(ua, v)), 1 / (ub - ua)), vmul(vsub(ev(u, vb), ev(u, va)), 1 / (vb - va))

    K = 16
    grid = []
    for i in range(K + 1):
        for j in range(K + 1):
            u, v = u0 + du * i / K, v0 + dv * j / K
            grid.append((u, v, ev(u, v)))
    lu = sum(vdist(ev(u0 + du * i / K, v0 + dv / 2), ev(u0 + du * (i + 1) / K, v0 + dv / 2)) for i in range(K))
    lv = sum(vdist(ev(u0 + du / 2, v0 + dv * i / K), ev(u0 + du / 2, v0 + dv * (i + 1) / K)) for i in range(K))
    su = (lu / du) if du and lu else 1.0
    sv = (lv / dv) if dv and lv else 1.0

    def newton(p, u, v):
        for _ in range(16):
            S = ev(u, v)
            r = vsub(S, p)
            Su, Sv = deriv(u, v)
            a, b, c = vdot(Su, Su), vdot(Su, Sv), vdot(Sv, Sv)
            g1, g2 = vdot(Su, r), vdot(Sv, r)
            det = a * c - b * b
            if abs(det) < 1e-18:
                break
            xu = (-g1 * c + g2 * b) / det
            xv = (-g2 * a + g1 * b) / det
            u = clamp(u + xu, u0, u1)
            v = clamp(v + xv, v0, v1)
            if abs(xu) < 1e-10 * du and abs(xv) < 1e-10 * dv:
                break
        return u, v, vdist(ev(u, v), p)

    def inv(p, guess=None):
        best = newton(p, guess[0], guess[1]) if guess else None
        if best is None or best[2] > 1e-3 * (lu + lv):
            g, gd = grid[0], math.inf
            for q in grid:
                d = vdist(q[2], p)
                if d < gd:
                    gd, g = d, q
            b2 = newton(p, g[0], g[1])
            if best is None or b2[2] < best[2]:
                best = b2
        return [best[0], best[1]]

    def nrm(u, v):
        Su, Sv = deriv(u, v)
        n = vcross(Su, Sv)
        L = vlen(n)
        return vmul(n, sg / L) if L > 1e-14 else [0.0, 0.0, sg]

    return SurfModel(kind="bspline", su=su, sv=sv, cellsU=10, cellsV=10, inv=inv, map=ev, nrm=nrm)


# ---------- loops in parameter space ----------
def _unwrap_loop(M, pts):
    P = []
    prev = None
    for p in pts:
        u, v = M.inv(p, prev)
        if prev is not None:
            if M.pu:
                u = prev[0] if math.isnan(u) else _near(u, prev[0])
            if M.pv:
                v = _near(v, prev[1])
        P.append([u, v])
        if not math.isnan(u):
            prev = [u, v]
    first_ok = next((q for q in P if not math.isnan(q[0])), None)
    if first_ok is None:
        return None
    for i in range(len(P)):
        if math.isnan(P[i][0]):
            P[i][0] = P[i - 1][0] if i > 0 and not math.isnan(P[i - 1][0]) else first_ok[0]
    a, b = P[-1], P[0]
    wu = round_half_up(((_near(b[0], a[0]) - a[0]) + (a[0] - b[0])) / TAU) if M.pu else 0
    wv = round_half_up(((_near(b[1], a[1]) - a[1]) + (a[1] - b[1])) / TAU) if M.pv else 0
    return Rec(P=P, wu=wu, wv=wv)


def _area_of(P):
    A = 0.0
    n = len(P)
    for i in range(n):
        p, q = P[i], P[(i + 1) % n]
        A += p[0] * q[1] - q[0] * p[1]
    return A / 2


def _swap(P):
    return [[q[1], q[0]] for q in P]


def _cut_open(P, w, uc):
    """Open a loop that winds once around the periodic direction at the cut ``uc``."""
    n = len(P)
    ext = P + [[P[0][0] + w * TAU, P[0][1]]]
    for i in range(n):
        a, b = ext[i], ext[i + 1]
        ka = math.floor((a[0] - uc) / TAU)
        kb = math.floor((b[0] - uc) / TAU)
        if ka == kb:
            continue
        target = uc + max(ka, kb) * TAU
        t = (target - a[0]) / (b[0] - a[0])
        c = [target, a[1] + t * (b[1] - a[1])]
        path = [c]
        for j in range(i + 1, n + 1):
            path.append(list(ext[j]))
        for j in range(1, i + 1):
            path.append([P[j][0] + w * TAU, P[j][1]])
        path.append([c[0] + w * TAU, c[1]])
        k = round_half_up((path[0][0] - uc) / TAU)
        path = [[q[0] - k * TAU, q[1]] for q in path]
        if w < 0:
            path.reverse()
        k2 = round_half_up((path[0][0] - uc) / TAU)
        if k2:
            path = [[q[0] - k2 * TAU, q[1]] for q in path]
        return path
    return None


def _cut_angle(holes, fallback):
    if not holes:
        return fallback
    iv = []
    for H in holes:
        lo = min(q[0] for q in H)
        hi = max(q[0] for q in H)
        iv.append((lo, hi))
    base = iv[0][0]
    norm = sorted(((math.fmod(math.fmod(lo - base, TAU) + TAU, TAU), math.fmod(math.fmod(lo - base, TAU) + TAU, TAU) + (hi - lo)) for lo, hi in iv), key=lambda x: x[0])
    best, best_gap, end = None, -1, norm[0][1]
    for i in range(1, len(norm) + 1):
        nxt = norm[i][0] if i < len(norm) else norm[0][0] + TAU
        if nxt - end > best_gap:
            best_gap = nxt - end
            best = (end + nxt) / 2
        if i < len(norm):
            end = max(end, norm[i][1])
    return base + best


def _region_of(f, M):
    loops = []
    vertex_pt = None
    for L in f.loops:
        if L.get("vertexOnly"):
            vertex_pt = M.inv(L.pts[0], None)
            continue
        if len(L.pts) < 3:
            continue
        U = _unwrap_loop(M, L.pts)
        if U:
            loops.append(U)
    if not loops:
        return None
    swapped = False
    if M.pv and any(l.wv for l in loops) and not any(l.wu for l in loops):
        swapped = True
        for l in loops:
            l.P = _swap(l.P)
            l.wu, l.wv = l.wv, l.wu
    W = [l for l in loops if l.wu]
    N = [l for l in loops if not l.wu]
    if any(l.wu for l in loops) and any(l.wv for l in loops):
        return None  # full torus: not handled
    if not W:
        by_a = sorted(N, key=lambda l: -abs(_area_of(l.P)))
        outer = by_a[0].P
        holes = [l.P for l in by_a[1:]]
        periodic = M.pv if swapped else M.pu
        if periodic:
            lo = min(q[0] for q in outer)
            hi = max(q[0] for q in outer)
            mid = (lo + hi) / 2
            nh = []
            for H in holes:
                m = sum(q[0] for q in H) / len(H)
                k = round_half_up((mid - m) / TAU)
                nh.append([[q[0] + k * TAU, q[1]] for q in H] if k else H)
            holes = nh
    else:
        uc = _cut_angle([l.P for l in N], W[0].P[0][0])
        hs = []
        for l in N:
            m = sum(q[0] for q in l.P) / len(l.P)
            k = math.floor((m - uc) / TAU)
            hs.append([[q[0] - k * TAU, q[1]] for q in l.P] if k else l.P)

        def v_mean(l):
            return sum(q[1] for q in l.P) / len(l.P)

        if len(W) >= 2:
            srt = sorted(W, key=v_mean)
            A = _cut_open(srt[0].P, srt[0].wu, uc)
            B = _cut_open(srt[-1].P, srt[-1].wu, uc)
            if not A or not B:
                return None
            outer = A + B[::-1]
            holes = hs
        else:
            l = W[0]
            A = _cut_open(l.P, l.wu, uc)
            if not A:
                return None
            vp = None
            if vertex_pt is not None and not swapped:
                vp = vertex_pt[1]
            elif M.kind == "cone" and M.apexV is not None:
                vp = M.apexV
            elif M.kind == "sphere":
                sg = 1 if f.sense else -1
                vp = math.pi / 2 if (l.wu > 0) == (sg > 0) else -math.pi / 2
            if vp is None:
                return None
            outer = A + [[uc + TAU, vp], [uc, vp]]
            holes = hs
    return outer, holes, swapped


# ---------- triangulation ----------
def _step_for(r, lo, hi):
    if not r or r <= 0:
        return hi
    a = 2 * math.acos(clamp(1 - 0.01 / r, -1, 1))
    return clamp(a, lo, hi)


def _polygons(geom):
    if geom is None or geom.is_empty:
        return []
    if geom.geom_type == "Polygon":
        return [geom]
    if hasattr(geom, "geoms"):
        out = []
        for g in geom.geoms:
            out.extend(_polygons(g))
        return out
    return []


def _clean_ring(R):
    pts = [tuple(q) for q in R]
    if len(pts) > 3 and pts[0] == pts[-1]:
        pts = pts[:-1]
    return pts


def _shape(rings, ku=1.0, kv=1.0):
    rs = [[(q[0] * ku, q[1] * kv) for q in _clean_ring(R)] for R in rings]
    rs = [r for r in rs if len(r) >= 3]
    if not rs:
        return None
    try:
        poly = Polygon(rs[0], rs[1:])
    except Exception:
        return None
    if not poly.is_valid:
        poly = shapely.make_valid(poly)
    return poly


def _triangulate(geom, ku, kv, swapped, push):
    """Constrained Delaunay triangles of a polygonal geometry given in scaled units."""
    for poly in _polygons(geom):
        if poly.area <= 0:
            continue
        tris = shapely.constrained_delaunay_triangles(poly)
        for tri in _polygons(tris):
            c = list(tri.exterior.coords)[:3]
            uv = [(x / ku, y / kv) for x, y in c]
            if swapped:
                uv = [(b, a) for a, b in uv]
            push(uv, (0, 1, 2))


def _face_mesh(f, M):
    reg = _region_of(f, M)
    if not reg:
        return None
    outer, holes, swapped = reg
    verts, tris = [], []

    def push(uv, tri):
        base = len(verts)
        for u, v in uv:
            verts.append((M.map(u, v), M.nrm(u, v)))
        for i in range(0, len(tri), 3):
            tris.append((base + tri[i], base + tri[i + 1], base + tri[i + 2]))

    lo0 = min(q[0] for q in outer)
    hi0 = max(q[0] for q in outer)
    lo1 = min(q[1] for q in outer)
    hi1 = max(q[1] for q in outer)
    if M.kind == "plane":
        ku = kv = 1.0
        shape = _shape([outer] + holes)
        if shape is None:
            return None
        size = max(hi0 - lo0, hi1 - lo1)
        cs = max(size / 10, 4)
        n0 = max(1, min(12, round_half_up((hi0 - lo0) / cs)))
        n1 = max(1, min(12, round_half_up((hi1 - lo1) / cs)))
        if (not holes and len(outer) <= 16) or n0 * n1 == 1:
            _triangulate(shape, ku, kv, False, push)
        else:
            d0, d1 = (hi0 - lo0) / n0, (hi1 - lo1) / n1
            for i in range(n0):
                a0 = lo0 - 1e-7 if i == 0 else lo0 + d0 * i
                a1 = hi0 + 1e-7 if i == n0 - 1 else lo0 + d0 * (i + 1)
                for j in range(n1):
                    b0 = lo1 - 1e-7 if j == 0 else lo1 + d1 * j
                    b1 = hi1 + 1e-7 if j == n1 - 1 else lo1 + d1 * (j + 1)
                    _triangulate(shape.intersection(box(a0, b0, a1, b1)), ku, kv, False, push)
    else:
        r0 = M.rv if swapped else M.ru
        r1 = M.ru if swapped else M.rv
        if M.kind == "bspline":
            n0, n1 = M.cellsU, M.cellsV
        else:
            n0 = max(1, math.ceil((hi0 - lo0) / _step_for(r0, 5 * math.pi / 180, 15 * math.pi / 180) - 1e-9))
            curved1 = M.kind in ("torus", "sphere")
            n1 = max(1, math.ceil((hi1 - lo1) / _step_for(r1, 7.5 * math.pi / 180, 20 * math.pi / 180) - 1e-9)) if curved1 else 1
        e0 = 1e-6 * max(1, abs(hi0 - lo0))
        e1 = 1e-6 * max(1, abs(hi1 - lo1))
        span = (hi0 - lo0) * (hi1 - lo1)
        rect = (not holes
                and all(abs(q[0] - lo0) < e0 or abs(q[0] - hi0) < e0 or abs(q[1] - lo1) < e1 or abs(q[1] - hi1) < e1 for q in outer)
                and any(abs(q[0] - lo0) < e0 for q in outer) and any(abs(q[0] - hi0) < e0 for q in outer)
                and any(abs(q[1] - lo1) < e1 for q in outer) and any(abs(q[1] - hi1) < e1 for q in outer)
                and abs(abs(_area_of(outer)) - span) < 1e-6 * max(1e-9, span))
        if rect:
            m0, m1 = max(n0, 1), max(n1, 1)
            uv, tri = [], []
            for j in range(m1 + 1):
                for i in range(m0 + 1):
                    a = lo0 + (hi0 - lo0) * i / m0
                    b = lo1 + (hi1 - lo1) * j / m1
                    uv.append((b, a) if swapped else (a, b))
            for j in range(m1):
                for i in range(m0):
                    k = j * (m0 + 1) + i
                    tri += [k, k + 1, k + m0 + 2, k, k + m0 + 2, k + m0 + 1]
            push(uv, tri)
        else:
            ku = M.sv if swapped else M.su
            kv = M.su if swapped else M.sv
            shape = _shape([outer] + holes, ku, kv)
            if shape is None:
                return None
            if n0 * n1 == 1:
                _triangulate(shape, ku, kv, swapped, push)
            else:
                d0, d1 = (hi0 - lo0) / n0, (hi1 - lo1) / n1
                for i in range(n0):
                    a0 = lo0 - 1e-7 if i == 0 else lo0 + d0 * i
                    a1 = hi0 + 1e-7 if i == n0 - 1 else lo0 + d0 * (i + 1)
                    for j in range(n1):
                        if n1 == 1:
                            b0, b1 = lo1 - 1, hi1 + 1
                        else:
                            b0 = lo1 - 1e-7 if j == 0 else lo1 + d1 * j
                            b1 = hi1 + 1e-7 if j == n1 - 1 else lo1 + d1 * (j + 1)
                        cell = box(a0 * ku, b0 * kv, a1 * ku, b1 * kv)
                        _triangulate(shape.intersection(cell), ku, kv, swapped, push)
    if not tris:
        return None
    return verts, tris


def _fallback_face(f):
    """Project the loops on their best plane (Newell) and triangulate the raw points."""
    loops = [L for L in f.loops if len(L.pts) >= 3]
    if not loops:
        return None
    L0 = max(loops, key=lambda L: len(L.pts))
    nx = ny = nz = 0.0
    P = L0.pts
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]
        nx += (a[1] - b[1]) * (a[2] + b[2])
        ny += (a[2] - b[2]) * (a[0] + b[0])
        nz += (a[0] - b[0]) * (a[1] + b[1])
    n = vnorm([nx, ny, nz]) if vlen([nx, ny, nz]) > 1e-12 else [0.0, 0.0, 1.0]
    u = vnorm(vperp(n))
    v = vcross(n, u)
    rings = [L0] + [L for L in loops if L is not L0]
    flat = [[(vdot(p, u), vdot(p, v)) for p in L.pts] for L in rings]
    lookup = {}
    for L, F in zip(rings, flat):
        for p, q in zip(L.pts, F):
            lookup[q] = p
    shape = _shape(flat)
    if shape is None:
        return None
    d = vdot(P[0], n)
    verts, tris = [], []

    def push(uv, tri):
        base = len(verts)
        for a, b in uv:
            p3 = lookup.get((a, b))
            if p3 is None:
                p3 = vadd(vmul(n, d), vadd(vmul(u, a), vmul(v, b)))
            verts.append((p3, n))
        tris.append((base, base + 1, base + 2))

    _triangulate(shape, 1.0, 1.0, False, push)
    return (verts, tris) if tris else None


class Mesh:
    """Triangle mesh of a body: ``positions`` (N,3), ``normals`` (N,3), ``triangles`` (M,3)
    and ``face_ranges[i] = (first, last)`` triangle indices of B-rep face ``i``."""

    def __init__(self, positions, normals, triangles, face_ranges):
        self.positions = positions
        self.normals = normals
        self.triangles = triangles
        self.face_ranges = face_ranges

    def face_triangles(self, i):
        a, b = self.face_ranges[i]
        return self.triangles[a:b + 1]


def tessellate(brep) -> Mesh:
    pos, nor, idx, ranges = [], [], [], []
    for f in brep.faces:
        first = len(idx)
        res = None
        try:
            M = surf_model(f)
            if M is not None:
                res = _face_mesh(f, M)
        except Exception:
            res = None
        if res is None:
            try:
                res = _fallback_face(f)
            except Exception:
                res = None
        if res is not None:
            verts, tris = res
            base = len(pos)
            for p, n in verts:
                pos.append(p)
                nor.append(n)
            for a, b, c in tris:
                A, B, C = verts[a][0], verts[b][0], verts[c][0]
                gn = vcross(vsub(B, A), vsub(C, A))
                avg = vadd(vadd(verts[a][1], verts[b][1]), verts[c][1])
                idx.append((base + a, base + c, base + b) if vdot(gn, avg) < 0 else (base + a, base + b, base + c))
        ranges.append((first, len(idx) - 1))
    P = np.array(pos, dtype=float).reshape(-1, 3)
    Nn = np.array(nor, dtype=float).reshape(-1, 3)
    T = np.array(idx, dtype=np.int64).reshape(-1, 3)
    return Mesh(P, Nn, T, ranges)


def mesh_faces(mesh: Mesh):
    """Per face: ``{'area': ..., 'samples': [{'p': [...], 'n': [...]}]}`` (at most 60 samples),
    the same summary the app passes to the recognition."""
    out = []
    P, Nn, T = mesh.positions, mesh.normals, mesh.triangles
    for first, last in mesh.face_ranges:
        cnt = last - first + 1
        if cnt <= 0:
            out.append(Rec(area=0.0, samples=[]))
            continue
        tri = T[first:last + 1]
        A, B, C = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]
        area = float(np.linalg.norm(np.cross(B - A, C - A), axis=1).sum() / 2)
        step = max(1, cnt // 60)
        samples = []
        for k in range(0, cnt, step):
            if len(samples) >= 60:
                break
            a = tri[k, 0]
            n = Nn[a]
            ln = float(np.linalg.norm(n)) or 1.0
            samples.append(Rec(p=P[a].tolist(), n=(n / ln).tolist()))
        out.append(Rec(area=area, samples=samples))
    return out
