"""The reader in plain Python: STEP file in, thickness, bends and flat pattern out.

This is the readable twin of the first half of the app's engine, for learning and for use without Node.js. It handles
flat and bent parts and finds the walls of a round cup. Threaded collars, embosses, half shears, louvres, lanced tabs,
drawn pans and models with rounded or chamfered edges are read by the app's engine alone: use
:func:`~sheetmetal_checker.engine.check` for them, and for every answer about making the part.

>>> from sheetmetal_checker import load_part
>>> part = load_part("samples/tray.step")
>>> part
<Part 'tray': t = 1.20 mm, 4 bend(s), 44 faces>
>>> round(part.flat.area)
28134
"""
from __future__ import annotations

import os

from ._util import fmt
from .mesh import mesh_faces, tessellate
from .recognition import analyze_body
from .step import load_step


class Part:
    """A STEP model with one body meshed and recognised as sheet metal."""

    def __init__(self, text: str, name: str = "part", body: int | None = None, k_factor: float | None = None):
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
        self.analysis = analyze_body(self.body.brep, mesh_faces=mesh_faces(self.mesh) if self.mesh else None,
                                     k_factor=k_factor)

    @classmethod
    def from_file(cls, path: str | os.PathLike, **kw) -> "Part":
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            text = fh.read()
        return cls(text, name=os.path.splitext(os.path.basename(str(path)))[0], **kw)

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

    @property
    def flat(self):
        """The flat pattern: ``outer`` and ``inner`` loops, ``area``, ``cutLength``, ``minRect``."""
        return self.analysis.get("flat")

    def check(self, material="dc01", volume: float = 20000, **options):
        """The whole check of this body: see :func:`~sheetmetal_checker.engine.check`."""
        from .engine import check
        return check(self, material, volume, **options)

    def __repr__(self):
        kind = "drawn" if self.is_drawn else f"{len(self.bends)} bend(s)" if self.is_sheet else "not sheet metal"
        return f"<Part {self.name!r}: t = {fmt(self.thickness, 2)} mm, {kind}, {len(self.analysis.faces)} faces>"


def load_part(source: str | os.PathLike, body: int | None = None, k_factor: float | None = None) -> Part:
    """Read a STEP file (path) or STEP text and recognise its largest body."""
    if "ISO-10303-21" in str(source)[:200]:
        return Part(str(source), body=body, k_factor=k_factor)
    return Part.from_file(source, body=body, k_factor=k_factor)
