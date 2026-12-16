"""Matplotlib figures: the part, its flat pattern with findings, strip layouts, forming
limit diagram, flow curves, yield locus, springback, cost curves and die forces.

Colours follow a colour-blind-checked categorical order (blue, orange, aqua, yellow,
magenta, green, violet, red); severity colours are reserved for findings and always come
with a text label.
"""
from __future__ import annotations

import math

import numpy as np

from . import materials as Mt
from ._util import fmt

SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"]
STATUS = {"good": "#0aac23", "warning": "#fbb315", "serious": "#f18a59", "critical": "#dc3c3d"}
SEV_COLOR = {"critical": STATUS["critical"], "major": STATUS["serious"], "minor": STATUS["warning"], "info": "#666666"}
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
def plot_flat_pattern(res, ax=None, findings=True, annotate_bends=True):
    """Flat blank with holes, bend zones (blue up, orange down) and numbered findings."""
    ax = _ax(ax, (7.5, 5.2))
    r = res.raw if hasattr(res, "raw") else res
    d = r.design
    outer = d.outer[0].pts if d.outer else []
    if len(outer):
        P = np.asarray(outer)
        ax.fill(P[:, 0], P[:, 1], color="#eef1f5", zorder=0)
        _poly(ax, outer, color=INK, linewidth=1.4)
    for h in d.inner:
        H = np.asarray(h.pts)
        ax.fill(H[:, 0], H[:, 1], color="white", zorder=1)
        _poly(ax, h.pts, color=INK, linewidth=1.1)
    for b in d.bends:
        col = SERIES[0] if b.direction == "up" else SERIES[1]
        e0, e1 = b.entry, b.exit
        zone = np.array([e0[0], e0[1], e1[1], e1[0]])
        ax.fill(zone[:, 0], zone[:, 1], color=col, alpha=0.16, linewidth=0)
        m0 = [(e0[0][0] + e1[0][0]) / 2, (e0[0][1] + e1[0][1]) / 2]
        m1 = [(e0[1][0] + e1[1][0]) / 2, (e0[1][1] + e1[1][1]) / 2]
        ax.plot([m0[0], m1[0]], [m0[1], m1[1]], color=col, linewidth=1.6, dashes=(6, 3))
        if annotate_bends:
            # label at 30 % along the bend line: finding markers sit at the bend's middle and ends
            mid = [m0[0] + 0.3 * (m1[0] - m0[0]), m0[1] + 0.3 * (m1[1] - m0[1])]
            ax.annotate(f"B{b.id + 1} {b.direction} {fmt(b.angle, 0)}° R{fmt(b.R, 1)}", xy=mid, ha="center",
                        va="center", fontsize=7.5, color=INK2, zorder=4,
                        bbox=dict(boxstyle="round,pad=0.2", fc="white", ec="none", alpha=0.85))
    shown = []
    if findings:
        k = 0
        for i in r.issues:
            w = i.get("where")
            if not w or w.get("p2") is None or i.sev == "info":
                continue
            k += 1
            p = w["p2"]
            ax.plot(p[0], p[1], "o", ms=13, mfc=SEV_COLOR[i.sev], mec="white", mew=1.5, zorder=5)
            ax.text(p[0], p[1], str(k), ha="center", va="center", fontsize=7.5, color="white" if i.sev != "minor"
                    else INK, fontweight="bold", zorder=6)
            shown.append(f"{k}  [{i.sev}] {i.title}")
    ax.set_aspect("equal")
    style(ax, grid=False)
    ax.set_xlabel("mm")
    ax.set_title(f"Flat pattern, {fmt(r.meas.area / 100, 1)} cm² net, cut length {fmt(r.meas.cut, 0)} mm",
                 fontsize=11, loc="left")
    from matplotlib.lines import Line2D
    handles = [Line2D([], [], color=SERIES[0], dashes=(6, 3), label="Bend up"),
               Line2D([], [], color=SERIES[1], dashes=(6, 3), label="Bend down")]
    ax.legend(handles=handles, loc="upper left", bbox_to_anchor=(1.0, 1.0), fontsize=8, frameon=False)
    if shown:
        ax.text(0, -0.1, "\n".join(shown), transform=ax.transAxes, va="top", fontsize=8, color=INK)
    return ax


# ---------------------------------------------------------------- strip layout
def plot_strip(res, kind="blank", n=4, ax=None):
    """Nested strip: ``kind='blank'`` (blanking, one or two rows) or ``'prog'``
    (progressive die with a carrier web along the lower edge)."""
    ax = _ax(ax, (9, 3.4))
    r = res.raw if hasattr(res, "raw") else res
    s = r.strips[kind].best
    t = r.t
    P = np.asarray(s.poly)
    parts = []
    for k in range(n):
        parts.append(P + [k * s.p, 0])
        if s.kind == "double":
            Q = np.asarray(s.polyQ)
            dx, dy = s.rows[1].dx, s.rows[1].dy
            parts.append(Q + [k * s.p + dx, dy])
    ys = np.concatenate([q[:, 1] for q in parts])
    y0, y1 = ys.min(), ys.max()
    carrier = max(6, 4 * t + 4) if kind == "prog" else 0.0
    e = (s.W - (y1 - y0) - carrier) / 2
    lo, hi = y0 - e - carrier, y1 + e
    x0, x1 = min(q[:, 0].min() for q in parts) - s.p * 0.35, max(q[:, 0].max() for q in parts) + s.p * 0.35
    ax.fill([x0, x1, x1, x0], [lo, lo, hi, hi], color="#eef1f5", zorder=0)
    ax.plot([x0, x1], [lo, lo], color=INK2, linewidth=1)
    ax.plot([x0, x1], [hi, hi], color=INK2, linewidth=1)
    if carrier:
        ax.fill([x0, x1, x1, x0], [lo, lo, lo + carrier, lo + carrier], color=SERIES[2], alpha=0.18, linewidth=0)
        ax.text(x0 + 2, lo + carrier / 2, "carrier", va="center", fontsize=8, color=INK2)
    for q in parts:
        ax.fill(q[:, 0], q[:, 1], color=SERIES[0], alpha=0.25, linewidth=0)
        _poly(ax, q, color=SERIES[0], linewidth=1.2)
    off = 0.06 * (hi - lo)
    ax.annotate("", xy=(s.p, hi + off), xytext=(0, hi + off), arrowprops=dict(arrowstyle="<->", color=INK2, lw=1))
    ax.text(s.p / 2, hi + 1.4 * off, f"pitch {fmt(s.p, 1)} mm", ha="center", va="bottom", fontsize=8.5, color=INK)
    ax.set_ylim(lo - off, hi + 4 * off)
    ax.set_aspect("equal")
    style(ax, grid=False)
    ax.set_yticks([])
    ax.set_xlabel("mm along the strip (rolling direction)")
    label = "Progressive die strip" if kind == "prog" else ("Two-row blanking strip" if s.kind == "double"
                                                             else "Blanking strip")
    ax.set_title(f"{label}: width {fmt(s.W, 1)} mm, part at {fmt(s.deg, 0)}°, "
                 f"material use {fmt(s.util * 100, 1)} %", fontsize=11, loc="left")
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
def plot_springback(materials=("dc01", "dp600", "ss304", "al6061t6"), t=1.5, angle=90, ax=None):
    """Angle lost to springback against R/t for a bend of ``angle`` degrees."""
    ax = _ax(ax, (6.4, 4.2))
    rt = np.linspace(0.5, 20, 120)
    for k, mid in enumerate(materials):
        m = Mt.by_id(mid)
        ax.plot(rt, [Mt.springback(m, t, x * t, angle).dAng for x in rt], color=SERIES[k % len(SERIES)], linewidth=2,
                label=m["short"])
    ax.set_xlabel("Inside radius / thickness, R/t")
    ax.set_ylabel(f"Springback at {angle}°, degrees")
    ax.set_title(f"Springback, t = {fmt(t, 1)} mm (Gardiner / Kalpakjian)", fontsize=11, loc="left")
    ax.legend(fontsize=8, frameon=False)
    ax.set_xlim(0, 20)
    ax.set_ylim(0, None)
    return style(ax)


# ---------------------------------------------------------------- costs
def plot_cost(res, ax=None, volume=None):
    """Unit cost against annual volume for every feasible route (log-log), with the
    chosen volume and the volumes where the cheapest route changes."""
    ax = _ax(ax, (7.2, 4.6))
    r = res.raw if hasattr(res, "raw") else res
    vol = volume or (res.settings.volume if hasattr(res, "settings") else 20000)
    for k, c in enumerate(r.rec.curves):
        P = np.asarray(c.pts, dtype=float)
        ax.plot(P[:, 0], P[:, 1], color=SERIES[k % len(SERIES)], linewidth=2, label=c.name)
    ax.set_xscale("log")
    ax.set_yscale("log")
    ax.axvline(vol, color=INK2, linewidth=1, dashes=(3, 3))
    ax.text(vol, ax.get_ylim()[1], f" {int(vol):,} a year", va="top", fontsize=8.5, color=INK2)
    for cr in r.rec.cross:
        o = next(x for x in r.opts.list if x.id == cr.to)
        ax.plot(cr.V, o.unit(cr.V), "o", color=INK, ms=4)
    ax.set_xlabel("Annual volume, parts")
    cur = r.opts.rates.get("currency", "USD")
    ax.set_ylabel(f"Cost per part, {cur}")
    ax.set_title("Cost per part by route; dots mark where the cheapest route changes", fontsize=11, loc="left")
    ax.legend(fontsize=8, frameon=False, loc="upper left", bbox_to_anchor=(1.0, 1.0))
    return style(ax)


def plot_forces(res, ax=None):
    """Force per die station and the press size."""
    ax = _ax(ax, (7, 3.8))
    r = res.raw if hasattr(res, "raw") else res
    st = r.frc.stations
    y = np.arange(len(st))[::-1]
    ax.barh(y, [s.F for s in st], color=SERIES[0], height=0.62)
    for yy, s in zip(y, st):
        ax.text(s.F, yy, f" {fmt(s.F, 1)} kN", va="center", fontsize=8, color=INK)
    ax.set_yticks(y)
    ax.set_yticklabels([s.name for s in st], fontsize=8.5)
    ax.set_xlabel("Force, kN")
    ax.set_title(f"Die stations: total {fmt(r.frc.totalKN, 0)} kN with strippers, {r.frc.press} t press",
                 fontsize=11, loc="left")
    return style(ax)


def plot_draw_plan(res, ax=None):
    """Diameter at each draw stage, from the blank to the punch, with the draw ratio of
    every step and its limit (deep-drawn parts)."""
    ax = _ax(ax, (7, 3.2))
    r = res.raw if hasattr(res, "raw") else res
    d = r.ctx.get("draw")
    if not d:
        raise ValueError("Not a drawn part")
    names = ["Blank"] + ["First draw" if k == 0 else f"Redraw {k}" for k in range(len(d.stages))]
    vals = [d.Dblank] + [s.to for s in d.stages]
    notes = [f"Ø{fmt(d.Dblank, 1)} mm"] + [
        f"Ø{fmt(s.to, 1)} mm, β {fmt(s.beta, 2)} (limit {fmt(d.b1 if k == 0 else d.bn, 2)})"
        for k, s in enumerate(d.stages)]
    y = np.arange(len(vals))[::-1]
    ax.barh(y, vals, color=[STEEL] + [SERIES[0]] * len(d.stages), height=0.6)
    for yy, v, txt in zip(y, vals, notes):
        ax.text(v, yy, "  " + txt, va="center", fontsize=8.5, color=INK)
    ax.set_yticks(y)
    ax.set_yticklabels(names, fontsize=9)
    ax.set_xlim(0, max(vals) * 1.75)
    ax.set_xlabel("Diameter, mm")
    ax.set_title(f"Draw plan: total β = {fmt(d.beta, 2)}, LDR {fmt(d.ldr, 2)}, t = {fmt(d.t, 2)} mm",
                 fontsize=11, loc="left")
    return style(ax)
