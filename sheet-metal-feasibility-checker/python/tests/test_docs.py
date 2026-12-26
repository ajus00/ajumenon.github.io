"""The Python examples in the guides run as they are printed."""
import re
import shutil
from pathlib import Path

import pytest

from sheetmetal_checker import EngineError, engine

ROOT = Path(__file__).resolve().parents[2]
PAGES = ["docs/how-to-use.md", "python/README.md", "README.md"]

try:
    engine.find_engine()
except EngineError as e:
    pytest.skip(str(e), allow_module_level=True)


@pytest.mark.parametrize("page", PAGES)
def test_examples_run(page, tmp_path, monkeypatch):
    blocks = re.findall(r"```python\n(.*?)```", (ROOT / page).read_text(encoding="utf-8"), re.S)
    assert blocks
    # the files that the examples name, in a folder of their own
    shutil.copytree(ROOT / "samples", tmp_path / "samples")
    here = tmp_path / Path(page).parent if page.startswith("python") else tmp_path
    here.mkdir(exist_ok=True)
    versions = ROOT / "tests" / "parts" / "versions"
    for name, source in {"part.step": ROOT / "samples" / "l-bracket.step", "part-A.step": versions / "v0.step",
                         "part-B.step": versions / "v2-radius5.step"}.items():
        shutil.copy(source, here / name)
    (here / "shop.json").write_text('{"currency": "EUR", "fx": 0.9, "rates": {"brake": 55}}', encoding="utf-8")
    monkeypatch.chdir(here)
    space = {}
    for code in blocks:
        exec(compile(code, page, "exec"), space)
