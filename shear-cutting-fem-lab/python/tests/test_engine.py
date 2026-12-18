"""Basic checks of the Python interface (run: pytest python/tests)."""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import scfem  # noqa: E402


def test_simulation_and_life():
    with scfem.Lab() as lab:
        assert len(lab.materials()) >= 15
        res = lab.simulate(material="dp980", thickness=1.5, clearance=10, quality="fast")
        s = res.summary
        # force coefficient of AHSS punching is around the 0.8 handbook value
        assert 0.6 < s["force_coefficient"] < 1.1
        zones = s["hole_rollover_pct"] + s["hole_burnish_pct"] + s["hole_fracture_pct"]
        assert abs(zones - 100) < 2
        assert s["punch_vonMises_MPa"] > 500
        assert math.isfinite(s["tool_life_strokes"])
        # a chamfered punch is accepted and runs
        r2 = lab.simulate(material="dp980", thickness=1.5, clearance=10, quality="fast",
                          punch=scfem.Chamfer(0.1, 45), tool_stress=False)
        assert r2.summary["peak_force_kN"] > 20


def test_profiles():
    with scfem.Lab() as lab:
        o = lab.outline(scfem.Radius(0.05), 2.0)
        assert abs(o["rEq"] - 0.05) < 0.002
        d = lab.outline(scfem.Drawn([(0.1, 0, 0.02), (0, 0.1, 0.02)]), 2.0)
        assert d["ext"] > 0.05


def test_simulate_3d_round():
    import scfem
    with scfem.Lab() as lab:
        r = lab.simulate_3d(shape="round", length=8, thickness=1.5, material="dp980", quality="fast")
        s = r.summary
        assert 0.7 < s["force_coefficient"] < 0.95
        assert abs(s["rollover_corner_pct"] + s["burnish_corner_pct"] + s["fracture_corner_pct"] - 100) < 0.5
        assert len(r.along_outline()) > 5
