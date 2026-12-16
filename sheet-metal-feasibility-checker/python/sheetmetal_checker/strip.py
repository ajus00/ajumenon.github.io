"""Strip layout optimiser for blanking and progressive dies.

For every blank rotation (0 to 178 degrees in 2 degree steps) the blank is cut into thin
horizontal bands; in each band the material occupies a set of x-intervals. The smallest
pitch ``p`` at which a copy shifted by ``p`` keeps at least the bridge width ``b`` to
the original (in every band, including the neighbouring bands within ``b``) is the
no-fit pitch. Strip width = blank height + 2 x edge allowance (+ carrier for a
progressive die). Material utilisation = blank area / (pitch x strip width).
A two-row layout places a second row rotated by 180 degrees at the best phase and
offset. Port of ``app/js/strip.js``, vectorised with numpy.
"""
from __future__ import annotations

import math

import numpy as np

from . import geom2d as G
from ._util import Rec

EPS = 1e-9


def _x_intervals_many(P, ys):
    """x-intervals of polygon ``P`` (k, 2) on each horizontal line y in ``ys``."""
    ys = np.asarray(ys, dtype=float)
    if ys.size == 0:
        return []
    a = P
    b = np.roll(P, 1, axis=0)  # P[j] with j = i - 1
    ay, by_ = a[:, 1][None, :], b[:, 1][None, :]
    Y = ys[:, None]
    mask = (ay > Y) != (by_ > Y)
    with np.errstate(divide="ignore", invalid="ignore"):
        x = a[:, 0][None, :] + (Y - ay) * (b[:, 0] - a[:, 0])[None, :] / (by_ - ay)
    x = np.where(mask, x, np.inf)
    x.sort(axis=1)
    cnt = mask.sum(axis=1)
    out = []
    for r in range(len(ys)):
        c = int(cnt[r])
        row = x[r]
        out.append([(float(row[k]), float(row[k + 1])) for k in range(0, c - 1, 2)])
    return out


def union_iv(lst):
    if not lst:
        return []
    s = sorted(lst, key=lambda iv: iv[0])
    out = [[s[0][0], s[0][1]]]
    for a, b in s[1:]:
        last = out[-1]
        if a <= last[1]:
            if b > last[1]:
                last[1] = b
        else:
            out.append([a, b])
    return out


def _row_bins(P, y0, y1, step):
    nb = max(1, math.ceil((y1 - y0) / step))
    ys = []
    for k in range(nb):
        ya = y0 + k * step
        ys += [ya + 0.02 * step, ya + 0.5 * step, ya + 0.98 * step]
    ivs = _x_intervals_many(P, ys)
    bins = []
    for k in range(nb):
        ya = y0 + k * step
        iv = ivs[3 * k] + ivs[3 * k + 1] + ivs[3 * k + 2]
        sel = (P[:, 1] >= ya) & (P[:, 1] < ya + step)
        for x in P[sel, 0]:
            iv.append((float(x), float(x)))
        bins.append(union_iv(iv))
    return bins


def _dilate(bins, m, b):
    n = len(bins)
    out = []
    for k in range(n):
        acc = []
        for j in range(max(0, k - m), min(n - 1, k + m) + 1):
            for iv in bins[j]:
                acc.append((iv[0] - b, iv[1] + b))
        out.append(union_iv(acc))
    return out


def _smallest_allowed(forb, start=0.0):
    """Smallest p >= start that no forbidden open interval strictly contains."""
    if forb.size == 0:
        return start
    f = forb[forb[:, 1] > start]
    f = f[np.argsort(f[:, 0], kind="stable")]
    p = start
    for a, b in f.tolist():
        if a >= p - EPS:
            break
        if b > p + EPS:
            p = b
    return p


def _contains(forb, x):
    return bool(np.any((forb[:, 0] < x - EPS) & (forb[:, 1] > x + EPS))) if forb.size else False


def min_pitch(P, b, step):
    """No-fit pitch of polygon ``P`` with bridge ``b`` (band height ``step``)."""
    P = np.asarray(P, dtype=float)
    y0, y1 = P[:, 1].min() - 1e-6, P[:, 1].max() + 1e-6
    bins = _row_bins(P, y0, y1, step)
    m = math.ceil(b / step - 1e-9)
    D = _dilate(bins, m, b)
    forb = []
    for k in range(len(bins)):
        for a0, a1 in D[k]:
            for c0, c1 in bins[k]:
                forb.append((a0 - c1, a1 - c0))
    forb = np.array(forb, dtype=float).reshape(-1, 2)
    p = _smallest_allowed(forb, 1e-6)
    for _ in range(50):  # copies at 2p and 3p must also be clear (interlocking combs)
        if not (_contains(forb, 2 * p) or _contains(forb, 3 * p)):
            break
        p = _smallest_allowed(forb, p + step * 0.5)
    return p


def _col_intervals_periodic(P, bb, p, phase, x_bins, step):
    """y-intervals of a periodic row (period p, shifted by phase) for each x-bin of [0, p)."""
    Q = P[:, ::-1].copy()  # swap x and y to reuse the horizontal scan
    xs, owner = [], []
    for j in range(x_bins):
        xa = j * step
        k0 = math.floor((bb.x0 + phase - xa - step) / p) - 1
        k1 = math.ceil((bb.x1 + phase - xa) / p) + 1
        for k in range(k0, k1 + 1):
            for f in (0.02, 0.5, 0.98):
                x = xa + f * step + k * p - phase
                if x < bb.x0 or x > bb.x1:
                    continue
                xs.append(x)
                owner.append(j)
    ivs = _x_intervals_many(Q, xs)
    acc = [[] for _ in range(x_bins)]
    for j, iv in zip(owner, ivs):
        acc[j].extend(iv)
    return [union_iv(a) for a in acc]


def optimise_strip(P, bridge, edge, angles=None, rd_penalty=None, two_row=True, carrier=0.0):
    """Best single-row (and two-row) strip layout of the flat blank outline ``P``.

    Returns ``Rec(single, double, best, all, area, c0)``; each layout has the rotation
    ``deg``, pitch ``p``, strip width ``W``, utilisation ``util`` and the rotated outline.
    ``rd_penalty(deg)`` lowers the score of rotations that put tight bends along the
    rolling direction.
    """
    b, e = bridge, edge
    pen = rd_penalty or (lambda deg: 0.0)
    A = abs(G.area(P))
    bb0 = G.bbox(P)
    span = max(bb0.w, bb0.h)
    step = max(0.05, span / 260)
    angs = angles if angles is not None else [i * 2 for i in range(90)]
    cands = []
    c0 = G.centroid(P)
    for deg in angs:
        R = G.rotate(P, deg * math.pi / 180, c0)
        bb = G.bbox(R)
        p = min_pitch(R, b, step)
        H = bb.h
        W = H + 2 * e + carrier
        util = A / (p * W)
        cands.append(Rec(kind="single", deg=deg, p=p, W=W, H=H, util=util, score=util - pen(deg),
                         rows=[Rec(rot=0, dx=0, dy=0)], poly=R, bb=bb))
    cands.sort(key=lambda c: -c.score)
    out = Rec(single=cands[0], all=cands, double=None)
    if two_row and not carrier:
        best2 = None
        for c in cands[:12]:
            R = np.asarray(c.poly, dtype=float)
            bb = c.bb
            Q = [[2 * c0[0] - q[0], 2 * c0[1] - q[1]] for q in c.poly]
            Qa = np.asarray(Q, dtype=float)
            qb = G.bbox(Q)
            p = c.p
            x_bins = max(8, math.ceil(p / step))
            st = p / x_bins
            m = math.ceil(b / st - 1e-9)
            colP = _col_intervals_periodic(R, bb, p, 0.0, x_bins, st)
            dil = []
            for k in range(x_bins):
                acc = []
                for j in range(k - m, k + m + 1):
                    jj = ((j % x_bins) + x_bins) % x_bins
                    for iv in colP[jj]:
                        acc.append((iv[0] - b, iv[1] + b))
                dil.append(union_iv(acc))
            for ph in range(24):
                phase = p * ph / 24
                colQ = _col_intervals_periodic(Qa, qb, p, phase, x_bins, st)
                forb = []
                for k in range(x_bins):
                    for a0, a1 in dil[k]:
                        for q0, q1 in colQ[k]:
                            forb.append((a0 - q1, a1 - q0))
                fs = union_iv(forb)
                cand = [bb.y1 - qb.y0 + b, bb.y0 - qb.y1 - b]
                for iv in fs:
                    cand += [iv[0], iv[1]]
                best_h, best_dy = math.inf, None
                for dy in cand:
                    if any(iv[0] < dy - EPS and iv[1] > dy + EPS for iv in fs):
                        continue
                    H = max(bb.y1, qb.y1 + dy) - min(bb.y0, qb.y0 + dy)
                    if H < best_h:
                        best_h, best_dy = H, dy
                if best_dy is None:
                    continue
                W = best_h + 2 * e
                util = 2 * A / (p * W)
                if best2 is None or util - pen(c.deg) > best2.score:
                    best2 = Rec(kind="double", deg=c.deg, p=p, W=W, H=best_h, util=util, score=util - pen(c.deg),
                                rows=[Rec(rot=0, dx=0, dy=0), Rec(rot=180, dx=phase, dy=best_dy)], poly=c.poly, polyQ=Q, bb=bb)
        out.double = best2
    out.best = out.double if out.double is not None and out.double.score > out.single.score * 1.02 else out.single
    out.area = A
    out.c0 = c0
    return out
