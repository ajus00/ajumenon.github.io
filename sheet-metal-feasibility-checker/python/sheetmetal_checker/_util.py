"""Small helpers shared by the modules.

The engine is a line-by-line port of the web app's JavaScript, so a few JavaScript
behaviours are reproduced here on purpose: ``Math.round`` (round half up),
``toFixed`` style formatting and number-to-text conversion.
"""
from __future__ import annotations

import math
from decimal import ROUND_HALF_UP, Decimal

TAU = 2.0 * math.pi
D2R = math.pi / 180.0
INF = float("inf")


class Rec(dict):
    """A dict whose keys can also be read and written as attributes (``r.x``)."""

    __slots__ = ()

    def __getattr__(self, k):
        try:
            return self[k]
        except KeyError:
            raise AttributeError(k) from None

    def __setattr__(self, k, v):
        self[k] = v

    def __delattr__(self, k):
        try:
            del self[k]
        except KeyError:
            raise AttributeError(k) from None


def jround(x: float) -> float:
    """JavaScript ``Math.round``: halves round up (towards +infinity)."""
    return math.floor(x + 0.5)


def to_fixed(x: float, d: int = 0) -> str:
    """JavaScript ``Number.prototype.toFixed``: exact binary value, ties away from zero."""
    x = float(x)
    if math.isnan(x):
        return "NaN"
    if math.isinf(x):
        return "Infinity" if x > 0 else "-Infinity"
    q = Decimal(abs(x)).quantize(Decimal(1).scaleb(-d), rounding=ROUND_HALF_UP)
    return ("-" if x < 0 else "") + f"{q:f}"


def fmt(x: float, d: int = 1) -> str:
    """The app's ``fmt``: ``(Math.round(x * 10^d) / 10^d).toFixed(d)``."""
    k = 10 ** d
    return to_fixed(jround(x * k) / k, d)


def jnum(x) -> str:
    """Number to text the way JavaScript prints it (2 -> '2', 1.5 -> '1.5')."""
    if isinstance(x, bool):
        return "true" if x else "false"
    if isinstance(x, int):
        return str(x)
    x = float(x)
    if math.isinf(x):
        return "Infinity" if x > 0 else "-Infinity"
    if x.is_integer() and abs(x) < 1e21:
        return str(int(x))
    return repr(x)


def clamp(x, a, b):
    return max(a, min(b, x))


# ---------- 3D vectors as plain lists (fast for the small sizes used here) ----------
def vadd(a, b):
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]


def vsub(a, b):
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]


def vmul(a, k):
    return [a[0] * k, a[1] * k, a[2] * k]


def vdot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def vcross(a, b):
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def vlen(a):
    return math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])


def vnorm(a):
    l = math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) or 1.0
    return [a[0] / l, a[1] / l, a[2] / l]


def vdist(a, b):
    return math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)


def vlerp(a, b, t):
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]


def vperp(a):
    ax, ay, az = abs(a[0]), abs(a[1]), abs(a[2])
    if ax <= ay and ax <= az:
        o = [1.0, 0.0, 0.0]
    elif ay <= az:
        o = [0.0, 1.0, 0.0]
    else:
        o = [0.0, 0.0, 1.0]
    return vnorm(vcross(a, o))
