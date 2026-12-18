"""Python interface to the Shear Cutting FEM Lab solver.

The finite-element solver is the same JavaScript code that runs in the web app and the desktop
program. It is executed in an embedded V8 engine (package ``mini-racer``), so results are identical
to the browser and no Node.js installation is needed.
"""
from __future__ import annotations

import atexit
import json
import math
import os
import time
from dataclasses import dataclass, field
from typing import Any

from ._version import __version__

_JS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "js")
_JS_FILES = ["solver.js", "solver3d.js", "data.js", "models.js", "pyshim.js"]


# --------------------------------------------------------------------------------------------
# Tool edge profiles (same definitions as the tool designer of the web app)
# --------------------------------------------------------------------------------------------
def _tool(kind: str, land: float = 0.0, relief: float = 0.0, face: float = 0.0, **kw) -> dict:
    d = {"kind": kind, "r": 0.02, "cl": 0.15, "ang": 45, "rc": 0.02, "cl2": 0.08, "ang2": 60, "pts": None,
         "land": float(land), "relief": float(relief), "face": float(face)}
    d.update(kw)
    return d


def Sharp(**behind) -> dict:
    """Sharp edge (5 µm corner radius, the smallest the FE contact resolves)."""
    return _tool("sharp", **behind)


def Radius(r: float, **behind) -> dict:
    """Round edge with radius ``r`` in mm."""
    return _tool("radius", r=float(r), **behind)


def Chamfer(length: float, angle: float = 45.0, corner: float = 0.02, **behind) -> dict:
    """Chamfer of ``length`` mm at ``angle`` degrees to the face, corners rounded with ``corner`` mm."""
    return _tool("chamfer", cl=float(length), ang=float(angle), rc=float(corner), **behind)


def DoubleChamfer(length1: float, angle1: float, length2: float, angle2: float, corner: float = 0.02, **behind) -> dict:
    """Two chamfer facets, the first next to the face. Angles in degrees to the face."""
    return _tool("double", cl=float(length1), ang=float(angle1), cl2=float(length2), ang2=float(angle2), rc=float(corner), **behind)


def Drawn(points, **behind) -> dict:
    """Edge drawn from control points ``(a, b, r)`` in mm, ordered from the face to the flank.

    ``a`` is the distance from the flank line, ``b`` the distance from the face line and ``r`` the
    corner radius at that point. The first point lies on the face (b = 0), the last on the flank (a = 0).
    """
    pts = [[-abs(float(a)), max(0.0, float(b)), max(0.005, float(r))] for a, b, r in points]
    pts[0][1] = 0.0
    pts[-1][0] = 0.0
    return _tool("custom", pts=pts, **behind)


# keyword "behind" options of every profile: land (mm), relief (degrees, needs land > 0), face (degrees, punch only)


# --------------------------------------------------------------------------------------------
# Engine
# --------------------------------------------------------------------------------------------
class Lab:
    """One solver instance. Use as a context manager or call :meth:`close` when done.

    >>> import scfem
    >>> with scfem.Lab() as lab:
    ...     res = lab.simulate(material="dp980", thickness=2.0, clearance=10, quality="fast")
    ...     print(res.summary["peak_force_kN"])
    """

    def __init__(self):
        try:
            from py_mini_racer import MiniRacer
        except ImportError as e:  # pragma: no cover
            raise ImportError("scfem needs the 'mini-racer' package: pip install mini-racer") from e
        self._ctx = MiniRacer()
        for name in _JS_FILES:
            with open(os.path.join(_JS_DIR, name), encoding="utf-8") as f:
                self._ctx.eval(f.read())
        self._data = json.loads(self._ctx.call("SCFEM_PY.data"))
        self._closed = False
        atexit.register(self.close)

    # context manager
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()

    def close(self):
        """Release the JavaScript engine (needed for a clean interpreter exit)."""
        if not getattr(self, "_closed", True):
            self._closed = True
            try:
                self._ctx.close()
            except Exception:
                pass

    # ---------------------------------------------------------------- data
    @property
    def version(self) -> str:
        return __version__

    def materials(self, as_frame: bool = True):
        """Sheet material library (VDA 239-100 / EN grades and measured AHSS)."""
        rows = [{"id": m["id"], "name": m["name"], "family": m["fam"], "standard": m["std"], "Rp02_MPa": m["YS"],
                 "Rm_MPa": m["UTS"], "Ag": m["Ag"], "A80_pct": m["A"], "true_fracture_strain": m["TFS"],
                 "HV": m["HV"], "source": {"m": "measured", "s": "typical"}.get(m.get("src"), m.get("src")),
                 "note": m.get("note", "")} for m in self._data["M"]]
        return _frame(rows, as_frame)

    def tool_steels(self, as_frame: bool = True):
        rows = [{"id": t["id"], "name": t["name"], "HRC": t["HRC"], "HV": t["HV"], "Rc02_MPa": t["Rc"], "KIC": t["KIC"],
                 "E_MPa": t["E"], "note": t.get("note", "")} for t in self._data["TOOLS"]]
        return _frame(rows, as_frame)

    def coatings(self, as_frame: bool = True):
        rows = [{"id": c["id"], "name": c["name"], "HV": c["HV"], "thickness_um": c["th"], "wear_factor": c["kRel"],
                 "friction_factor": c["muF"], "note": c.get("note", "")} for c in self._data["COATS"]]
        return _frame(rows, as_frame)

    def lubricants(self, as_frame: bool = True):
        rows = [{"id": l["id"], "name": l["name"], "mu": l["mu"], "wear_factor": l["kF"]} for l in self._data["LUB"]]
        return _frame(rows, as_frame)

    # ---------------------------------------------------------------- simulation
    def _state(self, material="dp980", thickness=2.0, punch_diameter=10.0, mode="axi", clearance=10.0,
               punch=None, die=None, lubricant="oil", speed=100.0, tool_steel="d2", coating="none", quality="std",
               wear_coefficient=2e-5, wear_limit=0.03, calibration=1.0, burr_factor=1.0, custom_material=None, frames=1,
               tool_stress=True) -> dict:
        if mode not in ("axi", "plane"):
            raise ValueError("mode is 'axi' (round hole) or 'plane' (straight cut)")
        if quality not in ("fast", "std", "fine"):
            raise ValueError("quality is 'fast', 'std' or 'fine'")
        st = {"mat": material, "t": float(thickness), "dp": float(punch_diameter), "mode": mode, "clr": float(clearance),
              "punch": punch or Radius(0.02), "die": die or Radius(0.03), "lub": lubricant, "vel": float(speed),
              "tool": tool_steel, "coat": coating, "qual": quality, "kBase": float(wear_coefficient), "wLim": float(wear_limit),
              "kcal": float(calibration), "kb": float(burr_factor), "frames": int(frames), "toolStress": bool(tool_stress)}
        if custom_material:
            cm = {"id": "custom", "name": "Custom", "fam": "custom", "std": "user data", "alpha": 0.5, "C": 0.012, "HV": 300}
            cm.update(custom_material)
            for k in ("YS", "UTS", "Ag", "A", "TFS"):
                if k not in cm:
                    raise ValueError(f"custom_material needs {k} (YS, UTS in MPa; Ag uniform elongation as a fraction; A in %; TFS true fracture strain)")
            st["custom"] = cm
        else:
            ids = {m["id"] for m in self._data["M"]}
            if material not in ids:
                raise ValueError(f"unknown material '{material}'. Choose from: {', '.join(sorted(ids))}")
        return st

    def simulate(self, **kw) -> "Result":
        """Run one FE simulation of the cut.

        Parameters (all optional): material, thickness [mm], punch_diameter [mm], mode ('axi' round hole,
        'plane' straight cut), clearance [% of t per side], punch / die (profiles: Radius, Chamfer, DoubleChamfer,
        Drawn, Sharp), lubricant ('dry', 'oil', 'lub'), speed [mm/s], tool_steel ('d2', 'esr8', 'pm4e', 'pm8v',
        'pmhss', 'wc'), coating ('none', 'tin', 'ticn', 'tialn', 'alcrn', 'crn', 'cvd', 'td', 'duplex'), quality
        ('fast', 'std', 'fine'), frames (number of stored states), wear_coefficient, wear_limit [mm],
        calibration, burr_factor, custom_material (dict with YS, UTS, Ag, A, TFS), tool_stress (bool).
        """
        st = self._state(**kw)
        t0 = time.time()
        out = json.loads(self._ctx.call("SCFEM_PY.simulate", json.dumps(st)))
        if not out.get("ok"):
            raise RuntimeError("simulation failed: " + str(out.get("error")))
        out["wall_time_s"] = time.time() - t0
        return Result(out, self)

    def simulate_3d(self, shape: str = "rect", length: float = 20.0, width: float = 10.0, corner_radius: float = 2.0,
                    quality: str = "fast", **kw) -> "Result3D":
        """Run the 3D finite-element model of a shaped punch (true 3D, tetrahedral elements).

        shape: 'rect' (length x width with corner_radius), 'square' (length, corner_radius), 'slot' (length x width,
        fully rounded ends) or 'round' (diameter = length). Dimensions in mm. A quarter of the punch is modelled;
        long straight sides are cut off 2.5 t from the corner with plane-strain planes and added back to the force.
        quality: 'fast' (about 30 s), 'std' (1-2 min) or 'fine' (several minutes). Other keywords as :meth:`simulate`
        (material, thickness, clearance, punch, die, lubricant, speed, custom_material).
        """
        if shape not in ("rect", "square", "slot", "round"):
            raise ValueError("shape is 'rect', 'square', 'slot' or 'round'")
        kw.pop("mode", None)
        st = self._state(quality=quality, **kw)
        st["shape"] = {"kind": shape, "a": float(length), "b": float(width), "r": float(corner_radius)}
        if shape == "slot":
            st["shape"]["a"], st["shape"]["b"] = max(length, width), min(length, width)
        t0 = time.time()
        out = json.loads(self._ctx.call("SCFEM_PY.simulate3d", json.dumps(st)))
        if not out.get("ok"):
            raise RuntimeError("3D simulation failed: " + str(out.get("error")))
        out["wall_time_s"] = time.time() - t0
        return Result3D(out, self)

    def life_study(self, wear_to_simulate: float | None = None, **kw) -> "LifeStudy":
        """Wear evolution: Archard wear from the FE contact is applied to both tools and the cut is simulated
        again at five increasing wear depths (six FE runs). Same keywords as :meth:`simulate`.
        ``wear_to_simulate`` is the wear depth of the last state in mm (default 0.06 t)."""
        st = self._state(**kw)
        t0 = time.time()
        L = json.loads(self._ctx.call("SCFEM_PY.lifeStudy", json.dumps(st), json.dumps({"dMax": wear_to_simulate or 0})))
        if not L.get("ok"):
            raise RuntimeError("life study failed")
        L["wall_time_s"] = time.time() - t0
        return LifeStudy(L, self)

    def outline(self, profile: dict, thickness: float = 2.0, extent: float | None = None):
        """Tool outline in the local tool frame (x <= 0 along the face, y >= 0 up the flank), in mm."""
        e = extent or 0.6 * thickness
        o = json.loads(self._ctx.call("SCFEM_PY.outline", json.dumps(profile), float(thickness), float(e), float(e)))
        return o


def _frame(rows, as_frame):
    if not as_frame:
        return rows
    try:
        import pandas as pd
        return pd.DataFrame(rows)
    except ImportError:  # pragma: no cover
        return rows


# --------------------------------------------------------------------------------------------
# Results
# --------------------------------------------------------------------------------------------
class Result:
    """Result of one simulation. ``raw`` holds everything the solver returned."""

    def __init__(self, raw: dict, lab: Lab):
        self.raw = raw
        self._lab = lab

    def __repr__(self):
        s = self.summary
        return (f"<scfem.Result {s['material']} t={s['thickness_mm']} mm, c={s['clearance_pct']} %: "
                f"F={s['peak_force_kN']:.1f} kN, burnish {s['hole_burnish_pct']:.0f} %, life {s['tool_life_strokes']:.3g} strokes>")

    @property
    def axi(self) -> bool:
        return self.raw["mode"] == "axi"

    @property
    def summary(self) -> dict:
        r, t = self.raw, self.raw["t"]
        es, eg = r["edgeStrip"] or {}, r["edgeSlug"] or {}
        tp = r.get("toolP") or {}
        chip = r.get("chip") or {}
        L = 2 * math.pi * r["Xp"] if self.axi else 1.0
        Rm = r["material"]["UTS"]
        return {
            "material": r["material"]["name"], "thickness_mm": t, "clearance_pct": r["input"]["clr"], "clearance_mm": r["c"],
            "peak_force_kN" if self.axi else "peak_force_N_per_mm": r["Fmax"] / 1000 if self.axi else r["Fmax"],
            "force_coefficient": r["Fmax"] / (Rm * L * t),
            "stroke_at_peak_mm": r["sFmax"], "separation_stroke_mm": r["sepStroke"], "separation_pct_t": 100 * r["sepStroke"] / t,
            "hole_rollover_pct": 100 * es.get("rollover", float("nan")), "hole_burnish_pct": 100 * es.get("burnish", float("nan")),
            "hole_fracture_pct": 100 * es.get("fracture", float("nan")), "fracture_angle_deg": es.get("fracAng"),
            "slug_rollover_pct": 100 * eg.get("rollover", float("nan")), "slug_burnish_pct": 100 * eg.get("burnish", float("nan")),
            "burr_hole_model_um": 1000 * r["burr"]["hole"], "burr_blank_model_um": 1000 * r["burr"]["blank"],
            "punch_vonMises_MPa": tp.get("vmMax"), "punch_max_principal_MPa": tp.get("s1Max"),
            "chipping_index": max(chip.get("plastic", 0), chip.get("chip", 0)) if chip else None,
            "tool_life_strokes": r["life"]["N"], "life_limited_by": r["life"].get("limiting"),
            "stripping_force_kN" if self.axi else "stripping_force_N_per_mm": r["stripForce"] / 1000 if self.axi else r["stripForce"],
            "max_temperature_C": r["Tmax"], "kinetic_internal_energy_ratio": r["KEratio"],
            "elements": r["mesh"]["ne"], "cpu_s": r["numerics"]["cpu"],
        }

    def force_curve(self):
        """Punch force against stroke (kN for round holes, N/mm for straight cuts)."""
        h = self.raw["hist"]
        sc = 1e-3 if self.axi else 1.0
        rows = [{"stroke_mm": s, "force": f * sc} for s, f in zip(h["s"], h["F"])]
        return _frame(rows, True)

    def tool_loading(self, which: str = "punch"):
        """Peak contact pressure and Archard wear per 10 000 strokes along the tool profile."""
        b = self.raw["bins"]
        p = b["pmaxP"] if which == "punch" else b["pmaxD"]
        W = b["Wp"] if which == "punch" else b["Wd"]
        rr = b["rP"] if which == "punch" else b["rD"]
        rows = []
        for i, s in enumerate(b["s"]):
            area = b["hb"] * (rr[i] if self.axi else 1.0)
            rows.append({"s_mm": s, "peak_pressure_MPa": p[i], "wear_work_N_per_mm": W[i] / area if area > 0 else 0.0})
        return _frame(rows, True)

    def edge_profile(self, piece: str = "hole"):
        """FE geometry of the cut edge (x from the punch flank, y from the sheet bottom) in mm."""
        e = self.raw["edgeStrip"] if piece == "hole" else self.raw["edgeSlug"]
        if not e or not e.get("wall"):
            return None
        dy = 0.0 if piece == "hole" else -(e.get("yB") or 0.0)
        return [(p[0], p[1] + dy) for p in e["wall"]]

    # plotting helpers live in scfem.plots
    def plot_force(self, ax=None):
        from . import plots
        return plots.force(self, ax)

    def plot_field(self, field: str = "eps", frame: int = -1, ax=None, zoom: float | None = 1.2):
        from . import plots
        return plots.field(self, field, frame, ax, zoom)

    def plot_edge(self, ax=None):
        from . import plots
        return plots.edge(self, ax)

    def plot_tool_loading(self, which: str = "punch", ax=None):
        from . import plots
        return plots.tool_loading(self, which, ax)

    def plot_tool_stress(self, which: str = "punch", field: str = "vm", ax=None):
        from . import plots
        return plots.tool_stress(self, which, field, ax)


class LifeStudy:
    """Wear-evolution study (new tools plus five wear states)."""

    def __init__(self, raw: dict, lab: Lab):
        self.raw = raw
        self._lab = lab

    @property
    def states(self):
        return [s for s in self.raw["states"] if s.get("ok")]

    def evaluate(self, tool_steel: str | None = None, coating: str | None = None, part: str = "hole",
                 burr_limit: float | None = None, wear_limit: float | None = None, burr_factor: float | None = None,
                 production: dict | None = None) -> dict:
        """Strokes per regrind, governing limit and production life for a tool steel / coating.

        ``part`` is 'hole' (piercing: burr from the die edge) or 'blank' (burr from the punch edge).
        ``production`` may set spm, oee (%), pps (parts per stroke), hday, allowP, allowD (mm), extra (mm),
        down (h per regrind), cP, cD (tool prices), cR (regrind cost), cH (press hour rate).
        """
        o = {"tool": tool_steel, "coat": coating, "part": part, "burrLim": burr_limit or 0, "wLim": wear_limit or 0,
             "kb": burr_factor or 0, "prod": production or {}}
        return json.loads(self._lab._ctx.call("SCFEM_PY.lifeEval", json.dumps(self.raw), json.dumps(o)))

    def table(self, **eval_kw):
        """One row per wear state, with strokes for the chosen tool steel / coating."""
        e = self.evaluate(**eval_kw)
        t = self.raw["t"]
        rows = []
        for i, s in enumerate(self.states):
            es, eg = s.get("edgeStrip") or {}, s.get("edgeSlug") or {}
            rows.append({
                "state": "new" if i == 0 else i, "strokes": e["N"][i],
                "punch_wear_um": 1000 * s["punch"]["dmax"], "die_wear_um": 1000 * s["die"]["dmax"],
                "punch_edge_radius_um": 1000 * s["punch"]["rB"], "die_edge_radius_um": 1000 * s["die"]["rB"],
                "burr_hole_model_um": 1000 * e["ev"]["burrHole"][i], "burr_blank_model_um": 1000 * e["ev"]["burrBlank"][i],
                "burr_hole_FE_um": 1000 * t * es.get("burr", float("nan")), "rollover_hole_pct": 100 * es.get("rollover", float("nan")),
                "burnish_hole_pct": 100 * es.get("burnish", float("nan")), "fracture_hole_pct": 100 * es.get("fracture", float("nan")),
                "peak_force": s["Fmax"] / 1000 if self.raw["input"]["mode"] == "axi" else s["Fmax"],
            })
        return _frame(rows, True)

    def compare_tooling(self, **eval_kw):
        """Strokes per regrind for every tool steel and coating (same worn shapes)."""
        rows = []
        for ts in self._lab._data["TOOLS"]:
            row = {"tool_steel": ts["name"].split(" (")[0]}
            for c in self._lab._data["COATS"]:
                e = self.evaluate(tool_steel=ts["id"], coating=c["id"], **eval_kw)
                row[c["name"].split(" (")[0]] = e["ev"]["Ng"]
            rows.append(row)
        return _frame(rows, True)

    def plot_burr(self, ax=None, **eval_kw):
        from . import plots
        return plots.life_burr(self, ax, **eval_kw)

    def plot_profiles(self, which: str = "punch", ax=None, **eval_kw):
        from . import plots
        return plots.life_profiles(self, which, ax, **eval_kw)


class Result3D:
    """Result of :meth:`Lab.simulate_3d` (shaped punch, 3D model)."""

    def __init__(self, raw: dict, lab: Lab):
        self.raw = raw
        self._lab = lab

    def __repr__(self):
        s = self.summary
        return (f"<scfem.Result3D {s['shape']} {self.raw['input']['mat']} t={self.raw['t']} mm: "
                f"F={s['peak_force_kN']} kN, {s['tetrahedra']} tetrahedra, {s['cpu_s']} s>")

    @property
    def summary(self) -> dict:
        """Peak force (whole punch), force per mm on the straight side and in the corner, hole-edge zones."""
        return self.raw["summary"]

    def force_curve(self):
        """Punch force of the whole punch (N) against stroke (mm)."""
        h = self.raw["hist"]
        return _frame([{"stroke_mm": s, "force_N": f, "quarter_model_force_N": fm} for s, f, fm in zip(h["s"], h["F"], h["Fm"])], True)

    def along_outline(self):
        """One row per mesh station along the cut line: position s (mm from the symmetry or cut-off plane),
        segment ('side', 'corner'), force per mm at peak force and hole-edge zones (% of t)."""
        rows = []
        for e in self.raw["edges"]:
            h = e.get("hole") or {}
            rows.append({"s_mm": e["s"], "segment": "corner" if e["seg"] == 2 else "side", "force_per_mm_N": e["f"],
                         "rollover_pct": 100 * h["rollover"] if h else None, "burnish_pct": 100 * h["burnish"] if h else None,
                         "fracture_pct": 100 * h["fracture"] if h else None})
        return _frame(rows, True)

    def plot_force(self, ax=None):
        import matplotlib.pyplot as plt
        ax = ax or plt.subplots(figsize=(7, 4.2))[1]
        h = self.raw["hist"]
        ax.plot(h["s"], [f / 1000 for f in h["F"]], color="#0a5bd3", lw=2)
        ax.set_xlabel("Punch stroke (mm)"); ax.set_ylabel("Punch force, whole punch (kN)"); ax.grid(alpha=0.3)
        return ax

    def plot_outline(self, ax=None):
        """Force per mm and hole-edge zones along the cut line; the corner arc is shaded."""
        import matplotlib.pyplot as plt
        ax = ax or plt.subplots(figsize=(7, 4.2))[1]
        d = self.along_outline()
        g = self.raw["geo"]
        a0, a1 = g["L1p"], g["L1p"] + self.raw["shape"]["r"] * 3.141592653589793 / 2
        ax.axvspan(a0, a1, color="#c4122f", alpha=0.08, label="corner")
        for col, c in (("rollover_pct", "#5b8def"), ("burnish_pct", "#7f8a99"), ("fracture_pct", "#e2823a")):
            ax.plot(d["s_mm"], d[col], color=c, lw=2, label=col.replace("_pct", ""))
        ax.set_xlabel("Position along the cut line (mm)"); ax.set_ylabel("% of thickness"); ax.grid(alpha=0.3); ax.legend()
        return ax
