"""Material data and forming physics.

Material values are typical handbook values; replace them with mill-certificate data
for real decisions. Units: MPa, GPa (E), mm, kg/m3, USD/kg.
Port of ``app/js/materials.js``.

Keys of a material record:

========  ==============================================================
``E``     Young's modulus, GPa            ``nu``  Poisson's ratio
``Rp``    yield strength Rp0.2, MPa       ``Rm``  tensile strength, MPa
``A``     elongation at fracture (-)      ``n``   strain-hardening exponent
``r``     Lankford r-values at 0/45/90 deg to rolling
``RA``    reduction of area in a tensile test, %
``rho``   density, kg/m3                  ``price`` USD/kg
``m``     strain-rate sensitivity         ``shear`` shear/tensile strength ratio
``air``   air-bend radius as a fraction of the V-die opening
``rmin``  bend table [[t_max, Rmin/t], ...]
``flc0``  plane-strain forming limit (true strain) where measured data exist
========  ==============================================================
"""
from __future__ import annotations

import math

from ._util import Rec

MATERIALS = [
    Rec(id="dc01", short="DC01", name="DC01 cold-rolled mild steel", group="steel", E=210, nu=0.3, Rp=210, Rm=330, A=0.33, n=0.18, r=[1.4, 1.0, 1.6], RA=65, rho=7850, price=0.95, m=0.012, shear=0.78, air=0.16, rmin=[[3, 0], [6, 0.5], [99, 1]], cutSpeed="ms", clear=0.07),
    Rec(id="dc04", short="DC04", name="DC04 deep-drawing steel", group="steel", E=210, nu=0.3, Rp=170, Rm=310, A=0.40, n=0.21, r=[1.8, 1.4, 2.1], RA=70, rho=7850, price=1.0, m=0.013, shear=0.78, air=0.15, rmin=[[3, 0], [6, 0.5], [99, 1]], cutSpeed="ms", clear=0.06),
    Rec(id="dc06", short="DC06", name="DC06 IF extra-deep-drawing steel", group="steel", E=210, nu=0.3, Rp=140, Rm=290, A=0.44, n=0.23, r=[2.0, 1.7, 2.5], RA=72, rho=7850, price=1.08, m=0.014, shear=0.78, air=0.15, rmin=[[3, 0], [6, 0.5], [99, 1]], cutSpeed="ms", clear=0.06),
    Rec(id="dx51", short="DX51D", name="DX51D+Z galvanised steel", group="steel", E=210, nu=0.3, Rp=250, Rm=340, A=0.26, n=0.17, r=[1.0, 1.0, 1.3], RA=60, rho=7850, price=1.1, m=0.012, shear=0.78, air=0.16, rmin=[[3, 0.5], [6, 1], [99, 1.5]], cutSpeed="ms", clear=0.07),
    Rec(id="s355mc", short="S355MC", name="S355MC high-strength low-alloy steel", group="steel", E=210, nu=0.3, Rp=380, Rm=480, A=0.22, n=0.14, r=[0.9, 1.0, 1.0], RA=55, rho=7850, price=0.98, m=0.010, shear=0.78, air=0.18, rmin=[[3, 0.5], [6, 1], [99, 1.5]], cutSpeed="ms", clear=0.08),
    Rec(id="dp600", short="DP600", name="DP600 dual-phase steel", group="ahss", E=210, nu=0.3, Rp=380, Rm=620, A=0.20, n=0.16, r=[0.8, 0.9, 1.0], RA=45, rho=7850, price=1.25, m=0.009, shear=0.75, air=0.20, rmin=[[3, 1], [6, 1.5], [99, 2]], cutSpeed="ms", clear=0.11, flc0=0.25),
    Rec(id="ss304", short="304 stainless", name="1.4301 / 304 stainless (annealed)", group="stainless", E=195, nu=0.29, Rp=290, Rm=620, A=0.50, n=0.40, r=[1.0, 1.1, 0.9], RA=65, rho=7900, price=3.2, m=0.010, shear=0.80, air=0.21, rmin=[[3, 0.5], [6, 1], [99, 1.5]], cutSpeed="ss", clear=0.09, flc0=0.40),
    Rec(id="ss430", short="430 stainless", name="1.4016 / 430 ferritic stainless", group="stainless", E=200, nu=0.29, Rp=280, Rm=480, A=0.25, n=0.20, r=[1.2, 1.0, 1.5], RA=60, rho=7700, price=2.2, m=0.010, shear=0.80, air=0.18, rmin=[[3, 0.5], [6, 1], [99, 1.5]], cutSpeed="ss", clear=0.08),
    Rec(id="al5052", short="5052-H32", name="EN AW-5052-H32 aluminium", group="aluminium", E=70, nu=0.33, Rp=195, Rm=230, A=0.12, n=0.11, r=[0.6, 0.7, 0.8], RA=40, rho=2680, price=4.0, m=0.002, shear=0.62, air=0.14, rmin=[[1.6, 0.5], [3.2, 1], [6.4, 1.5], [99, 2]], cutSpeed="al", clear=0.05, flc0=0.20),
    Rec(id="al5754", short="5754-O", name="EN AW-5754-O aluminium", group="aluminium", E=70, nu=0.33, Rp=100, Rm=220, A=0.22, n=0.28, r=[0.7, 0.75, 0.8], RA=55, rho=2670, price=4.2, m=0.001, shear=0.62, air=0.13, rmin=[[3, 0.5], [6, 1], [99, 1.5]], cutSpeed="al", clear=0.05, flc0=0.25),
    Rec(id="al6061t6", short="6061-T6", name="EN AW-6061-T6 aluminium", group="aluminium", E=69, nu=0.33, Rp=276, Rm=310, A=0.10, n=0.06, r=[0.6, 0.6, 0.7], RA=35, rho=2700, price=4.5, m=0.002, shear=0.65, air=0.16, rmin=[[1, 1], [1.6, 1.5], [3.2, 2.5], [6.4, 3.5], [99, 4.5]], cutSpeed="al", clear=0.06, flc0=0.12),
    Rec(id="cu", short="Cu-ETP", name="Cu-ETP copper, half hard (R240)", group="copper", E=117, nu=0.34, Rp=200, Rm=260, A=0.15, n=0.20, r=[0.9, 0.9, 0.9], RA=60, rho=8940, price=10.5, m=0.005, shear=0.70, air=0.14, rmin=[[3, 0.5], [6, 1], [99, 1.5]], cutSpeed="cu", clear=0.05, flc0=0.25),
    Rec(id="brass", short="CuZn37", name="CuZn37 brass, half hard (R350)", group="copper", E=110, nu=0.34, Rp=250, Rm=370, A=0.25, n=0.35, r=[0.9, 0.95, 1.0], RA=55, rho=8440, price=8.0, m=0.006, shear=0.70, air=0.15, rmin=[[3, 0.5], [6, 1], [99, 1.5]], cutSpeed="cu", clear=0.06, flc0=0.30),
    Rec(id="ti2", short="Ti grade 2", name="Titanium grade 2", group="titanium", E=105, nu=0.34, Rp=345, Rm=445, A=0.25, n=0.15, r=[3.0, 3.5, 4.0], RA=45, rho=4510, price=32, m=0.015, shear=0.70, air=0.22, rmin=[[1.6, 2], [3.2, 2.5], [99, 3]], cutSpeed="ti", clear=0.08, flc0=0.22),
]


def by_id(mid):
    """Material record by id (``'dc01'``, ``'al5754'``, ...); falls back to DC01.

    A dict with the same keys as a built-in record is used as it is, so your own material
    data can be passed wherever a material id is accepted, for example
    ``dict(by_id("dc01"), id="my-dc01", Rp=230, Rm=350)``.
    """
    if isinstance(mid, dict):
        return mid if isinstance(mid, Rec) else Rec(mid)
    for m in MATERIALS:
        if m.id == mid:
            return m
    return MATERIALS[0]


# ---- anisotropy ----
def anisotropy(m):
    """Normal anisotropy r-bar = (r0 + 2 r45 + r90)/4 and planar anisotropy dr = (r0 + r90 - 2 r45)/2."""
    r0, r45, r90 = m["r"]
    return Rec(rbar=(r0 + 2 * r45 + r90) / 4, dr=(r0 + r90 - 2 * r45) / 2)


# ---- flow curve (Swift, calibrated to Rp, Rm and n) ----
class FlowModel(Rec):
    def sigma(self, eps, rate=0.001):
        """Flow stress (MPa) at true plastic strain ``eps`` and strain rate ``rate`` (1/s)."""
        return self.K * (self.e0 + max(0.0, eps)) ** self.n * (max(rate, 1e-6) / 0.001) ** self.m


def flow_model(m):
    """Swift law sigma = K (e0 + eps)^n (rate/0.001)^m.

    K comes from Rm and n through the Hollomon necking condition (uniform strain = n),
    and the pre-strain e0 makes the curve start at the yield strength Rp.
    """
    K = m["Rm"] * (math.e / m["n"]) ** m["n"]
    e0 = (m["Rp"] / K) ** (1 / m["n"])
    return FlowModel(K=K, e0=e0, n=m["n"], m=m.get("m") or 0, uniform=m["n"])


# ---- forming limit curve ----
def flc0(m, t):
    """Plane-strain forming limit FLC0 (engineering major strain).

    Measured value where the material record has one (scaled +15 % per 2 mm above 1 mm),
    otherwise Keeler-Brazier (NADDRG): FLC0 % = (23.3 + 14.13 t) n / 0.21, t capped at 3 mm.
    """
    if m.get("flc0"):
        return m["flc0"] * (1 + 0.15 * min(max(t - 1, 0), 2) / 2)
    v = (23.3 + 14.13 * min(t, 3)) * min(m["n"], 0.27) / 0.21
    return min(v, 60) / 100


class FLC(Rec):
    def at(self, e2):
        """Limit major true strain at minor true strain ``e2``."""
        if e2 <= 0:
            return self.e10 - e2
        e2eng = math.exp(e2) - 1
        e1eng = self.F0 + 0.6 * e2eng if e2eng <= 0.2 else self.F0 + 0.12 + 0.2 * (e2eng - 0.2)
        return math.log(1 + e1eng)


def flc_curve(m, t):
    """Forming limit curve: constant thinning on the left (e1 + e2 = FLC0 in true strain),
    slope 0.6 in engineering strain on the right up to e2 = 20 %, 0.2 beyond."""
    F0 = flc0(m, t)
    e10 = math.log(1 + F0)
    pts = []
    e2 = -0.4
    while e2 <= 0.0001:
        pts.append([e2, e10 - e2])
        e2 += 0.02
    e2eng = 0.01
    while e2eng <= 0.4001:
        e1eng = F0 + 0.6 * e2eng if e2eng <= 0.2 else F0 + 0.12 + 0.2 * (e2eng - 0.2)
        pts.append([math.log(1 + e2eng), math.log(1 + e1eng)])
        e2eng += 0.01
    return FLC(F0=F0, e10=e10, pts=pts)


def flc_zone(m, t, e1, e2):
    """Zone of a strain point: 'safe', 'marginal' (within 10 % engineering major strain) or 'fail'."""
    c = flc_curve(m, t)
    lim = c.at(e2)
    margin = (math.exp(lim) - 1) - (math.exp(e1) - 1)
    return Rec(lim=lim, margin=margin, zone="fail" if e1 >= lim else ("marginal" if margin < 0.10 else "safe"))


# ---- bending ----
def rmin_table(m, t):
    for tmax, k in m["rmin"]:
        if t <= tmax:
            return k
    return m["rmin"][-1][1]


def bend_limits(m, t, parallel_to_rd=False):
    """Minimum inside bend radius: the larger of Datsko-Yang (Rmin/t = 50/RA - 1) and the
    supplier bend table, raised when the bend line runs parallel to the rolling direction."""
    dy = max(0.0, 50 / m["RA"] - 1)
    tab = rmin_table(m, t)
    ratio = max(dy, tab)
    if parallel_to_rd:
        ratio = ratio * (1.25 if m["group"] == "steel" else 1.5) + (0.5 if ratio == 0 else 0)
    return Rec(ratio=ratio, Rmin=ratio * t, datsko=dy, table=tab)


def outer_strain(R, t, K=0.5):
    """True strain of the outer fibre of a bend with inside radius R: ln((R + t)/(R + K t))."""
    return math.log((R + t) / (R + K * t))


def std_v_dies():
    return [4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 25, 30, 32, 35, 40, 45, 50, 60, 70, 80, 100, 125, 160, 200]


def pick_v_die(m, t, R):
    """V-die for air bending: the air-bent radius is about ``air`` x V, with V between 6 t and 12 t."""
    vs = std_v_dies()
    want = max(6 * t, min(12 * t, R / m["air"]))
    best = vs[-1]
    for v in vs:
        if v >= want - 1e-9:
            best = v
            break
    v_min = next((v for v in vs if v >= 6 * t - 1e-9), best)
    return Rec(V=best, Rair=m["air"] * best, vMin=v_min, RairMin=m["air"] * v_min)


def springback(m, t, R, angle_deg):
    """Springback after Gardiner / Kalpakjian: Ri/Rf = 4x^3 - 3x + 1 with x = Ri Y/(E' t).

    Y is a mean plane-strain flow stress over the bend (Swift curve at the outer-fibre
    strain) and E' = E/(1 - nu^2). Returns the final angle, the angle lost (``dAng``) and the
    overbend needed (``over``) to end at ``angle_deg``.
    """
    f = flow_model(m)
    eo = outer_strain(R, t)
    Y = (m["Rp"] + f.sigma(eo)) / 2 * 2 / math.sqrt(3)
    Ep = m["E"] * 1000 / (1 - m["nu"] ** 2)
    x = min(0.5, R * Y / (Ep * t))
    ratio = 4 * x ** 3 - 3 * x + 1
    Rf = R / ratio if ratio > 1e-6 else math.inf
    Ks = (R + t / 2) / (Rf + t / 2)
    final = angle_deg * Ks
    return Rec(x=x, Rf=Rf, Ks=Ks, finalAng=final, dAng=angle_deg - final, over=angle_deg / Ks - angle_deg, Y=Y)


def bend_force(m, t, L, W, kind="v"):
    """Bending force in N, F = k Rm L t^2 / W (k = 1.33 V-die, 0.7 U-die, 0.33 wipe die)."""
    k = 1.33 if kind == "v" else 0.7 if kind == "u" else 0.33
    return k * m["Rm"] * L * t * t / W


def cut_force(m, t, Lcut):
    """Shearing force in N: shear strength x cut length x thickness."""
    return m["shear"] * m["Rm"] * Lcut * t


def min_punch_dia(m, t, sig_allow=1800):
    """Smallest punch diameter whose compressive stress 4 tau t / d stays below ``sig_allow`` MPa."""
    return 4 * m["shear"] * m["Rm"] * t / sig_allow


# ---- deep drawing ----
def ldr(m):
    """Limiting draw ratio LDR = exp(0.74 sqrt((1 + r-bar)/2)) (Hosford and Caddell)."""
    return math.exp(0.74 * math.sqrt((1 + anisotropy(m).rbar) / 2))


def draw_plan(m, t, D0, d):
    """Draw stages for blank D0 onto punch d, punch force, Siebel blank-holder pressure."""
    L = ldr(m)
    b1 = L * 0.93
    bn = 1 + 0.27 * (L - 1)
    stages = []
    cur, k = D0, 0
    while cur / d > 1.0001 and k < 8:
        lim = b1 if k == 0 else bn
        nd = max(d, cur / lim)
        stages.append(Rec(**{"from": cur}, to=nd, beta=cur / nd))
        cur = nd
        k += 1
    beta = D0 / d
    F = math.pi * d * t * m["Rm"] * (beta - 0.7)
    pBH = 0.0025 * ((beta - 1) ** 3 + 0.005 * d / t) * m["Rm"]
    BHF = pBH * math.pi / 4 * (D0 * D0 - (d + 10 * t) ** 2)
    return Rec(ldr=L, beta=beta, b1=b1, bn=bn, stages=stages, F=F, pBH=pBH, BHF=max(0.0, BHF),
               relT=100 * t / D0, rimT=t * math.sqrt(D0 / d))


# ---- laser cutting speed (fibre laser about 4 kW, mm/s) ----
_LASER = {
    "ms": [[1, 500], [2, 230], [3, 110], [5, 55], [8, 33], [10, 25], [15, 15], [20, 11]],
    "ss": [[1, 480], [2, 190], [3, 90], [5, 35], [8, 15], [10, 10], [15, 5]],
    "al": [[1, 450], [2, 180], [3, 80], [5, 30], [8, 12], [10, 8]],
    "cu": [[1, 200], [2, 80], [3, 35], [5, 12]],
    "ti": [[1, 250], [2, 100], [3, 50], [5, 20], [8, 8]],
}


def laser_speed(kind, t):
    tab = _LASER.get(kind) or [[1, 300], [3, 80], [6, 25]]
    if t <= tab[0][0]:
        return tab[0][1]
    for i in range(1, len(tab)):
        if t <= tab[i][0]:
            t0, v0 = tab[i - 1]
            t1, v1 = tab[i]
            return v0 + (v1 - v0) * (t - t0) / (t1 - t0)
    return tab[-1][1] * tab[-1][0] / t


def laser_max_t(kind):
    return {"ms": 25, "ss": 20, "al": 15, "cu": 8, "ti": 12}.get(kind, 12)
