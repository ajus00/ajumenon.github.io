"""Matplotlib figures: the part, its flat pattern, forming limit diagram, flow curves, yield
locus and springback from the plain Python modules; price against volume, forces of the
stations and the draw plan from a :class:`~sheetmetal_checker.engine.Check`.

Colours follow a colour-blind-checked categorical order (blue, orange, aqua, yellow,
magenta, green, violet, red). The strip and the flat pattern with every formed shape are
drawn by the engine: ``Check.file("strip.svg")`` and ``Check.file("flat.svg")``.
"""
from __future__ import annotations

import math

import numpy as np

from . import materials as Mt
from ._util import fmt

SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
STATUS = {"good": "#0aac23", "warning": "#fbb315", "serious": "#f18a59", "critical": "#dc3c3d"}
INK, INK2, GRID, AXIS, STEEL = "#191919", "#666666", "#e7e7e7", "#c2c2c2", "#9aa3ad"


def _plt():
    import matplotlib.pyplot as plt
    return plt


def _ax(ax, size=(7, 4.2), projection=None):
    if ax is not None:
        return ax
    plt = _plt()
    fig = plt.figure(figsize=size, dpi=110)
    return fig.add_subplot(111, projection=projection) if projection else fig.add_subplot(111)


def style(ax, grid=True):
    """Quiet axes: hairline grid, grey axis lines and ticks, no top and right spines."""
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    for s in ("left", "bottom"):
        ax.spines[s].set_color(AXIS)
    ax.tick_params(colors=INK2, labelsize=9)
    ax.xaxis.label.set_color(INK2)
    ax.yaxis.label.set_color(INK2)
    ax.title.set_color(INK)
    if grid:
        ax.grid(True, color=GRID, linewidth=0.6)
        ax.set_axisbelow(True)
    return ax


def _poly(ax, P, closed=True, **kw):
    P = np.asarray(P, dtype=float)
    if closed:
        P = np.vstack([P, P[:1]])
    return ax.plot(P[:, 0], P[:, 1], **kw)


# ---------------------------------------------------------------- the part in 3D
def plot_part(part, ax=None, bend_color=SERIES[0], elev=28, azim=-58):
    """Shaded 3D view of the meshed body; bend faces in blue."""
    from mpl_toolkits.mplot3d.art3d import Poly3DCollection
    ax = _ax(ax, (6, 5), projection="3d")
    mesh = part.mesh
    if mesh is None:
        raise ValueError("This part has no mesh")
    pos = np.asarray(mesh.positions, dtype=float).reshape(-1, 3)
    tri = np.asarray(mesh.triangles, dtype=int).reshape(-1, 3)
    bend_faces = set()
    for b in part.analysis.get("bends") or []:
        bend_faces.update(b.get("faces") or [])
    face_of = np.empty(len(tri), dtype=int)
    for i, (a, b) in enumerate(mesh.face_ranges):
        face_of[a:b + 1] = i
    v = pos[tri]
    n = np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    if mesh.normals is not None and len(mesh.normals):
        vn = np.asarray(mesh.normals, dtype=float).reshape(-1, 3)[tri].mean(axis=1)
        el, az = math.radians(elev), math.radians(azim)
        eye = np.array([math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)])
        keep = vn @ eye > -0.02  # drop faces turned away from the viewer
        v, n, tri, face_of = v[keep], n[keep], tri[keep], face_of[keep]
    light = np.array([-0.4, -0.5, 0.77])
    shade = 0.55 + 0.45 * np.abs(n @ light)
    base = np.array([[int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)] for c in (STEEL, bend_color)])
    cols = np.where(np.isin(face_of, list(bend_faces))[:, None], base[1], base[0]) * shade[:, None]
    cols = np.clip(cols, 0, 1)
    # edges in the face colour close the hairline seams between neighbouring triangles
    ax.add_collection3d(Poly3DCollection(v, facecolors=cols, edgecolors=cols, linewidths=0.4))
    lo, hi = pos.min(0), pos.max(0)
    c, r = (lo + hi) / 2, (hi - lo).max() / 2
    ax.set_xlim(c[0] - r, c[0] + r)
    ax.set_ylim(c[1] - r, c[1] + r)
    ax.set_zlim(c[2] - r, c[2] + r)
    ax.set_box_aspect((1, 1, 1))
    ax.view_init(elev=elev, azim=azim)
    ax.set_axis_off()
    ax.set_title(f"{part.name}: t = {fmt(part.thickness, 2)} mm", color=INK, fontsize=11)
    return ax


# ---------------------------------------------------------------- flat pattern
def plot_flat_pattern(part, ax=None, annotate_bends=True):
    """Flat blank of a :class:`~sheetmetal_checker.part.Part` with holes and bend zones (blue up, orange down)."""
    from matplotlib.lines import Line2D
    ax = _ax(ax, (7.5, 5.2))
    fl = part.flat
    if not fl or not fl.outer:
        raise ValueError("This part has no flat pattern")
    for k, loop in enumerate([*fl.outer, *fl.inner]):
        P = np.asarray(loop.pts)
        ax.fill(P[:, 0], P[:, 1], color="#eef1f5" if k < len(fl.outer) else "white", zorder=0 if k < len(fl.outer) else 1)
        _poly(ax, loop.pts, color=INK, linewidth=1.4 if k < len(fl.outer) else 1.1)
    for b in part.bends:
        if not b.get("flat"):
            continue
        col = SERIES[0] if b.direction == "up" else SERIES[1]
        e0, e1 = b.flat.entry, b.flat.exit
        zone = np.array([e0[0], e0[1], e1[1], e1[0]])
        ax.fill(zone[:, 0], zone[:, 1], color=col, alpha=0.16, linewidth=0)
        m0, m1 = b.flat.center
        ax.plot([m0[0], m1[0]], [m0[1], m1[1]], color=col, linewidth=1.6, dashes=(6, 3))
        if annotate_bends:
            mid = [m0[0] + 0.3 * (m1[0] - m0[0]), m0[1] + 0.3 * (m1[1] - m0[1])]
            ax.annotate(f"B{b.id + 1} {b.direction} {fmt(b.angle, 0)}° R{fmt(b.Ri, 1)}", xy=mid, ha="center",
                        va="center", fontsize=7.5, color=INK2, zorder=4,
                        bbox=dict(boxstyle="round,pad=0.2", fc="white", ec="none", alpha=0.85))
    ax.set_aspect("equal")
    style(ax, grid=False)
    ax.set_xlabel("mm")
    ax.set_title(f"Flat pattern, {fmt(fl.area / 100, 1)} cm² net, cut length {fmt(fl.cutLength, 0)} mm",
                 fontsize=11, loc="left")
    if part.bends:
        ax.legend(handles=[Line2D([], [], color=SERIES[0], dashes=(6, 3), label="Bend up"),
                           Line2D([], [], color=SERIES[1], dashes=(6, 3), label="Bend down")],
                  loc="upper left", bbox_to_anchor=(1.0, 1.0), fontsize=8, frameon=False)
    return ax


# ---------------------------------------------------------------- forming limit diagram
def plot_flc(material, t, points=None, ax=None):
    """Forming limit curve (Keeler-Brazier for steels) with the 10 % safety margin.
    ``points`` is a list of ``(label, e1, e2)`` true strains."""
    ax = _ax(ax, (6.4, 4.6))
    m = Mt.by_id(material) if isinstance(material, str) else material
    c = Mt.flc_curve(m, t)
    xmin = min([-0.4] + [p[2] - 0.08 for p in (points or [])])
    xs = np.linspace(xmin, 0.4, 161)
    pts = np.array([[x, c.at(x)] for x in xs])
    marg = np.array([[e2, math.log(max(1e-3, math.exp(e1) - 1 - 0.10) + 1)] for e2, e1 in pts])
    ytop = max(0.7, c.at(0.3) + 0.1, *(p[1] + 0.12 for p in (points or [])))
    ytop = min(ytop, max(1.6, *(p[1] + 0.15 for p in (points or [(0, 0, 0)]))))
    ax.fill_between(pts[:, 0], pts[:, 1], ytop, color=STATUS["critical"], alpha=0.10, linewidth=0)
    ax.fill_between(pts[:, 0], marg[:, 1], pts[:, 1], color=STATUS["warning"], alpha=0.22, linewidth=0)
    ax.plot(pts[:, 0], pts[:, 1], color=INK, linewidth=2, label="Forming limit curve")
    ax.plot(marg[:, 0], marg[:, 1], color=INK2, linewidth=1.5, dashes=(5, 4), label="10 % safety margin")
    ax.text(0.05, 0.92 * ytop, "Fail: necking and splits", fontsize=8.5, color=INK, va="top")
    ax.text(xmin + 0.02, 0.04, "Safe", fontsize=8.5, color=INK)
    for k, (lab, e1, e2) in enumerate(points or []):
        z = Mt.flc_zone(m, t, e1, e2)
        ax.plot(e2, e1, "o", ms=8, color=SERIES[(k + 1) % len(SERIES)], mec="white", mew=1.2, zorder=5)
        ax.annotate(f"{lab} ({z.zone})", (e2, e1), xytext=(8, -4), textcoords="offset points", va="top", fontsize=8.5,
                    color=INK, bbox=dict(boxstyle="round,pad=0.2", fc="white", ec="none", alpha=0.85))
    ax.set_xlim(xmin, 0.4)
    ax.set_ylim(0, ytop)
    ax.set_xlabel("Minor true strain ε2")
    ax.set_ylabel("Major true strain ε1")
    ax.set_title(f"FLD, {m['short']} {fmt(t, 2)} mm: FLC0 = {fmt(c.F0 * 100, 0)} %", fontsize=11, loc="left")
    ax.legend(loc="upper left", bbox_to_anchor=(1.0, 1.0), fontsize=8, frameon=False)
    return style(ax)


# ---------------------------------------------------------------- flow curves
def plot_flow_curves(materials=("dc04", "dp600", "ss304", "al5754", "al6061t6"), ax=None, emax=0.5, rate=0.001):
    """Swift true stress-strain curves calibrated to Rp, Rm and n."""
    ax = _ax(ax, (6.4, 4.4))
    e = np.linspace(0, emax, 200)
    for k, mid in enumerate(materials):
        m = Mt.by_id(mid)
        f = Mt.flow_model(m)
        ax.plot(e, [f.sigma(x, rate) for x in e], color=SERIES[k % len(SERIES)], linewidth=2,
                label=f"{m['short']} (n = {m['n']})")
        ax.plot([m["n"]], [f.sigma(m["n"], rate)], "o", color=SERIES[k % len(SERIES)], ms=5)
    ax.set_xlabel("True plastic strain")
    ax.set_ylabel("True stress, MPa")
    ax.set_title("Flow curves σ = K (ε0 + ε)^n; dots mark uniform strain ε = n", fontsize=11, loc="left")
    ax.legend(fontsize=8, frameon=False, loc="lower right")
    ax.set_xlim(0, emax)
    ax.set_ylim(0, None)
    return style(ax)


# ---------------------------------------------------------------- yield locus
def hill48_locus(r, n=361):
    """Plane-stress Hill 1948 locus with normal anisotropy r, normalised by the uniaxial yield stress."""
    k = 2 * r / (1 + r)
    a = np.linspace(0, 2 * math.pi, n)
    c, s = np.cos(a), np.sin(a)
    sc = 1 / np.sqrt(c * c - k * c * s + s * s)
    return c * sc, s * sc


def plot_yield_locus(material, ax=None):
    """Hill 1948 yield locus of the material next to the isotropic von Mises ellipse."""
    ax = _ax(ax, (5, 5))
    m = Mt.by_id(material) if isinstance(material, str) else material
    rbar = Mt.anisotropy(m).rbar
    x, y = hill48_locus(rbar)
    ax.plot(x, y, color=SERIES[0], linewidth=2, label=f"{m['short']}, r̄ = {fmt(rbar, 2)} (Hill 1948)")
    x, y = hill48_locus(1.0)
    ax.plot(x, y, color=INK2, linewidth=1.5, dashes=(5, 4), label="Isotropic, r = 1 (von Mises)")
    eb = math.sqrt((1 + rbar) / 2)
    ax.plot([eb], [eb], "o", color=SERIES[0], ms=6)
    ax.annotate(f"Equibiaxial {fmt(eb, 2)}", (eb, eb), xytext=(-10, -4), textcoords="offset points", ha="right",
                va="top", fontsize=8.5, color=INK)
    lim = max(1.3, eb * 1.15)
    ax.set_xlim(-lim, lim)
    ax.set_ylim(-lim, lim)
    ax.set_aspect("equal")
    ax.axhline(0, color=AXIS, linewidth=0.8)
    ax.axvline(0, color=AXIS, linewidth=0.8)
    ax.set_xlabel("σ1 / σ0")
    ax.set_ylabel("σ2 / σ0")
    ax.legend(fontsize=8, frameon=False, loc="upper left")
    ax.set_title("Plane-stress yield locus", fontsize=11, loc="left")
    return style(ax)


# ---------------------------------------------------------------- springback
def plot_springback(materials=("dc01", "dp600", "ss304"), t=1.5, angle=90, ax=None, free_bend=True):
    """Springback against R/t: the band a press shop measures and, dashed, the formula for a free bend that stays round.

    Where the two are far apart, the bend does not stay round: the punch presses a sharper corner than the formula sees.
    """
    ax = _ax(ax, (6.8, 4.2))
    rt = np.linspace(0.5, 6, 80)
    for k, mid in enumerate(materials):
        m = Mt.by_id(mid)
        band = [Mt.spring_band(m, t, x * t, angle) for x in rt]
        ax.fill_between(rt, [b.lo for b in band], [b.hi for b in band], color=SERIES[k % len(SERIES)], alpha=0.22,
                        linewidth=0, label=f"{m['short']}, measured in practice")
        if free_bend:
            ax.plot(rt, [Mt.springback(m, t, x * t, angle).dAng for x in rt], color=SERIES[k % len(SERIES)], linewidth=2,
                    dashes=(4, 2), label=f"{m['short']}, free bend")
    ax.set_xlabel("Inside radius / thickness, R/t")
    ax.set_ylabel(f"Springback of a {angle}° bend, degrees")
    ax.set_title(f"Springback, t = {fmt(t, 1)} mm", fontsize=11, loc="left")
    ax.legend(fontsize=8, frameon=False, loc="upper left", bbox_to_anchor=(1.0, 1.0))
    ax.set_xlim(rt[0], rt[-1])
    ax.set_ylim(0, None)
    return style(ax)


# ---------------------------------------------------------------- results of a check
def plot_cost(res, ax=None, most=6):
    """Price of a part against the yearly volume for every way of making it that works (log-log)."""
    ax = _ax(ax, (7.2, 4.6))
    ways = [q for q in res.processes if q["possible"]][:most]
    if not ways:
        raise ValueError("No way of making this part works")
    order = sorted(q["id"] for q in ways)
    for q in ways:
        P = np.asarray(q["price_by_volume"], dtype=float)
        ax.plot(P[:, 0], P[:, 1], color=SERIES[order.index(q["id"]) % len(SERIES)], linewidth=2, label=q["name"])
    ax.set_xscale("log")
    ax.set_yscale("log")
    vol = res.data["parts_a_year"]
    ax.axvline(vol, color=INK2, linewidth=1, dashes=(3, 3))
    ax.text(vol, ax.get_ylim()[1], f" {int(vol):,} a year", va="top", fontsize=8.5, color=INK2)
    ax.set_xlabel("Parts a year")
    ax.set_ylabel(f"Price of a part, {res.data['currency']}")
    ax.set_title(f"Price of a part, {res.name}", fontsize=11, loc="left")
    ax.legend(fontsize=8, frameon=False, loc="upper left", bbox_to_anchor=(1.0, 1.0))
    return style(ax)


def _bars(ax, names, values, notes, title, label, color, room=1.35):
    y = np.arange(len(names))[::-1]
    ax.barh(y, values, color=color, height=0.62)
    for yy, v, txt in zip(y, values, notes):
        ax.text(v, yy, "  " + txt, va="center", fontsize=8.5, color=INK)
    ax.set_yticks(y)
    ax.set_yticklabels(names, fontsize=8.5)
    ax.set_xlim(0, max(values) * room or 1)
    ax.set_xlabel(label)
    ax.set_title(title, fontsize=11, loc="left")
    return style(ax)


def plot_forces(res, ax=None):
    """Force of every station of the designed strip, and the press."""
    if not res.strip or not res.strip["possible"]:
        raise ValueError("This part has no strip")
    st = res.strip["stations"]
    f = res.strip["forces_kN"]
    return _bars(_ax(ax, (7, 0.42 * len(st) + 1.2)), [f"{s['n']}. {s['name']}" for s in st],
                 [s["force_kN"] or 0 for s in st], [f"{fmt(s['force_kN'] or 0, 0)} kN" for s in st],
                 f"Stations: {fmt(f['total'], 0)} kN with stripping" + (f", {res.die['press']['size_t']} t press"
                                                                         if res.die else ""), "Force, kN", SERIES[0])


def plot_draw_plan(res, ax=None):
    """Diameter after every draw, from the blank to the cup, with the draw ratio of each step and its limit."""
    d = res.data.get("drawn")
    if not d:
        raise ValueError("Not a drawn cup")
    st = d["every_draw"]
    names = ["Blank"] + ["First draw" if k == 0 else f"Redraw {k}" for k in range(len(st))]
    return _bars(_ax(ax, (7, 0.6 * len(names) + 1.2)), names, [d["blank_diameter_mm"]] + [s["to_mm"] for s in st],
                 [f"Ø{fmt(d['blank_diameter_mm'], 1)} mm"]
                 + [f"Ø{fmt(s['to_mm'], 1)} mm, ratio {fmt(s['ratio'], 2)} (limit {fmt(s['limit'], 2)})" for s in st],
                 f"Draw plan: total ratio {fmt(d['draw_ratio'], 2)}, t = {fmt(res.data['thickness_mm'], 2)} mm",
                 "Diameter, mm", [STEEL] + [SERIES[0]] * len(st), room=1.75)
