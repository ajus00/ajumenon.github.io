"""High-level interface: STEP file in, verdict, findings, fixes, process and cost out.

>>> from sheetmetal_checker import load_part
>>> part = load_part("samples/tray.step")
>>> res = part.evaluate(material="dc01", volume=20000)
>>> res.score, res.label
(55, 'Not manufacturable as designed')
>>> fixed = part.fix_all(material="dc01", volume=20000)[-1]
>>> fixed.score
100
"""
from __future__ import annotations

import json
import math
import os
from typing import Iterable

from . import materials as Mt
from ._util import Rec, fmt, to_fixed
from .mesh import mesh_faces, tessellate
from .pipeline import evaluate, prepare
from .process import app_rates, recommend
from .recognition import analyze_body
from .step import load_step
from .tooling import ToolingPlan, plan_tooling

SEV_ORDER = ("critical", "major", "minor", "info")


class Part:
    """A STEP model with its largest body meshed and recognised as sheet metal."""

    def __init__(self, text: str, name: str = "part", body: int | None = None):
        self.name = name
        self.text = text
        self.model, self.bodies = load_step(text)
        if not self.bodies:
            raise ValueError("No solid body found in the STEP file")
        if body is None:
            body = max(range(len(self.bodies)), key=lambda i: (len(self.bodies[i].brep.faces), -i))
        self.body_index = body
        self.body = self.bodies[body]
        try:
            self.mesh = tessellate(self.body.brep)
        except Exception:  # the analysis still runs without mesh samples
            self.mesh = None
        self.analysis = analyze_body(self.body.brep, mesh_faces=mesh_faces(self.mesh) if self.mesh else None)
        self.base = prepare(self.analysis)

    # ---- construction ----
    @classmethod
    def from_file(cls, path: str | os.PathLike, body: int | None = None) -> "Part":
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            text = fh.read()
        return cls(text, name=os.path.splitext(os.path.basename(str(path)))[0], body=body)

    # ---- facts about the part ----
    @property
    def is_sheet(self) -> bool:
        return bool(self.analysis.isSheet)

    @property
    def thickness(self) -> float:
        return self.analysis.get("t") or 0.0

    @property
    def is_drawn(self) -> bool:
        return bool(self.analysis.get("drawnWalls"))

    @property
    def bends(self):
        return self.analysis.get("bends") or []

    # ---- evaluation ----
    def evaluate(self, material: str = "dc01", volume: float = 20000, mods: Iterable = (), rates: dict | None = None,
                 k_factor: float | None = None) -> "Result":
        """All results for one material, annual volume and set of design changes."""
        st = _settings(material, volume, mods, rates, k_factor)
        return Result(self, evaluate(self.analysis, self.base, st), st)

    def plan_tooling(self, material: str = "dc01", volume: float = 20000, layout: str | None = None,
                     mods: Iterable = (), rates: dict | None = None, k_factor: float | None = None) -> ToolingPlan:
        """The optimised strip and the die set for it, with the reasoning and the STEP files.
        Runs the app's own engine, so it needs Node.js (see :mod:`sheetmetal_checker.tooling`)."""
        return plan_tooling(self, _settings(material, volume, mods, rates, k_factor), layout)

    def fix_all(self, material: str = "dc01", volume: float = 20000, passes: int = 4, **kw) -> list["Result"]:
        """Apply the first suggested fix of every finding, re-check, and repeat until no
        fix is left (the app's "Apply all fixes" button). Returns the result of each pass."""
        out, mods = [], []
        for _ in range(passes):
            r = self.evaluate(material, volume, mods, **kw)
            out.append(r)
            add = [i.fixes[0].mod for i in r.issues if i.get("fixes") and i.fixes[0].get("mod")]
            if not add:
                break
            mods = mods + add
        return out

    def __repr__(self):
        a = self.analysis
        kind = "drawn" if self.is_drawn else f"{len(self.bends)} bend(s)" if self.is_sheet else "not sheet metal"
        return f"<Part {self.name!r}: t = {fmt(self.thickness, 2)} mm, {kind}, {len(a.faces)} faces>"


def _settings(material, volume, mods, rates, k_factor) -> Rec:
    return Rec(matId=material, volume=volume, mods=list(mods), kOverride=k_factor,
               rates=rates if rates is not None else app_rates())


def load_part(source: str | os.PathLike, body: int | None = None) -> Part:
    """Read a STEP file (path) or STEP text and recognise its largest body."""
    s = str(source)
    if "ISO-10303-21" in s[:200]:
        return Part(s, body=body)
    return Part.from_file(source, body=body)


class Result:
    """The outcome of one evaluation. The raw record from :func:`pipeline.evaluate` is ``raw``."""

    def __init__(self, part: Part, raw: Rec, settings: Rec):
        self.part, self.raw, self.settings = part, raw, settings

    # ---- verdict ----
    @property
    def ok(self) -> bool:
        return bool(self.raw.ok)

    @property
    def score(self) -> int:
        return self.raw.verdict.score

    @property
    def label(self) -> str:
        return self.raw.verdict.label

    @property
    def issues(self):
        return self.raw.issues

    @property
    def fixes(self):
        """(finding, fix) pairs that change the design with one click."""
        return [(i, f) for i in self.issues for f in (i.get("fixes") or []) if f.get("mod")]

    # ---- process and cost ----
    @property
    def best(self):
        """Cheapest feasible route at the chosen volume: ``Rec(o=option, unit=cost)``."""
        return self.raw.rec.best if self.ok else None

    @property
    def options(self):
        return self.raw.opts.list if self.ok else []

    def at_volume(self, volume: float):
        """Re-rank the routes for another annual volume without re-running the analysis."""
        return recommend(self.raw.opts, volume)

    def plan_tooling(self, layout: str | None = None) -> ToolingPlan:
        """The strip and the die set for the design, material and volume of this result."""
        return plan_tooling(self.part, self.settings, layout)

    @property
    def material(self):
        return self.raw.ctx.mat

    @property
    def thickness(self) -> float:
        return self.raw.ctx.t

    # ---- output ----
    def summary(self) -> dict:
        """JSON-friendly summary (the same fields the JavaScript reference exporter writes)."""
        return summary(self.raw, self.settings.volume)

    def to_json(self, **kw) -> str:
        return json.dumps(self.summary(), ensure_ascii=False, **kw)

    def report(self) -> str:
        """Plain-text report: verdict, findings with fixes, recommended route, costs, die plan."""
        return report(self)

    def __repr__(self):
        b = self.best
        return f"<Result {self.part.name!r}: {self.score} {self.label}; best {b.o.id if b else '-'}>"


def _layout(s):
    if not s:
        return None
    return {"kind": s.kind, "deg": s.deg, "p": s.p, "W": s.W, "util": s.util}


def _plain(x):
    """Recursively turn records into plain JSON values (sets become sorted lists)."""
    if isinstance(x, dict):
        return {k: _plain(v) for k, v in x.items() if not callable(v)}
    if isinstance(x, (list, tuple)):
        return [_plain(v) for v in x]
    if isinstance(x, set):
        return sorted(_plain(v) for v in x)
    if isinstance(x, float) and not math.isfinite(x):
        return None
    return x


def summary(r: Rec, volume: float) -> dict:
    """Compact, JSON-friendly summary of an evaluation (mirrors tests/js/export_reference.mjs)."""
    v = r.verdict
    out = {"ok": r.ok, "verdict": {"score": v.score, "label": v.label, "c": v.c, "M": v.M, "m": v.m},
           "issues": [{"code": i.code, "sev": i.sev, "title": i.title, "fixes": [f.label for f in (i.get("fixes") or [])],
                       "mod": _plain(i.fixes[0].mod) if i.get("fixes") and i.fixes[0].get("mod") else None}
                      for i in r.issues]}
    if not r.ok:
        return out
    S = r.S
    d = r.ctx.get("draw")
    out.update({
        "t": r.t, "mat": r.mat.id,
        "meas": {"area": r.meas.area, "cut": r.meas.cut, "w": r.meas.minRect["w"], "h": r.meas.minRect["h"],
                 "holes": len(r.meas.holes), "pairs": len(r.meas.pairs)},
        "strips": {"blank": _layout(r.strips.blank.best), "blankSingle": _layout(r.strips.blank.single),
                   "blankDouble": _layout(r.strips.blank.get("double")), "prog": _layout(r.strips.prog.best)},
        "S": {"L": S.L, "W": S.W, "area": S.area, "cut": S.cut, "nHoles": S.nHoles, "sizes": S.sizes, "flat": S.flat,
              "rollable": S.rollable, "formed": S.formed, "groups": len(S.groups)},
        "stations": [{"op": s.op, "name": s.name, "F": s.F, "note": s.note} for s in r.frc.stations],
        "frc": {"totalKN": r.frc.totalKN, "tonnes": r.frc.tonnes, "press": r.frc.press,
                "brake": [{"bend": b.bend, "V": b.V, "F": b.F} for b in r.frc.brake]},
        "opts": [{"id": o.id, "name": o.name, "ok": o.ok, "why": o.why, "tool": o.tool, "mat": o.mat, "cycle": o.cycle,
                  "setup": o.setup, "util": o.util, "note": o.note, "unit": o.unit(volume)} for o in r.opts.list],
        "rec": {"best": r.rec.best.o.id if r.rec.best else None, "unit": r.rec.best.unit if r.rec.best else None,
                "ranked": [x.o.id for x in r.rec.ranked], "cross": _plain(r.rec.cross)},
        "netMass": r.opts.netMass,
        "draw": None if not d else {
            "D0": d.D0, "Dblank": d.Dblank, "d": d.d, "h": d.h, "H": d.H, "punchR": d.punchR, "dieR": d.dieR,
            "flangeD": d.flangeD, "trimAllow": d.trimAllow, "thin": d.thin, "beta": d.beta, "ldr": d.ldr, "F": d.F,
            "BHF": d.BHF, "pBH": d.pBH, "stages": [{"from": s["from"], "to": s.to, "beta": s.beta} for s in d.stages],
            "holes": [{"loc": h.loc, "d": h.d, "rho": h.rho, "phi": h.phi, "z": h.z} for h in d.holes]},
    })
    return out


def _money(x, cur="USD"):
    sym = {"USD": "$", "EUR": "€"}.get(cur, "")
    if x == 0:
        txt = "0"
    elif abs(x) >= 100:
        txt = f"{x:,.0f}"
    else:
        txt = to_fixed(x, 3 if abs(x) < 1 else 2)
    return f"{sym}{txt}" if sym else f"{txt} {cur}"


def report(res: Result) -> str:
    """Readable text report of one evaluation."""
    r = res.raw
    p = res.part
    lines = [f"Sheet metal feasibility: {p.name}", "=" * (26 + len(p.name))]
    an = p.analysis
    if not r.ok:
        lines.append(f"Verdict: {r.verdict.label} (score {r.verdict.score}/100)")
        for i in r.issues:
            lines.append(f"  [{i.sev}] {i.title}")
            if i.get("detail"):
                lines.append(f"      {i.detail}")
        return "\n".join(lines)
    m, t = r.mat, r.t
    kind = ("deep-drawn shell" if p.is_drawn else f"{len(r.design.bends)} bend(s)" if r.design.bends else "flat blank")
    lines += [f"Material {m['name']}, t = {fmt(t, 2)} mm; {kind}; annual volume {int(res.settings.volume):,}",
              f"Verdict: {r.verdict.label} (score {r.verdict.score}/100)", ""]
    if r.issues:
        lines.append("Findings")
        for sev in SEV_ORDER:
            for i in (x for x in r.issues if x.sev == sev):
                lines.append(f"  [{i.sev}] {i.title}")
                if i.get("detail"):
                    lines.append(f"      {i.detail}")
                for f in i.get("fixes") or []:
                    lines.append(f"      fix: {f.label}" + (f" ({f.note})" if f.get("note") else ""))
                if i.get("src"):
                    lines.append(f"      source: {i.src}")
        lines.append("")
    cur = r.opts.rates.get("currency", "USD")
    b = r.rec.best
    if b:
        lines.append(f"Recommended route at {int(res.settings.volume):,} a year: {b.o.name}, about "
                     f"{_money(b.unit, cur)} a part (tooling {_money(b.o.tool, cur)}, lead time {b.o.lead})")
    lines.append("")
    lines.append(f"{'Route':44s} {'Feasible':>8s} {'Tooling':>10s} {'Unit cost':>10s}")
    for o in sorted(r.opts.list, key=lambda o: (not o.ok, o.unit(res.settings.volume))):
        lines.append(f"{o.name[:44]:44s} {'yes' if o.ok else 'no':>8s} {_money(o.tool, cur):>10s} "
                     f"{_money(o.unit(res.settings.volume), cur):>10s}" + ("" if o.ok else f"   ({'; '.join(o.why)})"))
    if r.rec.cross:
        lines.append("Cheapest route changes at: " + ", ".join(
            f"{int(c.V):,}/yr ({c['from']} -> {c.to})" for c in r.rec.cross))
    sb = r.strips.blank.best
    sp = r.strips.prog.best
    lines += ["", f"Blank nesting: {sb.kind} row at {fmt(sb.deg, 0)}°, pitch {fmt(sb.p, 1)} mm, "
                  f"strip {fmt(sb.W, 1)} mm, utilisation {fmt(sb.util * 100, 1)} %",
              f"Progressive strip: pitch {fmt(sp.p, 1)} mm, width {fmt(sp.W, 1)} mm (with carrier), "
              f"utilisation {fmt(sp.util * 100, 1)} %", "", "Die stations (force in kN)"]
    for k, s in enumerate(r.frc.stations, 1):
        lines.append(f"  {k:2d}. {s.name:44s} {fmt(s.F, 1):>7s}  {s.note}")
    lines.append(f"  Total {fmt(r.frc.totalKN, 0)} kN ({fmt(r.frc.tonnes, 1)} t) -> {r.frc.press} t press")
    if r.frc.brake:
        lines.append("Press brake: " + "; ".join(
            f"bend {b.bend + 1}: V{b.V} die, {fmt(b.tonnes, 1)} t" for b in r.frc.brake))
    d = r.ctx.get("draw")
    if d:
        lines += ["", f"Deep drawing: blank Ø{fmt(d.Dblank, 1)} mm onto Ø{fmt(d.d, 1)} mm, draw ratio {fmt(d.beta, 2)} "
                      f"(LDR {fmt(d.ldr, 2)}), {len(d.stages)} stage(s): "
                      + ", ".join(f"Ø{fmt(s.to, 1)} (β {fmt(s.beta, 2)})" for s in d.stages)]
    return "\n".join(lines)


def materials_table():
    """The material library as a list of plain dicts."""
    return [dict(m) for m in Mt.MATERIALS]
