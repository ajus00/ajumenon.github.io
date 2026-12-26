"""The whole check through Python: answers, reasons, files, and errors a user can act on.

It runs the app's engine with Node.js, so these tests are skipped when Node.js is missing. The last test opens the STEP
files in OpenCascade and is skipped when cadquery is not installed.
"""
import json
import sys
from pathlib import Path

import pytest

from sheetmetal_checker import EngineError, check, compare, engine, load_part
from sheetmetal_checker.__main__ import main

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / "samples"
FAULTY = SAMPLES / "faulty.step"

try:
    engine.find_engine()
except EngineError as e:
    pytest.skip(str(e), allow_module_level=True)


@pytest.fixture(scope="module")
def drawn():
    return check(FAULTY)


@pytest.fixture(scope="module")
def changed(drawn):
    return drawn.accept_all()


def test_answer_and_findings(drawn, changed):
    assert drawn.answer == "if" and len(drawn.must_change) == 4 and drawn.title == "Yes, if you change 4 things"
    for f in drawn.findings:
        assert f["title"] and f["because"]
    assert all(f["dimension"]["needed_mm"] > (f["dimension"]["now_mm"] or 0) for f in drawn.must_change)
    assert changed.answer == "yes" and len(changed.changes) == 4 and not changed.must_change


def test_one_change_at_a_time(drawn):
    one = drawn.accept("Flange 2 mm")
    assert [c["change"] for c in one.changes] == ["Flange 2 mm longer"] and len(one.must_change) == 3
    assert len(one.accept("Make it after bending").must_change) == 2
    with pytest.raises(EngineError, match="This part offers: "):
        drawn.accept("Paint it")


def test_ways_of_making_it(changed):
    possible = [q for q in changed.processes if q["possible"]]
    assert [q["price_per_part"] for q in possible] == sorted(q["price_per_part"] for q in possible)
    assert changed.best["chosen"] and changed.price == changed.best["price_per_part"]
    assert all(q["why_not"] for q in changed.processes if not q["possible"])
    prices = [p for _, p in changed.best["price_by_volume"]]
    assert prices == sorted(prices, reverse=True)
    few = changed.at_volume(300)
    assert few.best["id"] == "laser" and few.price > changed.price


def test_no_price_without_an_answer():
    res = check(ROOT / "tests" / "parts" / "s07b-hem-closed.step", "dp600")
    assert res.answer == "no" and res.price is None


def test_strip_and_die(changed):
    s = changed.strip
    assert s["possible"] and s["chosen_by"] == "lowest price" and all(q["why"] for q in s["stations"])
    ranked = [q["ranked_at"] for q in changed.layouts]
    assert ranked == sorted(ranked) and changed.layouts[0]["id"] == s["layout_id"]
    assert [c["name"] for c in changed.checks if c["result"] == "fails"] == []
    assert len(changed.reasons) > 8 and all(q["answer"] and q["because"] for q in changed.reasons)
    assert all(r["formula"] and r["why"] and r["source"] for r in s["rules"])
    other = next(q["id"] for q in changed.layouts if q["id"] != s["layout_id"])
    assert changed.with_layout(other).strip["layout_id"] == other
    text = changed.text(rules=True)
    assert "How it was found" in text and "Why this layout" in text and "Source: " in text


def test_files(changed, tmp_path):
    names = {p.name for p in changed.save(tmp_path)}
    assert names == {"faulty-" + n for n in ("feasibility-report.html", "page-to-sign.html", "data.json", "changes.csv",
                                            "flat.svg", "flat.dxf", "strip.step", "strip.svg", "die-set.step",
                                            "die-parts.csv")}
    for name in ("faulty-strip.step", "faulty-die-set.step"):
        text = (tmp_path / name).read_text(encoding="utf-8")
        assert text.startswith("ISO-10303-21;") and text.rstrip().endswith("END-ISO-10303-21;")
    data = json.loads((tmp_path / "faulty-data.json").read_text(encoding="utf-8"))
    assert data["strip_layout"] == changed.strip and data["die_set"] == changed.die
    assert "<svg" in changed.file("flat.svg")[:80]
    with pytest.raises(EngineError, match="There are: "):
        changed.file("flat.pdf")


def test_what_would_make_it_cheaper():
    cover = check(ROOT / "tests" / "parts" / "01-cover.step")
    assert cover.data.get("cheaper") is None                  # calculated when it is asked for
    idea = cover.cheaper[0]
    assert idea["idea"] == "Stop 2 flanges 2 mm before the corners" and idea["saves_per_part"] > 0.2 and idea["because"]
    assert cover.best["id"] != "prog" and cover.accept(idea["idea"]).best["id"] == "prog"


def test_own_numbers():
    """Prices, limits and tolerances of a shop count, and the data file says what they replace."""
    shop = {"limits": {"holeEdge": {"must": 1.5, "better": 3}}, "prices": {"punch": 900}, "hold": {"hole": {"die": 0.02}}}
    plain, own = check(FAULTY, tolerances={"hole": 0.03}), check(FAULTY, tolerances={"hole": 0.03}, shop=shop)
    numbers = {x["name"]: x for x in own.data["own_numbers"]}
    assert plain.data["own_numbers"] == [] and len(numbers) == 3
    assert (numbers["Punch with its opening"]["value"], numbers["Punch with its opening"]["instead_of"]) == ("$900", "$450")
    before, after = (next(f for f in x.data["findings"] if "from the edge" in f["title"]) for x in (plain, own))
    assert after["rule"].startswith("Your shop data") and not before["rule"].startswith("Your shop data")
    assert after["dimension"]["needed_mm"] > before["dimension"]["needed_mm"]
    assert (plain.data["tolerances"][0]["can_be_held"], own.data["tolerances"][0]["can_be_held"]) == (False, True)


def test_own_grade_and_shop():
    soft, strong = (check(FAULTY, m).strip["forces_kN"]["cutting"]
                    for m in ("dc01", {"like": "dc01", "short": "Strong", "Rm": 660}))
    assert strong == pytest.approx(2 * soft, rel=0.02)
    plain, dear = (check(FAULTY, volume=300, shop=s).price for s in (None, {"rates": {"laser": 220, "brake": 150}}))
    assert dear > 1.2 * plain
    with pytest.raises(EngineError, match="not E"):
        check(FAULTY, {"like": "dc01", "E": 200})


def test_tolerances():
    parts = ROOT / "tests" / "parts"
    res = check(parts / "t01-bracket-tolerances.step", general="ISO 2768-mK", tolerances={"hole-edge": 0.05})
    asked = {t["between"]: t for t in res.tolerances}
    assert len(asked) == 9 and len(res.data["tolerances_not_judged"]) == 2          # 10 in the file and one from here
    angle = asked["Angle at bend 1"]
    assert (angle["asked"], angle["plus_minus"], angle["can_be_held"]) == ("90 ±0.5°", 0.5, False)
    assert angle["held_to"] == 1 and angle["ways"][0]["once"] > 0
    assert asked["Hole Ø6.5 to hole Ø6.5"]["can_be_held"] and all(t["because"] for t in res.data["tolerances_not_judged"])
    assert res.data["general_tolerance"]["entered"] == "ISO 2768-m"
    assert check(FAULTY).data["general_tolerance"] is None and check(FAULTY).tolerances == []
    typed = check(SAMPLES / "l-bracket.step", tolerances=[("angle", 0.5), ("hole", 0.1)]).tolerances
    assert [t["can_be_held"] for t in typed] == [False, True] and typed[0]["from"] == "entered"
    with pytest.raises(EngineError, match="Kinds: "):
        check(FAULTY, tolerances={"hole-to-bend": 0.2})
    with pytest.raises(EngineError, match="ISO 2768-f"):
        check(FAULTY, general="fine")


def test_part_and_check_agree():
    part = load_part(SAMPLES / "tray.step")
    data = part.check().data
    assert data["thickness_mm"] == part.thickness and data["net_area_mm2"] == round(part.flat.area)
    assert [b["bend_allowance_mm"] for b in data["bends"]] == [round(b.BA, 3) for b in part.bends]


def test_two_versions():
    parts = ROOT / "tests" / "parts"
    cmp = compare(parts / "02-bracket-slots.step", parts / "20-bracket-holes-moved-4.5.step")
    assert [(c["was"], c["now"]) for c in cmp["changes"]] == [(6, 10.5)]
    assert [c["state"] for c in cmp["agreed_changes"]] == ["done", "open"]
    die = [compare(FAULTY, SAMPLES / "faulty-2.step", old_changed=x)["existing_die"] for x in (True, False)]
    assert [(d["old_version"], d["every_station"]) for d in die] == [("with its agreed changes", False), ("as drawn", True)]


def test_errors_say_what_to_do(monkeypatch):
    with pytest.raises(EngineError, match="These do: "):
        check(FAULTY, layout="cup1")
    with pytest.raises(EngineError, match="Unknown material"):
        check(FAULTY, "unobtainium")
    with pytest.raises(EngineError, match="Not a STEP file"):
        check(ROOT / "tests" / "parts" / "18-not-a-step.step")
    monkeypatch.setenv("SHEETMETAL_NODE", "no-such-node")
    with pytest.raises(EngineError, match="nodejs.org"):
        check(FAULTY)


def test_command_line(tmp_path, capsys):
    assert main([str(FAULTY), "--accept-all", "--out", str(tmp_path)]) == 0
    assert "Yes, it can be made" in capsys.readouterr().out and len(list(tmp_path.iterdir())) == 10
    assert main([str(ROOT / "tests" / "parts" / "s07b-hem-closed.step"), "-m", "dp600", "--json"]) == 2
    assert json.loads(capsys.readouterr().out)["answer"]["result"] == "no"
    assert main([str(FAULTY), "--tol", "angle=0.5", "--general", "m"]) == 0
    assert "Angle of a bend" in (told := capsys.readouterr().out) and "ISO 2768-m" in told
    assert main([str(FAULTY), "-m", "unobtainium"]) == 1
    assert main(["--materials"]) == 0


@pytest.mark.parametrize("name, material", [("l-bracket", "dc01"), ("faulty", "dc01"), ("drawn-cup", "dc04")])
def test_solids_in_opencascade(name, material, tmp_path):
    pytest.importorskip("OCP", reason="cadquery (OpenCascade) is not installed")
    sys.path.insert(0, str(ROOT / "tools"))
    import check_step
    files = check(SAMPLES / f"{name}.step", material, accept_all=True).save(tmp_path)
    for path in (f for f in files if f.suffix == ".step"):
        parts = check_step.read(path)
        assert parts and check_step.invalid(parts) == [] and check_step.clashes(parts)[0] == []
