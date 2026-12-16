"""2D polygon helpers (points are ``[x, y]``) and a 3x3 symmetric eigen solver.

Port of ``app/js/geom2d.js``.
"""
from __future__ import annotations

import math

INF = float("inf")


def area(P):
    """Signed area (counter-clockwise positive)."""
    a = 0.0
    n = len(P)
    for i in range(n):
        p = P[i]
        q = P[(i + 1) % n]
        a += p[0] * q[1] - q[0] * p[1]
    return a / 2.0


def centroid(P):
    a = cx = cy = 0.0
    n = len(P)
    for i in range(n):
        p = P[i]
        q = P[(i + 1) % n]
        c = p[0] * q[1] - q[0] * p[1]
        a += c
        cx += (p[0] + q[0]) * c
        cy += (p[1] + q[1]) * c
    if abs(a) < 1e-12:
        x = sum(p[0] for p in P)
        y = sum(p[1] for p in P)
        return [x / len(P), y / len(P)]
    return [cx / (3 * a), cy / (3 * a)]


def perimeter(P, closed=True):
    s = 0.0
    n = len(P)
    for i in range(n if closed else n - 1):
        p = P[i]
        q = P[(i + 1) % n]
        s += math.hypot(q[0] - p[0], q[1] - p[1])
    return s


class BBox(dict):
    __slots__ = ()

    def __getattr__(self, k):
        try:
            return self[k]
        except KeyError:
            raise AttributeError(k) from None


def bbox(P):
    x0 = y0 = 1e18
    x1 = y1 = -1e18
    for p in P:
        if p[0] < x0:
            x0 = p[0]
        if p[1] < y0:
            y0 = p[1]
        if p[0] > x1:
            x1 = p[0]
        if p[1] > y1:
            y1 = p[1]
    return BBox(x0=x0, y0=y0, x1=x1, y1=y1, w=x1 - x0, h=y1 - y0)


def inside(pt, P):
    """Even-odd point in polygon test."""
    c = False
    x, y = pt[0], pt[1]
    n = len(P)
    j = n - 1
    for i in range(n):
        a = P[i]
        b = P[j]
        if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]:
            c = not c
        j = i
    return c


def inside_shape(pt, sh):
    """``sh`` = {'outer': [...], 'holes': [[...], ...]}."""
    if not inside(pt, sh["outer"]):
        return False
    for h in sh.get("holes") or []:
        if inside(pt, h):
            return False
    return True


def seg_dist(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    L2 = dx * dx + dy * dy
    t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 if L2 else 0.0
    t = max(0.0, min(1.0, t))
    x, y = a[0] + t * dx, a[1] + t * dy
    return math.hypot(p[0] - x, p[1] - y)


def seg_closest(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    L2 = dx * dx + dy * dy
    t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 if L2 else 0.0
    t = max(0.0, min(1.0, t))
    return [a[0] + t * dx, a[1] + t * dy]


def dist_to_poly(p, P, closed=True):
    d = 1e18
    n = len(P)
    for i in range(n if closed else n - 1):
        v = seg_dist(p, P[i], P[(i + 1) % n])
        if v < d:
            d = v
    return d


def closest_on_poly(p, P, closed=True):
    d = 1e18
    best = None
    n = len(P)
    for i in range(n if closed else n - 1):
        q = seg_closest(p, P[i], P[(i + 1) % n])
        v = math.hypot(p[0] - q[0], p[1] - q[1])
        if v < d:
            d = v
            best = q
    return d, best


def poly_poly_dist(A, B, closed_a=True, closed_b=True):
    """Minimum distance between two polylines/polygons and the two closest points."""
    best_d, best_a, best_b = 1e18, None, None
    for p in A:
        d, q = closest_on_poly(p, B, closed_b)
        if d < best_d:
            best_d, best_a, best_b = d, p, q
    for p in B:
        d, q = closest_on_poly(p, A, closed_a)
        if d < best_d:
            best_d, best_a, best_b = d, q, p
    return {"d": best_d, "a": best_a, "b": best_b}


def ray_hit(p, d, P, closed=True, eps=1e-7):
    """Distance along the unit ray ``p + s d`` to the first polygon edge (INF if none)."""
    best = INF
    n = len(P)
    for i in range(n if closed else n - 1):
        a = P[i]
        b = P[(i + 1) % n]
        ex, ey = b[0] - a[0], b[1] - a[1]
        den = d[0] * ey - d[1] * ex
        if abs(den) < 1e-14:
            continue
        wx, wy = a[0] - p[0], a[1] - p[1]
        t = (wx * ey - wy * ex) / den
        u = (wx * d[1] - wy * d[0]) / den
        if t > eps and -1e-9 <= u <= 1 + 1e-9 and t < best:
            best = t
    return best


def fit_circle(P):
    """Kasa algebraic circle fit. Returns {'c', 'r', 'err'} or None."""
    n = len(P)
    if n == 0:
        return None
    mx = sum(p[0] for p in P) / n
    my = sum(p[1] for p in P) / n
    suu = svv = suv = suuu = svvv = suvv = svuu = 0.0
    for p in P:
        u, v = p[0] - mx, p[1] - my
        suu += u * u
        svv += v * v
        suv += u * v
        suuu += u * u * u
        svvv += v * v * v
        suvv += u * v * v
        svuu += v * u * u
    det = suu * svv - suv * suv
    if abs(det) < 1e-18:
        return None
    b1 = 0.5 * (suuu + suvv)
    b2 = 0.5 * (svvv + svuu)
    uc = (b1 * svv - b2 * suv) / det
    vc = (suu * b2 - suv * b1) / det
    r = math.sqrt(uc * uc + vc * vc + (suu + svv) / n)
    c = [uc + mx, vc + my]
    err = 0.0
    for p in P:
        err = max(err, abs(math.hypot(p[0] - c[0], p[1] - c[1]) - r))
    return {"c": c, "r": r, "err": err}


def hull(P):
    pts = sorted(P, key=lambda p: (p[0], p[1]))
    if len(pts) < 3:
        return pts

    def cr(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cr(up[-2], up[-1], p) <= 0:
            up.pop()
        up.append(p)
    up.pop()
    lo.pop()
    return lo + up


def min_rect(P):
    """Minimum-area bounding rectangle from the convex hull edges."""
    H = hull(P)
    best = None
    for i in range(len(H)):
        a = H[i]
        b = H[(i + 1) % len(H)]
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        if L < 1e-9:
            continue
        ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        u0 = v0 = 1e18
        u1 = v1 = -1e18
        for p in H:
            u = p[0] * ux + p[1] * uy
            v = -p[0] * uy + p[1] * ux
            u0, u1 = min(u0, u), max(u1, u)
            v0, v1 = min(v0, v), max(v1, v)
        A = (u1 - u0) * (v1 - v0)
        if best is None or A < best["A"]:
            best = {"A": A, "ang": math.atan2(uy, ux), "w": u1 - u0, "h": v1 - v0}
    return best or {"A": 0.0, "ang": 0.0, "w": 0.0, "h": 0.0}


def rotate(P, ang, c=(0.0, 0.0)):
    co, si = math.cos(ang), math.sin(ang)
    out = []
    for p in P:
        x, y = p[0] - c[0], p[1] - c[1]
        out.append([c[0] + x * co - y * si, c[1] + x * si + y * co])
    return out


def translate(P, dx, dy):
    return [[p[0] + dx, p[1] + dy] for p in P]


def resample(P, step):
    """Points at about ``step`` spacing along a closed polygon: {'p', 't' (unit tangent), 'seg'}."""
    out = []
    n = len(P)
    for i in range(n):
        a = P[i]
        b = P[(i + 1) % n]
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        if L < 1e-9:
            continue
        k = max(1, math.ceil(L / step))
        tx, ty = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        for j in range(k):
            t = (j + 0.5) / k
            out.append({"p": [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], "t": [tx, ty], "seg": i})
    return out


def eig_sym3(A):
    """Jacobi eigen decomposition of a symmetric 3x3 matrix.

    Returns ``(values, vectors)`` with values ascending and ``vectors[i]`` the unit
    eigenvector of ``values[i]`` (same algorithm and sign convention as the app).
    """
    a = [list(A[0]), list(A[1]), list(A[2])]
    v = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]
    for _sweep in range(50):
        off = abs(a[0][1]) + abs(a[0][2]) + abs(a[1][2])
        if off < 1e-15:
            break
        for p, q in ((0, 1), (0, 2), (1, 2)):
            if abs(a[p][q]) < 1e-18:
                continue
            th = (a[q][q] - a[p][p]) / (2 * a[p][q])
            sg = math.copysign(1.0, th) if th != 0 else 1.0
            t = sg / (abs(th) + math.sqrt(th * th + 1))
            c = 1 / math.sqrt(t * t + 1)
            s = t * c
            for k in range(3):
                akp, akq = a[k][p], a[k][q]
                a[k][p] = c * akp - s * akq
                a[k][q] = s * akp + c * akq
            for k in range(3):
                apk, aqk = a[p][k], a[q][k]
                a[p][k] = c * apk - s * aqk
                a[q][k] = s * apk + c * aqk
            for k in range(3):
                vkp, vkq = v[k][p], v[k][q]
                v[k][p] = c * vkp - s * vkq
                v[k][q] = s * vkp + c * vkq
    idx = sorted(range(3), key=lambda i: a[i][i])
    values = [a[i][i] for i in idx]
    vectors = [[v[0][i], v[1][i], v[2][i]] for i in idx]
    return values, vectors
