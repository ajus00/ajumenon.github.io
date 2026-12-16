"""STEP (ISO 10303-21) reader.

Parses the DATA section of an AP203, AP214 or AP242 file, resolves the length and
angle units and builds a light boundary representation (B-rep): faces with their
analytic surfaces, loops, oriented edges sampled into polylines, and vertices.
Pure Python, no CAD kernel. Port of ``app/js/step.js``.

>>> from sheetmetal_checker.step import load_step
>>> model, bodies = load_step(open('samples/l-bracket.step').read())  # doctest: +SKIP
"""
from __future__ import annotations

import math
import re

from ._util import Rec, vadd, vdist, vdot, vmul, vnorm, vperp, vsub, vcross


class Ref:
    __slots__ = ("id",)

    def __init__(self, i):
        self.id = i

    def __repr__(self):
        return f"#{self.id}"


class En:
    """Enumeration value such as ``.T.`` or a bare keyword."""

    __slots__ = ("v",)

    def __init__(self, v):
        self.v = v

    def __repr__(self):
        return f".{self.v}."


class Typed:
    """Typed parameter such as ``LENGTH_MEASURE(2.5)``."""

    __slots__ = ("t", "v")

    def __init__(self, t, v):
        self.t = t
        self.v = v


class Entity:
    __slots__ = ("type", "args", "parts")

    def __init__(self, type_, args=None, parts=None):
        self.type = type_
        self.args = args
        self.parts = parts


_NUM_CHARS = set("0123456789.Ee-+")
_KW_CHARS = set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_!")
_COMMENT = re.compile(r"/\*.*?\*/", re.S)
_NL = re.compile(r"[\r\n]+")


def _to_float(s):
    try:
        return float(s)
    except ValueError:
        m = re.match(r"[-+]?\d*\.?\d*(?:[Ee][-+]?\d+)?", s)
        try:
            return float(m.group(0)) if m and m.group(0) else 0.0
        except ValueError:
            return 0.0


def parse_step_text(text: str):
    """Return ``(entities, header)`` where entities maps id -> :class:`Entity`."""
    start = text.find("DATA;")
    end = text.rfind("ENDSEC;")
    if start < 0:
        raise ValueError("Not a STEP file (no DATA section)")
    header = text[:start]
    s = text[start + 5: end if end > start else len(text)]
    s = _COMMENT.sub("", s)
    s = _NL.sub("", s)
    n = len(s)
    ents: dict[int, Entity] = {}
    i = 0

    def ws():
        nonlocal i
        while i < n and s[i] in " \t\n\r":
            i += 1

    def read_keyword():
        nonlocal i
        st = i
        while i < n and s[i] in _KW_CHARS:
            i += 1
        return s[st:i].upper()

    def read_value():
        nonlocal i
        ws()
        if i >= n:
            return None
        c = s[i]
        if c == "#":
            i += 1
            st = i
            while i < n and s[i].isdigit():
                i += 1
            return Ref(int(s[st:i]))
        if c == "'":
            i += 1
            out = []
            while i < n:
                if s[i] == "'":
                    if i + 1 < n and s[i + 1] == "'":
                        out.append("'")
                        i += 2
                        continue
                    i += 1
                    break
                out.append(s[i])
                i += 1
            return "".join(out)
        if c == "(":
            i += 1
            arr = []
            ws()
            if i < n and s[i] == ")":
                i += 1
                return arr
            while True:
                arr.append(read_value())
                ws()
                if i < n and s[i] == ",":
                    i += 1
                    continue
                if i < n and s[i] == ")":
                    i += 1
                    break
                if i >= n:
                    break
                i += 1
            return arr
        if c == ".":
            i += 1
            st = i
            while i < n and s[i] != ".":
                i += 1
            v = s[st:i]
            i += 1
            return En(v.upper())
        if c == "$":
            i += 1
            return None
        if c == "*":
            i += 1
            return "*"
        if c == '"':
            i += 1
            st = i
            while i < n and s[i] != '"':
                i += 1
            i += 1
            return s[st:i - 1]
        if c.isdigit() or c in "-+.":
            st = i
            i += 1
            while i < n and s[i] in _NUM_CHARS:
                i += 1
            return _to_float(s[st:i])
        if c.isalpha() or c == "_":
            kw = read_keyword()
            ws()
            if i < n and s[i] == "(":
                return Typed(kw, read_value())
            return En(kw)
        i += 1
        return None

    while i < n:
        ws()
        if i >= n:
            break
        if s[i] != "#":
            j = s.find(";", i)
            if j < 0:
                break
            i = j + 1
            continue
        i += 1
        st = i
        while i < n and s[i].isdigit():
            i += 1
        eid = int(s[st:i])
        ws()
        if i < n and s[i] == "=":
            i += 1
        ws()
        if i < n and s[i] == "(":  # complex entity
            i += 1
            parts = {}
            ws()
            while i < n and s[i] != ")":
                kw = read_keyword()
                ws()
                args = []
                if i < n and s[i] == "(":
                    args = read_value()
                parts[kw] = args
                ws()
                if not kw and i < n and s[i] != ")":  # skip junk
                    i += 1
            i += 1
            ents[eid] = Entity("COMPLEX", parts=parts)
        else:
            kw = read_keyword()
            ws()
            args = []
            if i < n and s[i] == "(":
                args = read_value()
            ents[eid] = Entity(kw, args=args)
        ws()
        if i < n and s[i] == ";":
            i += 1
    return ents, header


# ---------- B-spline evaluation ----------
def expand_knots(mults, knots):
    U = []
    for i in range(len(knots)):
        U.extend([knots[i]] * int(mults[i]))
    return U


def _find_span(n_ctrl, p, u, U):
    n = n_ctrl - 1
    if u >= U[n + 1]:
        return n
    if u <= U[p]:
        return p
    lo, hi = p, n + 1
    mid = (lo + hi) >> 1
    while u < U[mid] or u >= U[mid + 1]:
        if u < U[mid]:
            hi = mid
        else:
            lo = mid
        mid = (lo + hi) >> 1
    return mid


def _basis_funs(i, u, p, U):
    N = [1.0] + [0.0] * p
    left = [0.0] * (p + 1)
    right = [0.0] * (p + 1)
    for j in range(1, p + 1):
        left[j] = u - U[i + 1 - j]
        right[j] = U[i + j] - u
        saved = 0.0
        for r in range(j):
            den = right[r + 1] + left[j - r]
            tmp = 0.0 if den == 0 else N[r] / den
            N[r] = saved + right[r + 1] * tmp
            saved = left[j - r] * tmp
        N[j] = saved
    return N


class BSplineCurve:
    def __init__(self, p, P, W, U):
        self.p, self.P, self.W, self.U = int(p), P, W, U
        self.t0 = U[self.p]
        self.t1 = U[len(P)]

    def eval(self, u):
        p, P, W, U = self.p, self.P, self.W, self.U
        sp = _find_span(len(P), p, u, U)
        N = _basis_funs(sp, u, p, U)
        x = y = z = w = 0.0
        for j in range(p + 1):
            k = sp - p + j
            wk = W[k] if W else 1.0
            f = N[j] * wk
            x += P[k][0] * f
            y += P[k][1] * f
            z += P[k][2] * f
            w += f
        return [x / w, y / w, z / w]


class BSplineSurface:
    def __init__(self, pu, pv, P, W, Uu, Uv):
        self.pu, self.pv, self.P, self.W, self.Uu, self.Uv = int(pu), int(pv), P, W, Uu, Uv
        self.u0, self.u1 = Uu[self.pu], Uu[len(P)]
        self.v0, self.v1 = Uv[self.pv], Uv[len(P[0])]

    def eval(self, u, v):
        pu, pv, P, W = self.pu, self.pv, self.P, self.W
        su = _find_span(len(P), pu, u, self.Uu)
        sv = _find_span(len(P[0]), pv, v, self.Uv)
        Nu = _basis_funs(su, u, pu, self.Uu)
        Nv = _basis_funs(sv, v, pv, self.Uv)
        x = y = z = w = 0.0
        for a in range(pu + 1):
            i = su - pu + a
            row = P[i]
            for b in range(pv + 1):
                j = sv - pv + b
                wk = W[i][j] if W else 1.0
                f = Nu[a] * Nv[b] * wk
                q = row[j]
                x += q[0] * f
                y += q[1] * f
                z += q[2] * f
                w += f
        return [x / w, y / w, z / w]


def _uniform_knots(p, m):
    return [0.0 if i <= p else 1.0 if i >= m else (i - p) / (m - p) for i in range(m + p + 1)]


def _is_true(x):
    return isinstance(x, En) and x.v == "T"


def _is_false(x):
    return isinstance(x, En) and x.v == "F"


# ---------- model ----------
class StepModel:
    """Parsed STEP file with geometry helpers (lengths in mm, angles in radians)."""

    def __init__(self, text: str):
        self.ents, self.header = parse_step_text(text)
        self.cache = {}
        self.len_scale = 1.0
        self.ang_scale = 1.0
        m = re.search(r"FILE_NAME\s*\(\s*'([^']*)'", self.header)
        self.file_name = m.group(1) if m else ""
        m = re.search(r"FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'", self.header)
        self.schema = m.group(1) if m else ""
        self.originating_system = ""
        fn = re.search(r"FILE_NAME\s*\(([\s\S]*?)\)\s*;", self.header)
        if fn:
            strs = re.findall(r"'([^']*)'", fn.group(1))
            if strs:
                self.originating_system = strs[-2] if len(strs) >= 2 else strs[-1]
        self.unit_name = "mm"
        self._resolve_units()

    # --- entity access ---
    def e(self, r):
        if isinstance(r, Ref):
            return self.ents.get(r.id)
        if isinstance(r, int):
            return self.ents.get(r)
        return None

    def args(self, r, type_=None):
        en = self.e(r)
        if en is None:
            return None
        if en.type == "COMPLEX":
            return en.parts.get(type_) if type_ else None
        return en.args

    def _parts(self, en):
        return en.parts if en.type == "COMPLEX" else {en.type: en.args}

    def _resolve_units(self):
        ctx = None
        for en in self.ents.values():
            if en.type == "COMPLEX" and "GLOBAL_UNIT_ASSIGNED_CONTEXT" in en.parts:
                ctx = en.parts["GLOBAL_UNIT_ASSIGNED_CONTEXT"]
                if "GEOMETRIC_REPRESENTATION_CONTEXT" in en.parts:
                    break
        if not ctx:
            return
        for ur in (ctx[0] if ctx and isinstance(ctx[0], list) else []):
            ue = self.e(ur)
            if ue is None:
                continue
            parts = self._parts(ue)
            if "LENGTH_UNIT" in parts:
                if "SI_UNIT" in parts:
                    a = parts["SI_UNIT"]
                    pre = a[0].v if a and isinstance(a[0], En) else None
                    f = {"MILLI": 1, "CENTI": 10, "DECI": 100, "KILO": 1e6, "MICRO": 1e-3, "NANO": 1e-6}.get(pre)
                    self.len_scale = (f or 1) if pre else 1000.0
                    self.unit_name = "mm" if pre == "MILLI" else (pre.lower() + "metre" if pre else "m")
                elif "CONVERSION_BASED_UNIT" in parts:
                    cb = parts["CONVERSION_BASED_UNIT"]
                    name = str(cb[0] or "").upper()
                    mwu = self.e(cb[1]) if len(cb) > 1 else None
                    factor = None
                    if mwu is not None:
                        a = (mwu.parts.get("LENGTH_MEASURE_WITH_UNIT") or mwu.parts.get("MEASURE_WITH_UNIT")) if mwu.type == "COMPLEX" else mwu.args
                        if a:
                            val = a[0].v[0] if isinstance(a[0], Typed) else a[0]
                            base = self.e(a[1])
                            bs = 1.0
                            if base is not None:
                                bp = self._parts(base)
                                if "SI_UNIT" in bp:
                                    pr = bp["SI_UNIT"][0].v if isinstance(bp["SI_UNIT"][0], En) else None
                                    bs = ({"MILLI": 1, "CENTI": 10, "MICRO": 1e-3}.get(pr) or 1) if pr else 1000.0
                            if isinstance(val, (int, float)):
                                factor = val * bs
                    if "INCH" in name:
                        factor = 25.4
                    elif "FOOT" in name:
                        factor = 304.8
                    if factor:
                        self.len_scale = factor
                    self.unit_name = name.lower()
            if "PLANE_ANGLE_UNIT" in parts and "CONVERSION_BASED_UNIT" in parts:
                name = str(parts["CONVERSION_BASED_UNIT"][0] or "").upper()
                if "DEG" in name:
                    self.ang_scale = math.pi / 180

    # --- geometry primitives ---
    def point(self, r):
        k = ("p", r.id)
        if k in self.cache:
            return self.cache[k]
        c = self.args(r)[1]
        s = self.len_scale
        p = [c[0] * s, (c[1] if len(c) > 1 else 0) * s, (c[2] if len(c) > 2 else 0) * s]
        self.cache[k] = p
        return p

    def dir(self, r):
        c = self.args(r)[1]
        return vnorm([c[0], c[1] if len(c) > 1 else 0, c[2] if len(c) > 2 else 0])

    def axis2(self, r):
        k = ("a", r.id)
        if k in self.cache:
            return self.cache[k]
        a = self.args(r)
        o = self.point(a[1])
        z = self.dir(a[2]) if len(a) > 2 and a[2] is not None else [0.0, 0.0, 1.0]
        x = self.dir(a[3]) if len(a) > 3 and a[3] is not None else vperp(z)
        x = vnorm(vsub(x, vmul(z, vdot(x, z))))
        y = vcross(z, x)
        ax = Rec(o=o, x=x, y=y, z=z)
        self.cache[k] = ax
        return ax

    def vertex(self, r):
        return self.point(self.args(r)[1])

    def curve(self, r):
        k = ("c", r.id)
        if k in self.cache:
            return self.cache[k]
        en = self.e(r)
        t = en.type
        L = self.len_scale
        c = None
        if t == "LINE":
            a = en.args
            p = self.point(a[1])
            va = self.args(a[2])
            c = Rec(type="line", p=p, d=self.dir(va[1]))
        elif t == "CIRCLE":
            a = en.args
            c = Rec(type="circle", ax=self.axis2(a[1]), r=a[2] * L)
        elif t == "ELLIPSE":
            a = en.args
            c = Rec(type="ellipse", ax=self.axis2(a[1]), r1=a[2] * L, r2=a[3] * L)
        elif t in ("SURFACE_CURVE", "SEAM_CURVE", "INTERSECTION_CURVE", "BOUNDED_SURFACE_CURVE", "TRIMMED_CURVE"):
            c = self.curve(en.args[1])
        elif t == "POLYLINE":
            c = Rec(type="polyline", pts=[self.point(q) for q in en.args[1]])
        elif t == "B_SPLINE_CURVE_WITH_KNOTS":
            a = en.args
            P = [self.point(q) for q in a[2]]
            U = expand_knots(a[6], a[7])
            c = Rec(type="bspline", bs=BSplineCurve(a[1], P, None, U), closed=_is_true(a[4]))
        elif t == "COMPLEX" and "B_SPLINE_CURVE" in en.parts:
            b = en.parts["B_SPLINE_CURVE"]
            kn = en.parts.get("B_SPLINE_CURVE_WITH_KNOTS")
            ra = en.parts.get("RATIONAL_B_SPLINE_CURVE")
            P = [self.point(q) for q in b[1]]
            U = expand_knots(kn[0], kn[1]) if kn else _uniform_knots(int(b[0]), len(P))
            c = Rec(type="bspline", bs=BSplineCurve(b[0], P, ra[0] if ra else None, U), closed=_is_true(b[3]))
        else:
            c = Rec(type="unknown")
        self.cache[k] = c
        return c

    def surface(self, r):
        k = ("s", r.id)
        if k in self.cache:
            return self.cache[k]
        en = self.e(r)
        t = en.type
        L = self.len_scale
        sf = Rec(type="other", name=t)
        if t == "PLANE":
            sf = Rec(type="plane", ax=self.axis2(en.args[1]))
        elif t == "CYLINDRICAL_SURFACE":
            sf = Rec(type="cylinder", ax=self.axis2(en.args[1]), r=en.args[2] * L)
        elif t == "CONICAL_SURFACE":
            sf = Rec(type="cone", ax=self.axis2(en.args[1]), r=en.args[2] * L, semi=en.args[3] * self.ang_scale)
        elif t == "SPHERICAL_SURFACE":
            sf = Rec(type="sphere", ax=self.axis2(en.args[1]), r=en.args[2] * L)
        elif t in ("TOROIDAL_SURFACE", "DEGENERATE_TOROIDAL_SURFACE"):
            sf = Rec(type="torus", ax=self.axis2(en.args[1]), R=en.args[2] * L, r=en.args[3] * L)
        elif t == "B_SPLINE_SURFACE_WITH_KNOTS":
            a = en.args
            P = [[self.point(q) for q in row] for row in a[3]]
            sf = Rec(type="bspline", bs=BSplineSurface(a[1], a[2], P, None, expand_knots(a[8], a[10]), expand_knots(a[9], a[11])))
        elif t == "COMPLEX" and "B_SPLINE_SURFACE" in en.parts:
            b = en.parts["B_SPLINE_SURFACE"]
            kn = en.parts.get("B_SPLINE_SURFACE_WITH_KNOTS")
            ra = en.parts.get("RATIONAL_B_SPLINE_SURFACE")
            P = [[self.point(q) for q in row] for row in b[2]]
            Uu = expand_knots(kn[0], kn[2]) if kn else _uniform_knots(int(b[0]), len(P))
            Uv = expand_knots(kn[1], kn[3]) if kn else _uniform_knots(int(b[1]), len(P[0]))
            sf = Rec(type="bspline", bs=BSplineSurface(b[0], b[1], P, ra[0] if ra else None, Uu, Uv))
        elif t == "SURFACE_OF_LINEAR_EXTRUSION":
            sf = Rec(type="extrusion", curve=self.curve(en.args[1]), d=self.dir(self.args(en.args[2])[1]))
        elif t == "SURFACE_OF_REVOLUTION":
            a1 = self.args(en.args[2])
            sf = Rec(type="revolution", curve=self.curve(en.args[1]), o=self.point(a1[1]),
                     d=self.dir(a1[2]) if len(a1) > 2 and a1[2] is not None else [0.0, 0.0, 1.0])
        elif t == "OFFSET_SURFACE":
            sf = Rec(type="offset", base=self.surface(en.args[1]), dist=en.args[2] * L)
        self.cache[k] = sf
        return sf

    def sample_edge(self, curve, p0, p1, same_sense, tol_ang=0.12):
        """Polyline of an edge from vertex ``p0`` to ``p1`` following the curve sense."""
        closed = vdist(p0, p1) < 1e-6
        ct = curve.type
        if ct in ("line", "unknown"):
            return [p0, p1]
        if ct in ("circle", "ellipse"):
            ax = curve.ax
            o, x, y = ax.o, ax.x, ax.y
            r1 = curve.get("r") or curve.get("r1")
            r2 = curve.get("r") or curve.get("r2")

            def ang(p):
                d = vsub(p, o)
                return math.atan2(vdot(d, y) / r2, vdot(d, x) / r1)

            a0, a1 = ang(p0), ang(p1)
            TP = 2 * math.pi
            if same_sense:
                sw = math.fmod(math.fmod(a1 - a0, TP) + TP, TP)
                if sw < 1e-9 and closed:
                    sw = TP
            else:
                sw = -math.fmod(math.fmod(a0 - a1, TP) + TP, TP)
                if sw > -1e-9 and closed:
                    sw = -TP
            segs = max(2, math.ceil(abs(sw) / tol_ang))
            out = []
            for k in range(segs + 1):
                a = a0 + sw * k / segs
                out.append(vadd(o, vadd(vmul(x, r1 * math.cos(a)), vmul(y, r2 * math.sin(a)))))
            out[0] = p0
            out[-1] = p1
            return out
        if ct == "polyline":
            P = curve.pts
            i0, i1, d0, d1 = 0, len(P) - 1, 1e18, 1e18
            for i, q in enumerate(P):
                a, b = vdist(q, p0), vdist(q, p1)
                if a < d0:
                    d0, i0 = a, i
                if b < d1:
                    d1, i1 = b, i
            seg = P[i0:i1 + 1] if i0 <= i1 else list(reversed(P[i1:i0 + 1]))
            return [p0] + seg[1:-1] + [p1]
        if ct == "bspline":
            bs = curve.bs
            N = 160
            pts = [bs.eval(bs.t0 + (bs.t1 - bs.t0) * k / N) for k in range(N + 1)]

            def nearest(p):
                bi, bd = 0, 1e18
                for i, q in enumerate(pts):
                    d = vdist(q, p)
                    if d < bd:
                        bd, bi = d, i
                return bi

            i0, i1 = nearest(p0), nearest(p1)
            if closed or (curve.get("closed") and i0 == i1):
                i0, i1 = 0, N
                if vdist(pts[0], p0) > vdist(pts[N], p0):
                    i0, i1 = N, 0
            if same_sense:
                if i1 >= i0:
                    seg = pts[i0:i1 + 1]
                else:
                    seg = pts[i0:] + pts[1:i1 + 1] if curve.get("closed") else list(reversed(pts[i1:i0 + 1]))
            else:
                if i0 >= i1:
                    seg = list(reversed(pts[i1:i0 + 1]))
                else:
                    seg = (list(reversed(pts[0:i0 + 1])) + list(reversed(pts[i1:N]))) if curve.get("closed") else pts[i0:i1 + 1]
            if len(seg) < 2:
                seg = [p0, p1]
            seg = list(seg)
            seg[0] = p0
            seg[-1] = p1
            return seg
        return [p0, p1]

    # ---- B-rep extraction ----
    def bodies(self):
        out = []
        for eid, en in self.ents.items():
            if en.type == "MANIFOLD_SOLID_BREP":
                out.append(Rec(id=eid, shells=[en.args[1]], kind="solid"))
            elif en.type == "BREP_WITH_VOIDS":
                out.append(Rec(id=eid, shells=[en.args[1]] + list(en.args[2] or []), kind="solid"))
            elif en.type == "FACETED_BREP":
                out.append(Rec(id=eid, shells=[en.args[1]], kind="solid"))
        if not out:
            for eid, en in self.ents.items():
                if en.type == "SHELL_BASED_SURFACE_MODEL":
                    out.append(Rec(id=eid, shells=en.args[1], kind="shell"))
        if not out:
            for eid, en in self.ents.items():
                if en.type in ("CLOSED_SHELL", "OPEN_SHELL"):
                    out.append(Rec(id=eid, shells=[Ref(eid)], kind="shell"))
        return out

    def build_body(self, body):
        """Faces, edges and vertices of one body. Edges are shared between faces."""
        faces, edges, verts = [], {}, {}

        def get_vert(r):
            if r.id not in verts:
                verts[r.id] = Rec(id=r.id, p=self.vertex(r))
            return verts[r.id]

        def get_edge(r):
            if r.id in edges:
                return edges[r.id]
            a = self.args(r)  # EDGE_CURVE(name, v0, v1, curve, same_sense)
            v0, v1 = get_vert(a[1]), get_vert(a[2])
            curve = self.curve(a[3])
            same = not _is_false(a[4])
            pts = self.sample_edge(curve, v0.p, v1.p, same)
            ed = Rec(id=r.id, v0=v0.id, v1=v1.id, curve=curve, pts=pts, faces=[])
            edges[r.id] = ed
            return ed

        for sr in body.shells:
            sh = self.e(sr)
            if sh is None:
                continue
            for fr in sh.args[1] or []:
                fe = self.e(fr)
                flip = False
                fid = fr.id
                if fe is not None and fe.type == "ORIENTED_FACE":
                    flip = _is_false(fe.args[3])
                    fid = fe.args[2].id
                    fe = self.e(fe.args[2])
                if fe is None or fe.type not in ("ADVANCED_FACE", "FACE_SURFACE", "FACE"):
                    continue
                a = fe.args
                sense = not _is_false(a[3]) if len(a) > 3 else True
                surf = self.surface(a[2]) if len(a) > 2 and a[2] is not None else Rec(type="other")
                face = Rec(idx=len(faces), id=fid, surf=surf, sense=(not sense) if flip else sense, loops=[])
                for br in a[1]:
                    be = self.e(br)
                    if be is None:
                        continue
                    outer = be.type == "FACE_OUTER_BOUND"
                    bori = not _is_false(be.args[2])
                    le = self.e(be.args[1])
                    loop = Rec(outer=outer, edges=[], pts=[])
                    if le.type == "EDGE_LOOP":
                        for oer in le.args[1]:
                            oe = self.args(oer)  # ORIENTED_EDGE(name, *, *, edge, orientation)
                            ed = get_edge(oe[3])
                            loop.edges.append(Rec(e=ed, fwd=not _is_false(oe[4])))
                        if not bori:
                            loop.edges.reverse()
                            for x in loop.edges:
                                x.fwd = not x.fwd
                        for oe in loop.edges:
                            p = oe.e.pts if oe.fwd else oe.e.pts[::-1]
                            loop.pts.extend(p[1:] if loop.pts else p)
                        if len(loop.pts) > 2 and vdist(loop.pts[0], loop.pts[-1]) < 1e-7:
                            loop.pts.pop()
                    elif le.type == "VERTEX_LOOP":
                        loop.pts = [self.vertex(le.args[1])]
                        loop.vertexOnly = True
                    elif le.type == "POLY_LOOP":
                        loop.pts = [self.point(q) for q in le.args[1]]
                        if not bori:
                            loop.pts.reverse()
                    face.loops.append(loop)
                for L in face.loops:
                    for oe in L.edges:
                        oe.e.faces.append(Rec(f=face.idx, fwd=oe.fwd))
                faces.append(face)
        return Rec(faces=faces, edges=edges, verts=verts)


def load_step(text: str):
    """Parse STEP text. Returns ``(model, bodies)``; each body has a ``brep``."""
    m = StepModel(text)
    bodies = []
    for b in m.bodies():
        b.brep = m.build_body(b)
        if b.brep.faces:
            bodies.append(b)
    return m, bodies


def read_step(path):
    """Read a STEP file from disk (any text encoding that is ASCII compatible)."""
    with open(path, "rb") as fh:
        raw = fh.read()
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
    return load_step(text)
