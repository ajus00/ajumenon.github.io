"""Process selection, progressive-die station plan, forces and the cost-versus-volume model.

Port of ``app/js/process.js``. Every candidate route (laser, turret, compound die, line
dies, progressive die, transfer die, fine blanking, roll forming, draw dies,
hydroforming) gets a feasibility flag with reasons, a tooling cost, a material cost per
part (from the nesting utilisation and a scrap credit), a cycle cost and a set-up cost.
The unit cost at an annual volume ``V`` is::

    unit(V) = material + cycle + setup / batch + tooling / (V * years)
    batch   = clamp(V / 12, 25, 20 000)        (monthly batches)

The cost figures are planning estimates in the currency of the hourly rates. They rank
routes and show where the cheapest route changes with volume; they are not quotes.
"""
from __future__ import annotations

import math

from . import geom2d as G
from . import materials as Mt
from ._util import Rec, jnum, jround, to_fixed

DEFAULT_RATES = Rec(
    currency="USD", laser=110, turret=85, brake=75, press=120, smallPress=75, transfer=180, deburr=45, roll=150,
    fine=160, hydro=95, years=5, batchMonths=1, scrapCredit=None,
)
"""Machine-hour rates (currency per hour), write-off years and scrap credit."""

MATF = {"steel": 1, "ahss": 1.4, "stainless": 1.3, "aluminium": 1, "copper": 1, "titanium": 1.6}
"""Tooling cost factor by material group (harder or more abrasive sheet needs better tool steel)."""

SCRAP = {"steel": 0.12, "ahss": 0.12, "stainless": 0.35, "aluminium": 0.35, "copper": 0.6, "titanium": 0.2}
"""Scrap value as a fraction of the sheet price."""

PRESS_STD = [10, 16, 25, 40, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000]
"""Standard press sizes in tonnes."""

STDP = [1, 1.5, 2, 2.5, 3, 3.2, 3.5, 4, 4.2, 4.5, 5, 5.5, 6, 6.4, 6.5, 6.6, 7, 8, 8.4, 9, 10, 10.5, 11, 12, 13, 14,
        15, 16, 17, 18, 20, 22, 25, 28, 30, 32, 35, 38, 40, 45, 50]
"""Round punch sizes a turret shop normally stocks (mm)."""


def app_rates(laser=110, brake=75, press=120, years=5):
    """Rates exactly as the web app derives them from its three rate fields."""
    r = Rec(DEFAULT_RATES)
    r.update(laser=laser, turret=laser * 0.77, brake=brake, press=press, smallPress=press * 0.62,
             transfer=press * 1.5, years=years)
    return r


def _ids(bends):
    return ", ".join(jnum(b.id + 1) for b in bends)


def summarise(an, design, meas, ctx):
    """Summary of the part the process model needs: size, holes, bend groups, drawn data."""
    t, mat = ctx.t, ctx.mat
    draw = ctx.get("draw")
    if draw:
        holes = [Rec(id=h.id, type="round", d=h.d, w=h.d, l=h.d, per=math.pi * h.d, loc=h.loc) for h in draw.holes]
    else:
        holes = meas.holes
    bends = design.bends
    fb = meas.minRect
    L, W = max(fb["w"], fb["h"]), min(fb["w"], fb["h"])
    if an.get("bbox"):
        size3 = [an.bbox["max"][i] - an.bbox["min"][i] for i in range(3)]
    else:
        size3 = [L, W, t]
    # bend groups: same direction (up/down) and parallel bend lines
    groups = []
    for b in bends:
        ang = math.atan2(b.dir[1], b.dir[0])
        g = next((g for g in groups if g.dirn == b.direction and abs(math.sin(g.ang - ang)) < 0.2), None)
        if g:
            g.bends.append(b)
        else:
            groups.append(Rec(dirn=b.direction, ang=ang, bends=[b]))
    sizes = list(dict.fromkeys(jround(h.d * 10) / 10 for h in holes if h.type == "round"))
    non_std = sum(1 for h in holes if h.type != "round")
    # roll-formable: all bends parallel and running the full length
    rollable = len(bends) >= 1 and all(abs(math.sin(g.ang - groups[0].ang)) < 0.05 for g in groups)
    if rollable:
        len_along = max(b.length for b in bends)
        rollable = all(b.length > 0.95 * len_along for b in bends) and len_along > 250
    return Rec(t=t, mat=mat, flat=not bends, L=L, W=W, area=meas.area, cut=meas.cut, holes=holes, nHoles=len(holes),
               sizes=sizes, nonStd=non_std, bends=bends, groups=groups, size3=size3, drawn=draw or None,
               rollable=rollable, formed=an.formedFraction > 0.02, hemCount=sum(1 for b in bends if b.angle > 135))


def _depth_of(design, b):
    return len(design.an.chainOf(b.node))


def concave_corners(P):
    """Number of sharp concave corners of an outline (each needs its own notch punch)."""
    c, n = 0, len(P)
    for i in range(n):
        a, b, d = P[(i - 1 + n) % n], P[i], P[(i + 1) % n]
        cr = (b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0])
        l1 = math.hypot(b[0] - a[0], b[1] - a[1])
        l2 = math.hypot(d[0] - b[0], d[1] - b[1])
        if l1 > 0.5 and l2 > 0.5 and cr < -0.3 * l1 * l2:
            c += 1
    return c


def station_plan(S, design, meas, ctx):
    """Progressive-die stations: pierce, notch and trim, then the bend groups from the
    deepest flange outwards, cam piercing, restrike and cut-off. Drawn parts get a
    lanced carrier, the draw stages, restrike, piercing and trimming."""
    st = []
    t, holes = S.t, S.holes
    if S.drawn:
        dr = S.drawn
        st.append(Rec(op="pierce", name="Pilot holes", holes=[]))
        st.append(Rec(op="lance", name="Lance carrier (hourglass relief)"))
        for i, s in enumerate(dr.stages):
            st.append(Rec(op="draw", stage=i, name=(f"Redraw {i} (β {to_fixed(s.beta, 2)})" if i else
                                                     f"First draw (β {to_fixed(s.beta, 2)})")))
        st.append(Rec(op="restrike", name="Restrike radii and flange"))
        ph = [h for h in holes if h.loc != "wall"]
        wh = [h for h in holes if h.loc == "wall"]
        if ph:
            st.append(Rec(op="pierce", name="Pierce holes after drawing", holes=[h.id for h in ph]))
        if wh:
            st.append(Rec(op="cam", name="Cam-pierce side holes", holes=[h.id for h in wh]))
        st.append(Rec(op="cut", name="Trim flange and cut off" if dr.flangeD else "Trim rim and cut off"))
        return st
    pafm_ids = design.get("pafm") or set()
    pafm = [h for h in holes if h.id in pafm_ids]
    normal = [h for h in holes if not any(h is x for x in pafm)]
    # split piercing if holes are crowded (web < 3t + 2 mm between punches in one station)
    crowded = any(p.d < 3 * t + 2 for p in meas.pairs)
    st.append(Rec(op="pierce", name="Pilots and pierce",
                  holes=[h.id for h in (normal[::2] if crowded else normal)]))
    if crowded and len(normal) > 1:
        st.append(Rec(op="pierce", name="Pierce (second set)", holes=[h.id for h in normal[1::2]]))
    conc = concave_corners(meas.shape.outer)
    st.append(Rec(op="trim", name="Notch and trim outline", part=1))
    if conc > 8:
        st.append(Rec(op="trim", name="Trim outline (second step)", part=2))
    if S.groups:
        st.append(Rec(op="idle", name="Idle"))
    order = sorted(S.groups, key=lambda g: -min(_depth_of(design, x) for x in g.bends))
    for g in order:
        ids = [b.id for b in g.bends]
        big = any(b.angle > 95 for b in g.bends)
        if big:
            st.append(Rec(op="form", name=f"Pre-form {g.dirn} ({_ids(g.bends)})", bends=ids, frac=0.5))
        st.append(Rec(op="form", name=f"Form {g.dirn} bend{'s' if len(g.bends) > 1 else ''} {_ids(g.bends)}",
                      bends=ids, frac=1))
        if any(b.angle > 135 for b in g.bends):
            st.append(Rec(op="form", name="Flatten hem", bends=ids, frac=1))
    if pafm:
        st.append(Rec(op="cam", name="Cam-pierce after forming", holes=[h.id for h in pafm]))
    need_restrike = any(Mt.springback(S.mat, t, b.R, b.angle).dAng > 3 or b.R < 0.5 * t for b in S.bends)
    if need_restrike:
        st.append(Rec(op="form", name="Restrike (angle control)"))
    st.append(Rec(op="cut", name="Cut-off and eject"))
    return st


def forces(S, design, meas, stations):
    """Force per station (kN), total press force with 15 % for strippers and springs,
    press size (25 % reserve, next standard size) and press-brake tonnage per bend."""
    m, t = S.mat, S.t

    def hole(hid):
        return next(h for h in S.holes if h.id == hid)

    out = []
    for s in stations:
        F, note = 0.0, ""
        op = s.op
        if op in ("pierce", "cam"):
            L = sum(hole(i).per for i in (s.get("holes") or [])) + (
                2 * math.pi * max(3, 2 * t) if s.name.startswith("Pilot") else 0)
            F = Mt.cut_force(m, t, L) * 1.1
            note = f"{to_fixed(L, 0)} mm cut"
        elif op == "trim":
            L = G.perimeter(meas.shape.outer) * (0.4 if s.get("part") == 2 else 0.6)
            F = Mt.cut_force(m, t, L) * 1.1
            note = f"{to_fixed(L, 0)} mm cut"
        elif op == "cut" and not S.drawn:
            L = min(S.W, 60) + 2 * t
            F = Mt.cut_force(m, t, L) * 1.1
            note = "carrier tabs"
        elif op == "form" and s.get("bends"):
            tot = 0.0
            for bid in s.bends:
                b = next(x for x in S.bends if x.id == bid)
                Wd = b.R + 2 * t + 2 * t
                tot += Mt.bend_force(m, t, b.length, Wd, "wipe") * 1.3
            F = tot * (s.get("frac") or 1)
            note = "wipe form + pad"
        elif op == "draw" and S.drawn:
            g = S.drawn.stages[s.get("stage") or 0]
            F = math.pi * g.to * t * m["Rm"] * max(0.3, g.beta - 0.7) + S.drawn.BHF * (0.5 if s.get("stage") else 1)
            note = "redraw + holder" if s.get("stage") else "draw + blank holder"
        elif op == "lance":
            L = math.pi * S.drawn.Dblank * 0.6
            F = Mt.cut_force(m, t, L)
            note = f"{to_fixed(L, 0)} mm lance"
        elif op == "restrike":
            F = 0.6 * math.pi * S.drawn.d * t * m["Rm"]
            note = "sizing"
        elif op == "cut" and S.drawn:
            L = math.pi * (S.drawn.flangeD or S.drawn.d)
            F = Mt.cut_force(m, t, L) * 1.1
            note = f"{to_fixed(L, 0)} mm trim"
        elif op == "form":
            F = (sum(Mt.bend_force(m, t, b.length, b.R + 4 * t, "wipe") for b in S.bends) or 0) * 1.5
            note = "restrike"
        r = Rec(s)
        r.F = F / 1000
        r.note = note
        out.append(r)
    total = sum(s.F for s in out) * 1.15  # +15 % strippers and springs
    tonnes = total / 9.81
    press = next((p for p in PRESS_STD if p >= tonnes * 1.25), None) or math.ceil(tonnes * 1.25)
    brake = []
    for b in S.bends:
        vd = Mt.pick_v_die(m, t, b.R)
        F = Mt.bend_force(m, t, b.length, vd.V, "v")
        brake.append(Rec(bend=b.id, V=vd.V, F=F / 1000, tonnes=F / 9810, perMeter=F / 9810 / (b.length / 1000)))
    return Rec(stations=out, totalKN=total, tonnes=tonnes, press=press, brake=brake)


class ProcessOption(Rec):
    """One manufacturing route with its costs. ``unit(V)`` is the cost per part at an
    annual volume ``V``; ``piece(V)`` leaves the tooling out."""

    __slots__ = ()

    def piece(self, vol):
        batch = max(25, min(20000, vol / 12))
        return self["mat"] + self["cycle"] + self["setup"] / batch

    def unit(self, vol):
        return self.piece(vol) + self["tool"] / max(1, vol * self["years"])


def process_options(S, design, meas, strips, stations, frc, ctx):
    """Every candidate route with feasibility, reasons, tooling, material, cycle and set-up cost."""
    R = Rec(DEFAULT_RATES)
    R.update(ctx.get("rates") or {})
    m, t = S.mat, S.t
    S100 = max(0.3, math.sqrt(S.L * S.W) / 100)
    fm = MATF.get(m["group"]) or 1
    ft = 1 + 0.12 * max(0, t - 2)
    scrap_credit = R.scrapCredit if R.get("scrapCredit") is not None else (SCRAP.get(m["group"]) or 0.15)
    net_mass = S.area * t * m["rho"] * 1e-9  # kg

    def mat_cost(util):
        gross = net_mass / max(0.05, util)
        return gross * m["price"] - (gross - net_mass) * m["price"] * scrap_credit

    blank_util = strips["blank"].best.util if strips.get("blank") else 0.7
    prog_util = strips["prog"].best.util if strips.get("prog") else 0.6
    sheet_util = min(0.88, blank_util + 0.06)
    v = Mt.laser_speed(m["cutSpeed"], t)
    n_pierce = S.nHoles + 1
    laser_t = S.cut / v + n_pierce * (0.3 + 0.35 * t) + 4
    nb = len(S.bends)
    brake_t = nb * 10 + 8 + 0.004 * math.hypot(S.L, S.W) if nb else 0
    deburr_t = max(8, 0.02 * S.cut)
    hits = sum(1 if h.type == "round" else math.ceil(h.per / 6) for h in S.holes) + math.ceil(
        G.perimeter(meas.shape.outer) / 30)
    turret_t = hits * 0.6 + 6
    n_groups = len(S.groups)
    n_st = len(stations)
    n_ops = sum(1 for s in stations if s.op != "idle")
    pitch = strips["prog"].best.p if strips.get("prog") else S.L
    spm = min(120, max(15, 9000 / (pitch + 50))) * (0.8 if (n_groups or S.drawn) else 1)
    issues = ctx.get("issues") or []
    short_fl = any(i.code == "flange-short" for i in issues)
    specials = sum(1 for d in S.sizes if jround(d * 10) / 10 not in STDP)
    out = []
    years = R.years

    def add(**o):
        out.append(ProcessOption(o, years=years))

    drawn = S.drawn
    max_laser = Mt.laser_max_t(m["cutSpeed"])
    brake_setup = (0.25 + 0.08 * nb) * R.brake if nb else 0
    # 1 laser cutting + press brake
    ok = not drawn and t <= max_laser and S.L <= 3000 and S.W <= 1500
    why = []
    if drawn:
        why.append("drawn shape cannot be made by cutting and bending")
    if t > max_laser:
        why.append(f"over {jnum(max_laser)} mm for this material")
    if short_fl:
        why.append("short flanges need special brake tooling")
    add(id="laser", name="Laser cut + press brake" if nb else "Laser cutting", ok=ok, why=why,
        tool=(3000 if S.formed else 0) + (2500 if short_fl else 0), mat=mat_cost(sheet_util), util=sheet_util,
        cycle=laser_t * R.laser / 3600 + brake_t * R.brake / 3600 + deburr_t * R.deburr / 3600 + (
            12 * R.brake / 3600 if S.formed else 0),
        setup=0.2 * R.laser + brake_setup, times=Rec(laser=laser_t, brake=brake_t, deburr=deburr_t),
        lead="1–2 weeks", note="No hard tooling; best for prototypes and low volumes.")
    # 2 turret punching + press brake
    t_max = 4 if m["group"] == "stainless" else 2 if m["group"] == "titanium" else 6
    min_d = Mt.min_punch_dia(m, t)
    too_small = any((h.d if h.type == "round" else h.w) < max(min_d, 0.8 * t) for h in S.holes)
    ok = not drawn and t <= t_max and not too_small and S.L <= 2500
    why = []
    if drawn:
        why.append("drawn shape")
    if t > t_max:
        why.append(f"over {jnum(t_max)} mm for turret punching")
    if too_small:
        why.append("holes too small to punch")
    add(id="turret", name="Turret punch + press brake" if nb else "Turret punching", ok=ok, why=why,
        tool=specials * 400 + (1800 if S.formed else 0) + (2500 if short_fl else 0), mat=mat_cost(sheet_util * 0.97),
        util=sheet_util * 0.97,
        cycle=turret_t * R.turret / 3600 + brake_t * R.brake / 3600 + deburr_t * 0.6 * R.deburr / 3600,
        setup=0.4 * R.turret + brake_setup, times=Rec(turret=turret_t, brake=brake_t), lead="1–3 weeks",
        note=f"{jnum(hits)} hits per part; louvers and extrusions possible with forming tools.")
    # 3 compound blanking die (+ press brake if bent)
    ok = not drawn and S.L <= 600 and t <= 8
    why = []
    if S.L > 600:
        why.append("blank larger than 600 mm")
    if drawn:
        why.append("drawn shape")
    tool = (4500 + 3500 * S100 + 120 * S.nHoles) * ft * fm + (2500 if short_fl else 0)
    cyc = (60 / 40 + 2) * R.smallPress / 3600 + brake_t * R.brake / 3600
    add(id="compound", name="Compound blanking die + press brake" if nb else "Compound blanking die", ok=ok, why=why,
        tool=tool, mat=mat_cost(blank_util), util=blank_util, cycle=cyc, setup=0.75 * R.smallPress + brake_setup,
        lead="4–8 weeks", note="Blank and pierce in one stroke: flat, accurate, burr on one side.")
    # 4 line dies (blanking die + one form die per bend group)
    if nb:
        ok = not drawn and S.L <= 1200 and t <= 10
        tool = ((4000 + 3000 * S100 + 100 * S.nHoles) + n_groups * (3500 + 2500 * S100)) * ft * fm
        cyc = (1 + n_groups) * 8 * R.smallPress / 3600
        add(id="line", name="Blanking die + form dies (line)", ok=ok, why=[] if ok else ["size or draw"], tool=tool,
            mat=mat_cost(blank_util), util=blank_util, cycle=cyc, setup=(0.5 + 0.5 * n_groups) * R.smallPress,
            lead="6–10 weeks", note=f"{jnum(1 + n_groups)} single-station dies, parts moved by hand or robot.")
    # 5 progressive die
    strip_w = strips["prog"].best.W if strips.get("prog") else S.W
    ok = strip_w <= 500 and pitch <= 400 and t <= 6 and (not drawn or (drawn.d <= 80 and t <= 2.5))
    why = []
    if strip_w > 500:
        why.append("strip wider than 500 mm")
    if t > 6:
        why.append("over 6 mm")
    if drawn and not (drawn.d <= 80 and t <= 2.5):
        why.append("draw too large for a strip")
    tool = (6000 + n_st * (2200 + 3300 * S100)) * ft * fm
    add(id="prog", name="Progressive die", ok=ok, why=why, tool=tool, mat=mat_cost(prog_util), util=prog_util,
        cycle=(60 / spm) * R.press / 3600, setup=1.5 * R.press, spm=spm, stations=n_st, lead="10–16 weeks",
        note=f"{jnum(n_st)} stations at about {jnum(jround(spm))} strokes/min on a {jnum(frc.press)} t press.")
    # 6 transfer die
    ok = t <= 10 and S.L <= 2000
    tool = (12000 + n_ops * (9000 + 9000 * S100)) * ft * fm
    tspm = max(8, min(30, 3000 / (S.L + 50)))
    add(id="transfer", name="Transfer die", ok=ok, why=[] if ok else ["size"], tool=tool,
        mat=mat_cost(blank_util * (0.95 if drawn else 1)), util=blank_util, cycle=(60 / tspm) * R.transfer / 3600,
        setup=2.5 * R.transfer, lead="14–22 weeks",
        note=f"{jnum(n_ops)} operations; suits large or deep-drawn parts the strip cannot carry.")
    # 7 fine blanking (flat parts only)
    if S.flat and not drawn:
        ok = 1 <= t <= 15 and S.L <= 400
        add(id="fine", name="Fine blanking", ok=ok, why=[] if ok else ["thickness or size outside 1–15 mm / 400 mm"],
            tool=((4500 + 3500 * S100 + 120 * S.nHoles) * 1.9) * ft * fm, mat=mat_cost(blank_util * 0.9),
            util=blank_util * 0.9, cycle=(60 / 35) * R.fine / 3600, setup=1.5 * R.fine, lead="10–14 weeks",
            note="Fully sheared, square edges and tight flatness; choose when edges are functional.")
    # 8 roll forming
    if S.rollable:
        length = max(b.length for b in S.bends)
        add(id="roll", name="Roll forming (pre-punched coil)", ok=True, why=[],
            tool=(2 * nb + 4) * 4500 + 8000 + S.nHoles * 150, mat=mat_cost(0.97), util=0.97,
            cycle=(length / 1000 / 15 * 60 + 1.5) * R.roll / 3600, setup=3 * R.roll, lead="12–16 weeks",
            note="Constant profile along the length; holes punched in line.")
    # 9 drawn parts: single-stage draw dies, hydroforming or spinning
    if drawn:
        ns = len(drawn.stages)
        add(id="draw-single", name="Single-stage draw dies (hydraulic press)", ok=True, why=[],
            tool=(5000 + 3000 * S100) * ft * fm + ns * (6000 + 12000 * S100) * ft * fm + (4000 + 2500 * S100) * ft * fm,
            mat=mat_cost(blank_util), util=blank_util, cycle=(ns + 2) * 10 * R.smallPress / 3600,
            setup=(0.5 * (ns + 2)) * R.smallPress, lead="8–12 weeks",
            note=f"Blank, {jnum(ns)} draw die(s), trim/pierce die.")
        ok = drawn.d >= 30
        add(id="hydro", name="Sheet hydroforming / spinning", ok=ok, why=[] if ok else ["too small"],
            tool=(3000 + 4000 * S100) * ft, mat=mat_cost(blank_util * 0.95), util=blank_util * 0.95,
            cycle=90 * R.hydro / 3600, setup=1 * R.hydro, lead="3–6 weeks",
            note="One rigid tool half; slow cycle, good for prototypes and low volume.")
    return Rec(list=out, rates=R, netMass=net_mass)


def volume_grid():
    """Annual volumes from 50 to 1 000 000 on a log scale (the app's cost chart)."""
    vols = []
    e = 1.7
    while e <= 6.0001:
        vols.append(jround(10 ** e))
        e += 0.1
    return vols


def recommend(opts, volume):
    """Feasible routes ranked by unit cost at ``volume``, the cost curves and the
    volumes where the cheapest route changes (crossovers)."""
    ok = [o for o in opts.list if o.ok]
    ranked = sorted((Rec(o=o, unit=o.unit(volume)) for o in ok), key=lambda r: r.unit)
    best = ranked[0] if ranked else None
    vols = volume_grid()
    curves = [Rec(id=o.id, name=o.name, pts=[[V, o.unit(V)] for V in vols]) for o in ok]
    best_at = []
    for V in vols:
        b = None
        for o in ok:
            u = o.unit(V)
            if b is None or u < b[1]:
                b = (o.id, u)
        best_at.append(b[0] if b else None)
    cross = [Rec(V=vols[i], **{"from": best_at[i - 1]}, to=best_at[i]) for i in range(1, len(vols))
             if best_at[i] != best_at[i - 1]]
    return Rec(ranked=ranked, best=best, curves=curves, cross=cross, vols=vols)
