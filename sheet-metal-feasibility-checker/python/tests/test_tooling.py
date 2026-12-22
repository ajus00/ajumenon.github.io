"""The strip and die planner through Python: plan, reasons, files, and errors a user can act on.

It runs the app's engine with Node.js, so these tests are skipped when Node.js is missing. The last
test opens the STEP files in OpenCascade and is skipped when cadquery is not installed.
"""
import json
import sys
from pathlib import Path

import pytest

from sheetmetal_checker import ToolingError, by_id, load_part, tooling

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / "samples"

try:
    tooling.find_engine()
except ToolingError as e:
    pytest.skip(str(e), allow_module_level=True)


@pytest.fixture(scope="module")
def tray():
    return load_part(SAMPLES / "tray.step")


@pytest.fixture(scope="module")
def plan(tray):
    return tray.plan_tooling(material="dc01", volume=20000)


def test_plan_gives_strip_and_die(plan):
    assert plan.ok and plan.strip["chosen_by"] == "lowest price"
    assert plan.strip["pitch_mm"] * plan.strip["strip_width_mm"] > 0
    assert plan.strip["press_tonnes"] == plan.die["press"]["size_t"]
    ranked = [q["ranked_at"] for q in plan.layouts]
    assert ranked == sorted(ranked) and plan.layouts[0]["id"] == plan.strip["layout_id"]
    assert [c["name"] for c in plan.checks if c["result"] == "fails"] == []


def test_every_answer_has_its_reason(plan):
    assert len(plan.reasons) > 8 and all(q["answer"] and q["because"] for q in plan.reasons)
    assert all(s["why"] for s in plan.strip["stations"])
    assert all(r["formula"] and r["why"] and r["source"] for r in plan.strip["rules"])
    assert all(c["formula"] and c["why"] for c in plan.checks)
    text = plan.report(rules=True)
    assert "How it was found" in text and "Why this layout" in text and "Source: " in text


def test_files(plan, tmp_path):
    names = [p.name for p in plan.save(tmp_path)]
    assert names == ["tray-strip.step", "tray-die-set.step", "tray-die-parts.csv", "tray-strip.svg",
                     "tray-tooling.json", "tray-report.html"]
    for name in names[:2]:
        text = (tmp_path / name).read_text(encoding="utf-8")
        assert text.startswith("ISO-10303-21;") and text.rstrip().endswith("END-ISO-10303-21;")
    data = json.loads((tmp_path / "tray-tooling.json").read_text(encoding="utf-8"))
    assert data["strip_layout"] == plan.strip and data["die_set"] == plan.die


def test_design_changes_layout_and_material_carry_over(tray):
    fixed = tray.fix_all()[-1]
    assert fixed.plan_tooling("one").strip["layout_id"] == "one"
    strong = dict(by_id("dc01"), id="my-steel", Rm=600, Rp=450)
    a, b = (tray.plan_tooling(material=m, layout="two").strip["forces_kN"]["cutting"] for m in ("dc01", strong))
    assert b > 1.5 * a


def test_errors_say_what_to_do(tray, monkeypatch):
    with pytest.raises(ToolingError, match="These do: "):
        tray.plan_tooling(layout="link")
    with pytest.raises(ToolingError, match="Unknown material"):
        tray.plan_tooling(material="unobtainium")
    monkeypatch.setenv("SHEETMETAL_NODE", "no-such-node")
    with pytest.raises(ToolingError, match="nodejs.org"):
        tray.plan_tooling()


@pytest.mark.parametrize("name, material", [("l-bracket", "dc01"), ("drawn-cup", "dc04")])
def test_step_files_in_opencascade(name, material, tmp_path):
    pytest.importorskip("OCP", reason="cadquery (OpenCascade) is not installed")
    sys.path.insert(0, str(ROOT / "tools"))
    import check_step
    strip, die, *_ = load_part(SAMPLES / f"{name}.step").plan_tooling(material=material).save(tmp_path)
    for path in (strip, die):
        parts = check_step.read(path)
        assert parts and check_step.invalid(parts) == []
    assert check_step.clashes(parts)[0] == []
