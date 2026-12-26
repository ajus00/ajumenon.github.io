"""Draws pairs of versions for tests/js/versions.mjs and rework.mjs: a bracket with an emboss (e…), a cup (c…), a small clip
(k…) and a plate with a milled pocket (m…), each as it was first and with one change. Needs CadQuery (pip install cadquery); the STEP files are in tests/parts/versions.

    python tests/make_version_parts.py [e c k m]
"""
import sys

import cadquery as cq
from cadquery import exporters

from make_rule_parts import OUT, V, box, emboss, hole, profile, r12_milled_pocket, strip, turn


def bracket(emboss_at=36, pilot=6.5, second=0, t=1.5, R=2.0):
    """Base 70 x 60 mm with an emboss and two holes that line up the strip, one flange, or a second one at the other end."""
    b = strip([70, (R, 90), 25], t, 60)
    if second:
        b = b.fuse(turn(strip([0.0001, (R, 90), second], t, 60), 180).translate(V(0, 60, 0)))
    b, _ = emboss(b, t, emboss_at, 30, 3.0, 2.0)
    b = hole(b, 9, 10, 6.5)
    return hole(b, 60, 50, pilot) if pilot else b


def cup(h=15.0, d=8.0, t=1.0, r=4.0, D=40.0, flange=62.0):
    """Round cup, inside Ø41, h mm deep, with a hole in the middle of its bottom."""
    ring = profile([D / 2 - r, (r, 90), h - 2 * r - t, (r, -90), flange / 2 - D / 2 - r - t], t)
    return hole(ring.revolve(360, (0, 0, 0), (0, 1, 0)).val(), 0, 0, d)


def clip(x=6.0):
    """Angle of 1 mm sheet, 14 mm wide, so small that two lie in one pitch."""
    return hole(strip([14, (1.0, 90), 10], 1.0, 14), x, 7, 4.2)


PARTS = {
    "e0": lambda: bracket(),
    "e1-emboss-moved": lambda: bracket(emboss_at=41),
    "e2-second-flange": lambda: bracket(second=18),
    "e3-pilot-hole-gone": lambda: bracket(pilot=0),
    "e4-pilot-hole-larger": lambda: bracket(pilot=8),
    "c0": lambda: cup(),
    "c1-larger-hole": lambda: cup(d=12),
    "c2-deeper": lambda: cup(h=18),
    "k0": lambda: clip(),
    "k1-hole-moved": lambda: clip(x=7),
    "m0-milled-pocket": r12_milled_pocket,
    "m1-no-pocket": lambda: box(0, 0, 0, 100, 60, 3),
    "m2-pocket-moved-deeper": lambda: box(0, 0, 0, 100, 60, 3).cut(box(33, 20, 1.5, 30, 20, 5)),
    "m3-rounded-edges": lambda: cq.Workplane(box(0, 0, 0, 100, 60, 3)).edges("|X or |Y").fillet(0.4).val(),
}

if __name__ == "__main__":
    for name, draw in PARTS.items():
        if len(sys.argv) > 1 and name[0] not in sys.argv[1:]:
            continue
        body = draw().clean()
        assert body.isValid() and len(body.Solids()) == 1, name
        exporters.export(cq.Workplane().add(body), str(OUT / "versions" / f"{name}.step"))
        q = body.BoundingBox()
        print(f"{name:22s} {len(body.Faces()):3d} faces  {q.xlen:.1f} x {q.ylen:.1f} x {q.zlen:.1f} mm")
