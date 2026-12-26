import math, sys
import cadquery as cq
from cadquery import exporters

OUT = sys.argv[1]

def arc_mid(c, r, a0, a1):
    am = (a0 + a1) / 2.0
    return (c[0] + r * math.cos(am), c[1] + r * math.sin(am))

def l_profile(wp, A, B, t, R):
    # L cross-section in local 2D (u along base, v up). Corner at origin, outer surfaces at u=0 and v=0.
    c = (R + t, R + t)
    p = (wp.moveTo(A, 0).lineTo(A, t).lineTo(R + t, t)
         .threePointArc(arc_mid(c, R, -math.pi/2, -math.pi), (t, R + t))
         .lineTo(t, B).lineTo(0, B).lineTo(0, R + t)
         .threePointArc(arc_mid(c, R + t, -math.pi, -math.pi/2), (R + t, 0))
         .close())
    return p

def cyl(x, y, z, r, h, d):
    return cq.Solid.makeCylinder(r, h, cq.Vector(x, y, z), cq.Vector(*d))

# 1. L-bracket (mild steel style), t=2, R=2. Issues: hole too near bend, small hole, short flange ok
def l_bracket():
    t, R, A, B, W = 2.0, 2.0, 70.0, 32.0, 40.0
    body = l_profile(cq.Workplane("XZ"), A, B, t, R).extrude(-W).val()  # extrude toward +Y
    # base holes (axis Z)
    for (x, y, r) in [(55, 10, 3.3), (55, 30, 3.3), (13.5, 20, 2.5), (35, 20, 0.75)]:
        body = body.cut(cyl(x, y, -1, r, t + 2, (0, 0, 1)))
    # flange holes (axis X)
    for (y, z, r) in [(12, 22, 2.75), (28, 22, 2.75)]:
        body = body.cut(cyl(-1, y, z, r, t + 2, (1, 0, 0)))
    return body

# 2. Z-bracket with opposite bends, t=1.5, R=1.0
def z_bracket():
    t, R, W = 1.5, 1.0, 30.0
    a1 = 25.0  # lower flange length (outside)
    h = 18.0   # web height (outside to outside)
    a2 = 20.0
    # Build profile as polyline with arcs: lower flange along +u at v in [0,t], bend up, web, bend to +u at top.
    Ri, Ro = R, R + t
    # lower flange: from u=0..(a1 - Ro) bottom outer at v=0; bend1 center at (a1-Ro, Ro)?? use explicit construction
    c1 = (a1 - Ro, Ro)          # bend1 center: lower flange outer bottom v=0 tangent; web outer face at u=a1
    # web: outer face at u=a1 (right), inner face at u=a1-t
    c2 = (a1 - t + Ro, h - Ro)  # bend2 center: web left face (u=a1-t) is outer for bend2; top flange top face at v=h
    wp = cq.Workplane("XZ")
    p = (wp.moveTo(0, 0).lineTo(c1[0], 0)
         .threePointArc(arc_mid(c1, Ro, -math.pi/2, 0), (a1, c1[1]))
         .lineTo(a1, c2[1])
         .threePointArc(arc_mid(c2, Ri, math.pi, math.pi/2), (c2[0], h - t))
         .lineTo(a1 - t + a2, h - t).lineTo(a1 - t + a2, h).lineTo(c2[0], h)
         .threePointArc(arc_mid(c2, Ro, math.pi/2, math.pi), (a1 - t, c2[1]))
         .lineTo(a1 - t, c1[1])
         .threePointArc(arc_mid(c1, Ri, 0, -math.pi/2), (c1[0], t))
         .lineTo(0, t).close())
    body = p.extrude(-W).val()
    for (x, y, r) in [(9, 9, 2.25), (9, 21, 2.25)]:
        body = body.cut(cyl(x, y, -1, r, t + 2, (0, 0, 1)))
    for (x, y, r) in [(a1 - t + a2 - 7, 15, 3.0)]:
        body = body.cut(cyl(x, y, h - t - 1, r, t + 2, (0, 0, 1)))
    return body

# 3. Tray / enclosure: base + 4 flanges, short-side flanges narrower; relief on one end only
def tray():
    t, R = 1.2, 1.2
    L, Wd, H = 160.0, 100.0, 25.0
    Ro = R + t
    base = cq.Workplane("XY").box(L, Wd, t, centered=False).val()
    parts = [base]
    def bend_x(y0, sign, x0, x1):
        # bend along X axis at base edge y=y0 going outward (sign=+1 -> +y), upward
        # quarter annulus: center line at (y0 + sign*0, z=Ro)... base top z=t, bottom z=0
        cy = y0
        wp = cq.Workplane("YZ", origin=(x0, 0, 0))
        # in YZ plane local coords: u=Y, v=Z
        c = (cy, Ro)
        if sign > 0:
            prof = (wp.moveTo(cy, 0).threePointArc(arc_mid(c, Ro, -math.pi/2, 0), (cy + Ro, Ro))
                    .lineTo(cy + R, Ro).threePointArc(arc_mid(c, R, 0, -math.pi/2), (cy, t)).close())
        else:
            prof = (wp.moveTo(cy, 0).threePointArc(arc_mid(c, Ro, -math.pi/2, -math.pi), (cy - Ro, Ro))
                    .lineTo(cy - R, Ro).threePointArc(arc_mid(c, R, -math.pi, -math.pi/2), (cy, t)).close())
        return prof.extrude(x1 - x0).val()
    def bend_y(x0, sign, y0, y1):
        wp = cq.Workplane("XZ", origin=(0, y0, 0))
        c = (x0, Ro)
        if sign > 0:
            prof = (wp.moveTo(x0, 0).threePointArc(arc_mid(c, Ro, -math.pi/2, 0), (x0 + Ro, Ro))
                    .lineTo(x0 + R, Ro).threePointArc(arc_mid(c, R, 0, -math.pi/2), (x0, t)).close())
        else:
            prof = (wp.moveTo(x0, 0).threePointArc(arc_mid(c, Ro, -math.pi/2, -math.pi), (x0 - Ro, Ro))
                    .lineTo(x0 - R, Ro).threePointArc(arc_mid(c, R, -math.pi, -math.pi/2), (x0, t)).close())
        return prof.extrude(-(y1 - y0)).val()
    # long sides (along X), full length
    parts.append(bend_x(Wd, +1, 0, L))
    parts.append(cq.Workplane("XY").box(L, t, H - Ro, centered=False).translate((0, Wd + R, Ro)).val())
    parts.append(bend_x(0, -1, 0, L))
    parts.append(cq.Workplane("XY").box(L, t, H - Ro, centered=False).translate((0, -R - t, Ro)).val())
    # short sides (along Y) narrower by g on each side
    g = 6.0
    parts.append(bend_y(L, +1, g, Wd - g))
    parts.append(cq.Workplane("XY").box(t, Wd - 2 * g, H - Ro, centered=False).translate((L + R, g, Ro)).val())
    parts.append(bend_y(0, -1, g, Wd - g))
    parts.append(cq.Workplane("XY").box(t, Wd - 2 * g, H - Ro, centered=False).translate((-R - t, g, Ro)).val())
    body = parts[0]
    for p in parts[1:]:
        body = body.fuse(p)
    body = body.clean()
    # relief notches at x=L end only (width 1.6 x depth into base 2.5)
    w, d = 1.6, 2.5
    for y in [g - w, Wd - g]:
        body = body.cut(cq.Workplane("XY").box(d, w, t + 2, centered=False).translate((L - d, y, -1)).val())
    # vent holes in base and mounting holes
    for i in range(5):
        body = body.cut(cyl(40 + i * 20, 50, -1, 4.0, t + 2, (0, 0, 1)))
    for (x, y) in [(10, 10), (150, 10), (10, 90), (150, 90)]:
        body = body.cut(cyl(x, y, -1, 1.7, t + 2, (0, 0, 1)))
    # hole in long flange too close to the bend
    body = body.cut(cyl(80, Wd + R - 1, Ro + 2.0, 2.5, t + 2, (0, 1, 0)))
    return body.clean()

# 4. Drawn cup with flange (deep drawing), t=1.0
def cup():
    t = 1.0
    Rw = 25.0   # mid-wall radius
    h = 40.0    # mid height
    rp = 5.0    # punch (bottom) radius, mid
    rd = 5.0    # die radius, mid
    Rf = 40.0   # flange outer radius
    pts_mid = []
    def profile(off):
        # off: +t/2 outer (outside of cup), -t/2 inner
        return off
    # Build closed profile: outer side (bottom outside z=-t/2) then return on inner
    o, i = t/2, -t/2
    wp = cq.Workplane("XZ")
    # Outer surface: bottom at z=-t/2, corner radius rp+t/2 centered (Rw-rp, rp), wall at r=Rw+t/2, die corner radius rd - t/2 centered (Rw+rd, h-rd), flange underside z=h-t/2
    cA = (Rw - rp, rp)
    cB = (Rw + rd, h - rd)
    p = (wp.moveTo(0, -t/2).lineTo(cA[0], -t/2)
         .threePointArc(arc_mid(cA, rp + t/2, -math.pi/2, 0), (Rw + t/2, cA[1]))
         .lineTo(Rw + t/2, cB[1])
         .threePointArc(arc_mid(cB, rd - t/2, math.pi, math.pi/2), (cB[0], h - t/2))
         .lineTo(Rf, h - t/2).lineTo(Rf, h + t/2).lineTo(cB[0], h + t/2)
         .threePointArc(arc_mid(cB, rd + t/2, math.pi/2, math.pi), (Rw - t/2, cB[1]))
         .lineTo(Rw - t/2, cA[1])
         .threePointArc(arc_mid(cA, rp - t/2, 0, -math.pi/2), (cA[0], t/2))
         .lineTo(0, t/2).close())
    body = p.revolve(360, (0, 0, 0), (0, 1, 0)).val()
    # flange mounting holes
    for k in range(4):
        a = math.pi/4 + k * math.pi/2
        body = body.cut(cyl(35 * math.cos(a), 35 * math.sin(a), h - 2, 1.6, 4, (0, 0, 1)))
    return body

# 5. Flat gasket / mounting plate (compound / progressive blanking)
def plate():
    t = 1.5
    body = (cq.Workplane("XY").rect(64, 40).extrude(t).edges("|Z").fillet(4.0).val())
    body = body.translate(cq.Vector(32, 20, 0))
    for (x, y, r) in [(7, 7, 2.2), (57, 7, 2.2), (7, 33, 2.2), (57, 33, 2.2), (32, 20, 9.0)]:
        body = body.cut(cyl(x, y, -1, r, t + 2, (0, 0, 1)))
    # slot near edge (narrow web)
    slot = cq.Workplane("XY").slot2D(14, 4, 0).extrude(t + 2).translate((32, 36.6, -1)).val()
    body = body.cut(slot)
    return body

# 6. U-channel in 6061-T6 style with tight radius and short flanges
def u_channel():
    t, R, W, Lb, H = 2.0, 1.0, 120.0, 40.0, 7.0
    Ro = R + t
    c1 = (Ro, Ro); c2 = (Lb - Ro, Ro)
    wp = cq.Workplane("XZ")
    p = (wp.moveTo(0, H).lineTo(0, Ro)
         .threePointArc(arc_mid(c1, Ro, math.pi, 3*math.pi/2), (Ro, 0))
         .lineTo(Lb - Ro, 0)
         .threePointArc(arc_mid(c2, Ro, -math.pi/2, 0), (Lb, Ro))
         .lineTo(Lb, H).lineTo(Lb - t, H).lineTo(Lb - t, Ro)
         .threePointArc(arc_mid(c2, R, 0, -math.pi/2), (Lb - Ro, t))
         .lineTo(Ro, t)
         .threePointArc(arc_mid(c1, R, 3*math.pi/2, math.pi), (t, Ro))
         .lineTo(t, H).close())
    body = p.extrude(-W).val()
    for k in range(4):
        body = body.cut(cyl(Lb/2, 15 + k * 30, -1, 3.0, t + 2, (0, 0, 1)))
    return body

# 7. Bracket with the four mistakes that designers make most often: an opening beside a bend, an opening beside an
#    edge, a flange that is too short, and a bend that ends in the middle of an edge without a relief
def faulty(H=6.0, slot_z=41.8, near=53.5, relief=False, opening=22.0):
    t, R = 2.0, 2.0
    Ro = R + t
    L, Wd = 96.0, 58.0
    body = cq.Workplane("XY").box(L, Wd, t, centered=False).val()
    # tall flange along the long edge
    c = (Wd, Ro)
    bend = (cq.Workplane("YZ").moveTo(Wd, 0).threePointArc(arc_mid(c, Ro, -math.pi/2, 0), (Wd + Ro, Ro))
            .lineTo(Wd + R, Ro).threePointArc(arc_mid(c, R, 0, -math.pi/2), (Wd, t)).close().extrude(L).val())
    wall = cq.Workplane("XY").box(L, t, 46.0 - Ro, centered=False).translate((0, Wd + R, Ro)).val()
    # short flange in the middle of the short edge, H high outside, with a relief beside it or without one
    y0, y1 = 13.0, 43.0
    c = (L, Ro)
    bend2 = (cq.Workplane("XZ", origin=(0, y0, 0)).moveTo(L, 0).threePointArc(arc_mid(c, Ro, -math.pi/2, 0), (L + Ro, Ro))
             .lineTo(L + R, Ro).threePointArc(arc_mid(c, R, 0, -math.pi/2), (L, t)).close().extrude(-(y1 - y0)).val())
    wall2 = cq.Workplane("XY").box(t, y1 - y0, H - Ro, centered=False).translate((L + R, y0, Ro)).val()
    if relief:
        for y in (y0 - 3.0, y1):
            body = body.cut(cq.Workplane("XY").box(1.3 + 1, 3.0, t + 2, centered=False).translate((L - 1.3, y, -1)).val())
    for q in (bend, wall, bend2, wall2):
        body = body.fuse(q)
    body = body.clean()
    # base: two holes that are fine, a large opening, one hole beside the bend
    for (x, y, r) in [(12, 12, 2.75), (78, 12, 2.75), (46, 27, opening / 2), (78, near, 3.3)]:
        body = body.cut(cyl(x, y, -1, r, t + 2, (0, 0, 1)))
    # tall flange: two holes that are fine, a slot beside the upper edge
    for (x, z, r) in [(14, 30, 3.3), (82, 30, 3.3)]:
        body = body.cut(cyl(x, Wd + R - 1, z, r, t + 2, (0, 1, 0)))
    slot = cq.Workplane("XZ", origin=(48, Wd + R - 1, slot_z)).slot2D(24, 6, 0).extrude(-(t + 2)).val()
    return body.cut(slot)

# the same bracket after the meeting: the four changes are made, and the large opening has grown, which nobody agreed
def faulty_2():
    return faulty(H=8.0, slot_z=39.0, near=50.7, relief=True, opening=24.0)

parts = {
  'faulty': faulty,
  'faulty-2': faulty_2,
  'l-bracket': l_bracket,
  'z-bracket': z_bracket,
  'tray': tray,
  'drawn-cup': cup,
  'flat-plate': plate,
  'u-channel': u_channel,
}
# python tools/make_samples.py FOLDER [name ...]: without names, all of them
for name in sys.argv[2:] or parts:
    shp = parts[name]()
    ok = shp.isValid()
    exporters.export(cq.Workplane().add(shp), f"{OUT}/{name}.step")
    bb = shp.BoundingBox()
    print(name, 'valid' if ok else 'INVALID', 'faces', len(shp.Faces()), 'vol %.1f' % shp.Volume(), 'bb %.1f %.1f %.1f' % (bb.xlen, bb.ylen, bb.zlen))
