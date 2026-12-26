"""Draws the parts r01 to r24: each one breaks a rule on purpose, by a known amount, so that tests/js/rules.mjs can compare
what the engine measures with what was drawn. In r23 and r24 the order of the stations matters. Needs CadQuery (pip install cadquery); the STEP files are in tests/parts.

    python tests/make_rule_parts.py [r05 r06]
"""
import math
import sys
from pathlib import Path

import cadquery as cq
from cadquery import exporters

OUT = Path(__file__).parent / "parts"
V = cq.Vector


def profile(segs, t, origin=(0, 0, 0)):
    """Closed section of a bent strip in the XZ plane. A number is a straight length, (R, angle) a bend with the inside
    radius R, + up and - down. The path is the lower face and starts at the origin along +X."""
    x = y = a = 0.0
    n = lambda a: (-math.sin(a), math.cos(a))
    low, up = [("p", x, y)], [("p", 0.0, t)]
    for s in segs:
        if isinstance(s, tuple):
            R, th = s[0], math.radians(s[1])
            k = 1 if th > 0 else -1                                  # the inside of the bend is above or below
            d = R + t if k > 0 else R
            c = (x + k * n(a)[0] * d, y + k * n(a)[1] * d)
            pt = lambda r, b: (c[0] - k * n(b)[0] * r, c[1] - k * n(b)[1] * r)
            rl, ru = (R + t, R) if k > 0 else (R, R + t)
            m, e = a + th / 2, a + th
            low.append(("a", pt(rl, m), pt(rl, e)))
            up.append(("a", pt(ru, m), pt(ru, e)))
            a, (x, y) = e, pt(rl, e)
        else:
            x, y = x + math.cos(a) * s, y + math.sin(a) * s
            low.append(("p", x, y))
            up.append(("p", x + n(a)[0] * t, y + n(a)[1] * t))
    end = lambda q: (q[1], q[2]) if q[0] == "p" else q[2]
    w = cq.Workplane("XZ", origin=origin).moveTo(*end(low[0]))
    for q in low[1:]:
        w = w.lineTo(*end(q)) if q[0] == "p" else w.threePointArc(q[1], q[2])
    w = w.lineTo(*end(up[-1]))
    for q, p in zip(up[:0:-1], up[-2::-1]):
        w = w.lineTo(*end(p)) if q[0] == "p" else w.threePointArc(q[1], end(p))
    return w.close()


strip = lambda segs, t, width, origin=(0, 0, 0): profile(segs, t, origin).extrude(-width).val()      # width along +Y
box = lambda x, y, z, a, b, c: cq.Solid.makeBox(a, b, c, V(x, y, z))
cyl = lambda x, y, z, d, h, axis=(0, 0, 1): cq.Solid.makeCylinder(d / 2, h, V(x, y, z), V(*axis))
hole = lambda body, x, y, d: body.cut(cyl(x, y, -50, d, 100))
turn = lambda body, deg: body.rotate(V(0, 0, 0), V(0, 0, 1), deg)


def quarter(cx, cy, z0, z1, R, t, sx, sy):
    """A quarter of a round corner with a vertical axis."""
    ring = cyl(cx, cy, z0, 2 * (R + t), z1 - z0).cut(cyl(cx, cy, z0, 2 * R, z1 - z0))
    return ring.intersect(box(cx if sx > 0 else cx - 50, cy if sy > 0 else cy - 50, z0, 50, 50, z1 - z0))


def r01_odd_thickness():
    return strip([40, (1.5, 90), 25], 1.35, 30)


def r02_three_radii():
    """2 mm sheet with R 0.6 (0.3 t), R 2 and R 25 (12.5 t)."""
    return strip([30, (0.6, 90), 30, (2, -90), 40, (25, 45), 30], 2.0, 40)


def r03_short_hem():
    """1 mm sheet, a hem with a 1 mm gap and 1.5 mm straight lip: 1.5 + 0.5 + 1 = 3 mm deep outside."""
    return strip([15.0, (1.5, -90), 50.0, (0.5, -180), 1.5], 1.0, 80)


def r04_deep_channel():
    """17 mm between two bends of R 1.5: 20 mm wide inside. Legs 42 + 1.5 + 1.5 = 45 mm high outside."""
    return strip([42, (1.5, 90), 17, (1.5, 90), 42], 1.5, 60)


def r05_narrow_relief():
    """2 mm sheet, a flange with reliefs 0.8 mm wide that end 0.3 mm past the bend, and a slot 1.2 mm wide."""
    t, R, x0 = 2.0, 2.0, 50.0
    b = strip([x0, (R, 90), 20], t, 80)
    b = b.cut(box(x0, -1, -1, 50, 21, 60)).cut(box(x0, 60, -1, 50, 21, 60))
    b = b.fuse(box(x0 - 1e-9, 0, 0, 6, 20, t)).fuse(box(x0 - 1e-9, 60, 0, 6, 20, t))
    b = b.cut(box(x0 - 0.3, 19.2, -1, 60, 0.8, 10)).cut(box(x0 - 0.3, 60, -1, 60, 0.8, 10))
    return b.cut(box(-1, 30, -1, 16, 1.2, 5))


def r06_flat_overlap(t=1.5, R=1.5):
    """Two walls with tabs that are far apart in the finished part and share 11 x 10 mm of the flat pattern."""
    a = strip([57, (R, 90), 27], t, 58)                                                                # base and wall A
    ta = quarter(57, 58, 10, 30, R, t, 1, 1).fuse(box(40, 58 + R, 10, 17, t, 20))                      # its tab, inwards
    w = turn(strip([10, (R, 90), 27], t, 30), 90).translate(V(30, 48, 0))                              # wall B
    y0 = 58 + 2 * R + t
    tb = quarter(30, y0, 10, 30, R, t, 1, -1).fuse(box(30 + R, y0, 10, t, 45, 20))                     # its tab, outwards
    return a.fuse(ta).fuse(w).fuse(tb)


def collar(b, t, x, y, ri, ro, H, re, rf):
    """A collar of the inside and outside radius ri and ro, H high in total, with the radii re inside and rf at its foot."""
    k = math.sin(math.pi / 4)
    p = (cq.Workplane("XZ", origin=(x, y, 0)).moveTo(ro + 1.2, 0).lineTo(ri + re, 0)
         .threePointArc((ri + re * (1 - k), re * (1 - k)), (ri, re)).lineTo(ri, H).lineTo(ro, H).lineTo(ro, t + rf)
         .threePointArc((ro + rf * (1 - k), t + rf * (1 - k)), (ro + rf, t)).lineTo(ro + 1.2, t).close())
    return hole(b, x, y, 2 * (ri + re)).fuse(p.revolve(360, (0, 0, 0), (0, 1, 0)).val())


def r07_thin_collar(t=1.5):
    """A collar of 5 mm inside and 6.2 mm outside: a wall of 0.6 mm, 0.4 t."""
    return collar(box(0, 0, 0, 60, 40, t), t, 30, 20, 2.5, 3.1, 2.7, 0.8, 0.3)


def emboss(b, t, cx, cy, h, r, wall=60.0):
    """A round emboss h deep with the radius r on both sides. Returns its outer radius too, with 4 mm of flat sheet."""
    a = math.radians(wall)
    L = (h - (2 * r + t) * (1 - math.cos(a))) / math.sin(a)
    ring = profile([8.0, (r, -wall), L, (r, wall), 4.0], t, (cx, cy, h)).revolve(360, (0, 0, 0), (0, 1, 0)).val()
    ro = ring.BoundingBox().xmax - cx
    return b.cut(cyl(cx, cy, -1, 2 * ro - 2, h + 10)).fuse(ring), ro


def r08_deep_emboss(t=1.0):
    """A round emboss 5 mm deep in 1 mm sheet, 2.3 mm from a hole."""
    b, ro = emboss(box(0, 0, 0, 90, 50, t), t, 45, 25, 5.0, 2.0)
    return hole(b, 45 + ro + 0.5, 25, 4.5)


def louvre(b, t, ri, x0, y0, L):
    """A louvre of the inside height ri; the open side is at y0."""
    k = math.sin(math.pi / 4)

    def shell(r):
        q = (cq.Workplane("YZ", origin=(x0, y0, 0)).moveTo(0, 0).lineTo(r, 0).threePointArc((r * k, r * k), (0, r)).close()
             .extrude(L).val())
        e = cq.Solid.makeSphere(r, V(0, 0, 0), V(0, 0, 1), 0, 90, 360).intersect(box(-r, 0, 0, 2 * r, r, r))
        return q.fuse(e.translate(V(x0, y0, 0))).fuse(e.translate(V(x0 + L, y0, 0)))

    return b.cut(shell(ri + t)).fuse(shell(ri + t).cut(shell(ri)))


def r09_high_louvre():
    """A louvre 6 mm high in 1 mm sheet."""
    return louvre(box(0, 0, 0, 120, 60, 1.0), 1.0, 6.0, 20, 20, 34)


def r10_narrow_tab(t=1.5, R=1.5, w=3.0, H=15.0):
    """A lanced tab 3 mm wide, 2 t."""
    x0, y0 = 30.0, 18.0
    b = box(0, 0, 0, 60, 40, t).cut(box(x0, y0, -1, math.pi / 2 * (R + 0.42 * t) + H - R - t, w, 5))
    return b.fuse(strip([(R, 90), H - R - t], t, w, (x0, y0, 0)))


def r11_cup_side_hole(d=60.0, t=1.0, h=20.0, r=5.0, fl=84.0):
    """A flanged cup for one draw, with a hole of 5 mm in the wall, on the seam of the round face."""
    p = profile([d / 2 - r, (r, 90), h - 2 * r - t, (r, -90), fl / 2 - d / 2 - r - t], t)
    return p.revolve(360, (0, 0, 0), (0, 1, 0)).val().cut(cyl(0, 0, h / 2 + 0.5, 5.0, 60, (1, 0, 0)))


def r12_milled_pocket():
    """3 mm plate with a pocket 1 mm deep: 2 mm are left."""
    return box(0, 0, 0, 100, 60, 3).cut(box(30, 20, 2, 30, 20, 5))


def r13_closed_corners(t=1.5, R=1.5, L=60.0, H=25.0):
    """A box whose four walls touch in the corners."""
    tray = lambda a, z, r: (cq.Workplane("XY", origin=(0, 0, z)).box(a, a, H, centered=(True, True, False)).faces("<Z")
                            .edges().fillet(r))
    return tray(L, 0, R + t).cut(tray(L - 2 * t, t, R)).val()


def r15_small_hole(t=2.0):
    """2 mm sheet with a hole of 1.2 mm and two of 8 mm, 20 mm apart."""
    b = box(0, 0, 0, 80, 40, t)
    for x, d in [(15, 1.2), (40, 8.0), (60, 8.0)]:
        b = hole(b, x, 20, d)
    return b


def r16_rib_in_bend(t=2.0, R=3.0, ro=6.0, a=12.0, W=50.0):
    """A bracket with a stiffening rib pressed into the bend: a shape the app does not know."""
    x0, d = 50 + R + t, V(1, 0, 1).normalized()
    c = lambda r: cq.Solid.makeCylinder(r, 200, V(x0 - t - a, W / 2, 0) - d * 80, d)
    b = strip([50, (R, 90), 45], t, W).fuse(c(ro).intersect(box(0, 0, 0, x0, W, 200)))
    return b.cut(c(ro - t).intersect(box(-100, 0, -100, 300, W, 300)))


def r17_square_tube(t=2.0, a=40.0, R=3.0, L=80.0):
    tube = lambda s, r: cq.Workplane("XY").rect(s, s).extrude(L).edges("|Z").fillet(r)
    return tube(a, R + t).cut(tube(a - 2 * t, R)).val()


def r18_round_tube():
    """50 mm outside, 2 mm wall, 80 mm long."""
    return cyl(0, 0, 0, 50, 80).cut(cyl(0, 0, -1, 46, 82))


def r19_slit_tube():
    """The same with a slit of 4 mm."""
    return r18_round_tube().cut(box(0, -2, -1, 50, 4, 82))


def r20_conical_bend(t=1.5, L=60.0):
    """A bracket whose radius grows from 3 to 12 mm along the bend."""
    k = math.sin(math.pi / 4)

    def section(R, y):
        c, o = (50 - R - t, R + t), R + t
        return (cq.Workplane("XZ", origin=(0, y, 0)).moveTo(0, 0).lineTo(c[0], 0)
                .threePointArc((c[0] + o * k, c[1] - o * k), (50, c[1])).lineTo(50, 40).lineTo(50 - t, 40).lineTo(50 - t, c[1])
                .threePointArc((c[0] + R * k, c[1] - R * k), (c[0], t)).lineTo(0, t).close().val())

    return cq.Solid.makeLoft([section(3.0, 0), section(12.0, L)], True)


def r21_two_plates():
    """Two plates held apart by a round spacer, saved as one body."""
    return box(0, 0, 0, 80, 40, 2).fuse(box(0, 0, 12, 80, 40, 2)).fuse(cyl(40, 20, 1, 12, 12))


def r22_louvre_at_bend(t=1.0, R=1.5):
    """A louvre 3 mm high. Its open side is 2 mm from the edge, and its hollow ends 3.5 mm before the bend."""
    return louvre(strip([80, (R, 90), 20], t, 50), t, 3.0, 40, 2, 80 - 2.5 - 4 - 40)


def r23_emboss_by_bend(t=1.5, R=1.5):
    """A channel with an emboss 7.5 mm from one bend and a hole 4 mm from the emboss, and a countersunk hole 4.6 mm from
    the other bend. Beside a bend the emboss is pressed after it, and then the hole cannot wait for the emboss."""
    b = strip([15, (R, 90), 60, (R, 90), 15], t, 60).rotate(V(0, 0, 0), V(0, 1, 0), 90)
    q = b.BoundingBox()
    b, ro = emboss(b.translate(V(-(q.xmin + q.xmax) / 2, 0, -q.zmin)), t, -9, 30, 4.0, 2.25)
    b, k = hole(b, -9 + (ro - 4) + 4 + 2.75, 30, 5.5), 0.8
    return hole(b, 21.9, 46, 5.4).cut(cq.Solid.makeCone(2.7, 2.7 + k, k, V(21.9, 46, t - k)))


def r24_hole_by_collar(t=3.0):
    """3 mm sheet, a collar of 8 mm inside and 6 mm high in total, with a hole 7.5 mm beside it."""
    return hole(collar(box(0, 0, 0, 80, 40, t), t, 25, 20, 4.0, 5.5, 6.0, 1.5, 0.5), 25 + 5.5 + 0.5 + 7.5 + 5, 20, 10)


PARTS = {k.replace("_", "-"): f for k, f in list(globals().items()) if k[0] == "r" and k[1:3].isdigit()}

if __name__ == "__main__":
    for name, draw in PARTS.items():
        if len(sys.argv) > 1 and name[:3] not in sys.argv[1:]:
            continue
        body = draw().clean()
        assert body.isValid() and len(body.Solids()) == 1, name
        exporters.export(cq.Workplane().add(body), str(OUT / f"{name}.step"))
        q = body.BoundingBox()
        print(f"{name:22s} {len(body.Faces()):3d} faces  {q.xlen:.1f} x {q.ylen:.1f} x {q.zlen:.1f} mm")
