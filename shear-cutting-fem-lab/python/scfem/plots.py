"""Matplotlib figures for scfem results (same colour logic as the web app)."""
from __future__ import annotations

import json
import math

import numpy as np

ACCENT = "#0a5bd3"
HOT = "#c4122f"
MUTE = "#60656e"
ZONE = {"rollover": "#5b8def", "burnish": "#9aa5b1", "fracture": "#e07b39", "burr": "#c4122f"}
FIELDS = {"eps": "Equivalent plastic strain", "vm": "von Mises stress (MPa)", "s1": "Max. principal stress (MPa)",
          "p": "Pressure (MPa)", "triax": "Stress triaxiality", "damage": "Damage (Cockcroft–Latham)", "T": "Temperature (°C)"}


def _ax(ax, figsize=(7, 4.2)):
    import matplotlib.pyplot as plt
    if ax is None:
        _, ax = plt.subplots(figsize=figsize, layout="constrained")
    ax.spines[["top", "right"]].set_visible(False)
    ax.grid(alpha=0.25, lw=0.6)
    return ax


def force(res, ax=None):
    ax = _ax(ax)
    df = res.force_curve()
    ax.plot(df["stroke_mm"], df["force"], color=ACCENT, lw=2)
    ax.fill_between(df["stroke_mm"], df["force"], color=ACCENT, alpha=0.08)
    for x, lab in ((res.raw.get("sepStroke"), "separation"), (res.raw.get("sFmax"), "peak")):
        if x:
            ax.axvline(x, color=MUTE, lw=0.8, ls="--")
            ax.text(x, ax.get_ylim()[1] * 0.97, " " + lab, color=MUTE, fontsize=9, va="top")
    ax.set_xlabel("Punch stroke (mm)")
    ax.set_ylabel("Punch force (kN)" if res.axi else "Force per unit length (N/mm)")
    s = res.summary
    ax.set_title(f"{s['material']}, t = {s['thickness_mm']} mm, clearance {s['clearance_pct']:g} %", loc="left", fontsize=11)
    return ax


def _outline(res, which, extent):
    o = res._lab.outline(res.raw["tools"][which]["spec"], res.raw["t"], extent)
    return np.array(o["pts"])


def field(res, name="eps", frame=-1, ax=None, zoom=1.2):
    """Contour plot of a field on the deformed mesh, with punch and die outlines."""
    import matplotlib.pyplot as plt
    from matplotlib.tri import Triangulation
    fr = res.raw["frames"][frame]
    X, Y = np.array(fr["X"]), np.array(fr["Y"])
    tri = np.array(fr["tri"]).reshape(-1, 3)
    ax = _ax(ax, (7, 5))
    ax.grid(False)
    if name == "T":
        tr = Triangulation(X, Y, tri)
        pc = ax.tripcolor(tr, np.array(fr["T"]), shading="gouraud", cmap="turbo")
    else:
        vals = np.array(fr[name])
        tr = Triangulation(X, Y, tri)
        pc = ax.tripcolor(tr, facecolors=vals, cmap="turbo", edgecolors="none")
    t, Xp, Xd = res.raw["t"], res.raw["Xp"], res.raw["Xd"]
    ext = 1.6 * t
    P = _outline(res, "punch", ext)
    D = _outline(res, "die", ext)
    py = fr["punchY"]
    # punch: profile from the far face end round the edge up the flank, closed through the far corner
    ax.fill(np.r_[Xp + P[:, 0], Xp + P[0, 0]], np.r_[py + P[:, 1], py + P[-1, 1]], color="#9aa3ae", alpha=0.9, zorder=3, lw=0)
    ax.plot(Xp + P[:, 0], py + P[:, 1], color="#2b3038", lw=1, zorder=4)
    ax.fill(np.r_[Xd - D[:, 0], Xd - D[0, 0]], np.r_[-D[:, 1], -D[-1, 1]], color="#9aa3ae", alpha=0.9, zorder=3, lw=0)
    ax.plot(Xd - D[:, 0], -D[:, 1], color="#2b3038", lw=1, zorder=4)
    ax.set_aspect("equal")
    if zoom:
        xm = 0.5 * (Xp + Xd)
        ax.set_xlim(xm - zoom * t, xm + zoom * t)
        ax.set_ylim(-0.45 * zoom * t, t + 0.45 * zoom * t)
    ax.set_xlabel("r (mm)" if res.axi else "x (mm)")
    ax.set_ylabel("y (mm)")
    cb = plt.colorbar(pc, ax=ax, shrink=0.8, pad=0.02)
    cb.set_label(FIELDS.get(name, name))
    ax.set_title(f"{FIELDS.get(name, name)} at stroke {fr['stroke']:.3f} mm", loc="left", fontsize=11)
    return ax


def edge(res, ax=None):
    """Cut-edge geometry of the hole wall and the slug (FE), with zone heights."""
    import matplotlib.pyplot as plt
    if ax is None:
        _, axs = plt.subplots(1, 2, figsize=(9, 4.2), layout="constrained", sharey=True)
    else:
        axs = ax
    t = res.raw["t"]
    for a, piece, title in zip(axs, ("hole", "slug"), ("Hole wall", "Slug / blank")):
        a = _ax(a)
        pts = res.edge_profile(piece)
        if not pts:
            a.set_title(title + ": no edge")
            continue
        P = np.array(pts)
        a.plot(P[:, 0], P[:, 1], color="#111216", lw=1.4)
        far = P[:, 0].max() + 0.1 if piece == "hole" else P[:, 0].min() - 0.1
        a.fill(np.r_[P[:, 0], far, far], np.r_[P[:, 1], P[-1, 1], P[0, 1]], color=ACCENT, alpha=0.12)
        e = res.raw["edgeStrip"] if piece == "hole" else res.raw["edgeSlug"]
        y0, d = (t, -1) if piece == "hole" else (0.0, 1)
        xb = P[:, 0].min() - 0.03 if piece == "hole" else P[:, 0].max() + 0.03
        for k in ("rollover", "burnish", "fracture"):
            y1 = y0 + d * e[k] * t
            a.plot([xb, xb], [y0, y1], color=ZONE[k], lw=6, solid_capstyle="butt", label=f"{k} {100 * e[k]:.0f} %")
            y0 = y1
        a.axvline(0, color=MUTE, lw=0.6, ls=":")
        a.axvline(res.raw["c"], color=MUTE, lw=0.6, ls=":")
        a.set_title(title, loc="left", fontsize=11)
        a.set_xlabel("x from the punch flank (mm)")
        a.legend(fontsize=8, frameon=False, loc="center right" if piece == "hole" else "center left")
    axs[0].set_ylabel("height (mm)")
    return axs


def tool_loading(res, which="punch", ax=None):
    ax = _ax(ax)
    df = res.tool_loading(which)
    ax.plot(df["s_mm"], df["peak_pressure_MPa"], color=ACCENT, lw=2, label="peak contact pressure")
    ax.axvline(0, color=MUTE, lw=0.8, ls="--")
    ax.set_xlabel("s along the profile (mm): face ← edge → flank")
    ax.set_ylabel("Peak contact pressure (MPa)")
    ax2 = ax.twinx()
    ax2.plot(df["s_mm"], df["wear_work_N_per_mm"], color="#e07b39", lw=1.5, label="wear work per stroke")
    ax2.set_ylabel("Wear work per stroke (N/mm)")
    ax2.spines[["top"]].set_visible(False)
    ax.set_title(f"{which.capitalize()} loading along the cutting edge", loc="left", fontsize=11)
    return ax


def tool_stress(res, which="punch", name="vm", ax=None):
    import matplotlib.pyplot as plt
    from matplotlib.tri import Triangulation
    T = res.raw["toolP"] if which == "punch" else res.raw["toolD"]
    if not T:
        raise ValueError("no tool stress in this result (run with tool_stress=True)")
    ax = _ax(ax, (6, 5))
    ax.grid(False)
    tr = Triangulation(np.array(T["LX"]), np.array(T["LY"]), np.array(T["conn"]).reshape(-1, 3))
    vals = np.array(T[name])
    pc = ax.tripcolor(tr, facecolors=vals, cmap="turbo", edgecolors="none") if len(vals) == len(tr.triangles) else ax.tripcolor(tr, vals, shading="gouraud", cmap="turbo")
    ax.set_aspect("equal")
    t = res.raw["t"]
    ax.set_xlim(-0.35 * t, 0.02 * t)
    ax.set_ylim(-0.02 * t, 0.35 * t)
    cb = plt.colorbar(pc, ax=ax, shrink=0.8)
    cb.set_label({"vm": "von Mises (MPa)", "s1": "max. principal (MPa)", "s3": "min. principal (MPa)"}.get(name, name))
    ax.set_title(f"{which.capitalize()} edge at peak force: max {T['vmMax' if name == 'vm' else 's1Max']:.0f} MPa", loc="left", fontsize=11)
    ax.set_xlabel("local x (mm), face")
    ax.set_ylabel("local y (mm), flank")
    return ax


def life_burr(study, ax=None, **eval_kw):
    ax = _ax(ax)
    e = study.evaluate(**eval_kw)
    N = np.array(e["N"]) / 1000
    ev = e["ev"]
    part = eval_kw.get("part", "hole")
    ax.plot(N, 1000 * np.array(ev["burrHole"]), color=ACCENT if part == "hole" else MUTE, lw=2.2, marker="o", label="hole burr (die edge)")
    ax.plot(N, 1000 * np.array(ev["burrBlank"]), color=ACCENT if part == "blank" else MUTE, lw=1.6, marker="s", label="blank burr (punch edge)")
    ax.axhline(1000 * e["burrLim"], color=HOT, ls="--", lw=1.2, label="burr limit")
    if math.isfinite(ev["Ng"]):
        ax.axvline(ev["Ng"] / 1000, color=ACCENT, lw=0.8, ls=":")
        ax.text(ev["Ng"] / 1000, ax.get_ylim()[1] * 0.95, f" regrind ({ev['gov']})", color=ACCENT, fontsize=9, va="top")
    ax.set_xlabel("Strokes (thousands)")
    ax.set_ylabel("Burr height (µm)")
    ax.legend(frameon=False, fontsize=9)
    ax.set_title("Burr on the part as the tools wear", loc="left", fontsize=11)
    return ax


def life_profiles(study, which="punch", ax=None, **eval_kw):
    import matplotlib.pyplot as plt
    ax = _ax(ax, (5.5, 5))
    e = study.evaluate(**eval_kw)
    st = study.states
    cols = plt.cm.turbo(np.linspace(0.06, 0.98, len(st)))
    for i, s in enumerate(st):
        P = np.array(s[which]["poly"])
        ax.plot(P[:, 0] * 1000, P[:, 1] * 1000, color=cols[i], lw=1.8 if i else 2.4,
                label="new" if i == 0 else f"{e['N'][i] / 1000:.0f} k strokes · {1000 * s[which]['dmax']:.0f} µm")
    last = st[-1][which]
    lim = 1000 * max(0.06, 1.8 * max(2 * last["dmax"], last["rB"], 0.02))
    ax.set_xlim(-lim, 0.25 * lim)
    ax.set_ylim(-0.25 * lim, lim)
    ax.set_aspect("equal")
    ax.set_xlabel("along the face (µm)")
    ax.set_ylabel("up the flank (µm)")
    ax.legend(frameon=False, fontsize=8, loc="upper left")
    ax.set_title(f"Worn {which} edge", loc="left", fontsize=11)
    return ax


def profiles(lab, profiles: dict, thickness=2.0, ax=None):
    """Compare tool edge profiles, e.g. {'R 0.05': Radius(0.05), 'chamfer': Chamfer(0.15)}."""
    ax = _ax(ax, (5.5, 5))
    ext = 0.0
    for i, (name, prof) in enumerate(profiles.items()):
        o = lab.outline(prof, thickness, 0.5 * thickness)
        P = np.array(o["pts"])
        ax.plot(P[:, 0] * 1000, P[:, 1] * 1000, lw=2, label=f"{name} (r_eq {1000 * (o['rEq'] or 0):.0f} µm)")
        ext = max(ext, o["ext"])
    lim = 1000 * max(0.08, 2.2 * ext)
    ax.set_xlim(-lim, 0.25 * lim)
    ax.set_ylim(-0.25 * lim, lim)
    ax.set_aspect("equal")
    ax.set_xlabel("along the face (µm)")
    ax.set_ylabel("up the flank (µm)")
    ax.legend(frameon=False, fontsize=9)
    ax.set_title("Tool edge profiles", loc="left", fontsize=11)
    return ax
