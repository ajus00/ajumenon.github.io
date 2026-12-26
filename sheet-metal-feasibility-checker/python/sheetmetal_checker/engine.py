"""The whole check, run from Python: can the part be made, what has to change, at what price, with which strip and die.

The checker exists once, as the web app's engine (``app/js``). This module runs that engine with Node.js and hands the
result back as plain Python data, so the answers, the numbers, the reasons and the files are the ones the app gives.

>>> from sheetmetal_checker import check
>>> res = check("samples/faulty.step", material="dc01", volume=20000)
>>> res.answer, res.title
('if', 'Yes, if you change 4 things')
>>> [f["title"] for f in res.must_change][:2]
['Bend 2: the 6 mm flange is too short', 'Slot 6 × 24 is 1.2 mm from the edge']
>>> better = res.accept_all()
>>> better.answer
'yes'
>>> better.save("faulty-checked")       # report, page to sign, DXF, STEP files of strip and die, data

It needs Node.js 18.3 or newer and a clone of the repository. Set ``SHEETMETAL_ENGINE`` to the clone's folder when the
package is not installed from it with ``pip install -e``, and ``SHEETMETAL_NODE`` when ``node`` is not on the path.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path

SCRIPT = Path("tools") / "check.mjs"
GRADE_KEYS = {"like", "short", "name", "Rp", "Rm", "A", "n", "price", "bend"}


class EngineError(RuntimeError):
    """The engine could not be run, or it refused the request. The text says what to do."""


def find_engine() -> tuple[str, Path]:
    """The Node.js program and the engine's command line script."""
    node = shutil.which(os.environ.get("SHEETMETAL_NODE", "node"))
    if not node:
        raise EngineError("The checker runs the app's engine with Node.js, and no 'node' program was found. Install "
                          "Node.js 18.3 or newer from https://nodejs.org.")
    given = os.environ.get("SHEETMETAL_ENGINE")
    root = Path(given) if given else Path(__file__).resolve().parents[2]
    if not (root / SCRIPT).is_file():
        raise EngineError(f"{root / SCRIPT} not found. Clone "
                          "https://github.com/ajus00/sheet-metal-feasibility-checker and set SHEETMETAL_ENGINE to its "
                          "folder, or install the package from it with pip install -e.")
    return node, root / SCRIPT


def _ask(request: dict, timeout: float) -> dict:
    node, script = find_engine()
    try:
        run = subprocess.run([node, str(script), "--pipe"], input=json.dumps(request).encode("utf-8"),
                             capture_output=True, timeout=timeout, check=False)
    except subprocess.TimeoutExpired:
        raise EngineError(f"The engine did not finish within {timeout:.0f} s.") from None
    if run.returncode:
        raise EngineError(run.stderr.decode("utf-8", "replace").strip() or "The engine stopped without a message.")
    return json.loads(run.stdout.decode("utf-8"))


def _source(source) -> dict:
    """STEP text and name of a path, of STEP text, or of a :class:`~sheetmetal_checker.part.Part`."""
    if hasattr(source, "text") and hasattr(source, "body_index"):
        return {"step": source.text, "name": f"{source.name}.step", "body": source.body_index}
    text = str(source)
    if "ISO-10303-21" in text[:200]:
        return {"step": text, "name": "part.step"}
    path = Path(source)
    return {"step": path.read_text(encoding="utf-8", errors="replace"), "name": path.name}


def _shop(shop, grade) -> dict | None:
    """The shop data, with a grade given as numbers added to it."""
    if shop is not None and not isinstance(shop, dict):
        shop = json.loads(Path(shop).read_text(encoding="utf-8"))
    if grade is None:
        return shop
    unknown = set(grade) - GRADE_KEYS
    if unknown:
        raise EngineError(f"A grade of your own is a built-in one with some numbers replaced. It takes "
                          f"{', '.join(sorted(GRADE_KEYS))}, not {', '.join(sorted(unknown))}.")
    own = {"like": "dc01", "short": "Own grade", **grade, "id": "own-grade"}
    return {**(shop or {}), "materials": [*(shop or {}).get("materials", []), own]}


def check(source, material="dc01", volume: float = 20000, *, accept=(), accept_all: bool = False,
          process: str | None = None, layout: str | None = None, tolerances=(),
          general: str | None = None, shop=None, old=None, old_changed: bool = False, k_factor: float | None = None,
          inch: bool = False, body: int | None = None, timeout: float = 300) -> "Check":
    """Check one part.

    ``source``      path of a STEP file, STEP text, or a :class:`~sheetmetal_checker.part.Part`
    ``material``    id of a grade (see :data:`~sheetmetal_checker.materials.MATERIALS`), or a grade of your own as a
                    dict: ``{"like": "dc01", "short": "DC01, mill A", "Rp": 230, "Rm": 350, "bend": 0.5}``
    ``volume``      parts a year
    ``accept``      suggested changes to accept, by their text; the beginning is enough
    ``accept_all``  accept every necessary change
    ``process``     plan this way of making it instead of the cheapest: ``laser``, ``turret``, ``compound``, ``line``,
                    ``prog``, ``transfer``, ``roll``, ``fine``, ``draw-single``, ``hydro``
    ``layout``      carry the part through the die this way: ``link``, ``one``, ``two``, ``pair``, ``single``,
                    ``double``, ``cup1``, ``cup2``
    ``tolerances``  tolerances to judge, plus or minus, beside those of an AP242 file: ``{"hole-bend": 0.2, "angle": 1}``
                    or a list of such pairs.
                    Kinds: ``hole``, ``hole-hole``, ``hole-edge``, ``hole-bend``, ``hole-hole-1`` and ``hole-hole-2``
                    (one or two bends between them), ``edge-bend``, ``angle``, ``flat``
    ``general``     the general tolerance of the title block: ``"m"`` or ``"ISO 2768-m"``
    ``shop``        your own numbers: rates, tool prices, presses, grades, springback, limits, punch and V-die sizes,
                    tolerances you hold. The file the app saves, or its content as a dict
    ``old``         an older version of the part: the result then says what changed, and what that costs in a die for it
    ``old_changed`` that die is made for the old version with the changes it needed, not for the file as drawn
    ``k_factor``    use this K-factor instead of DIN 6935
    ``inch``        the numbers in the file are inches although it says millimetres
    ``body``        which body of a file with several, counted from 0
    """
    ask = {**_source(source), "scale": 25.4 if inch else 1, "accept": list(accept), "acceptAll": bool(accept_all),
           "layout": layout, "shop": _shop(shop, material if isinstance(material, dict) else None),
           "old": None if old is None else {**{k: v for k, v in _source(old).items() if k != "body"},
                                             "changed": bool(old_changed)},
           "settings": {"matId": "own-grade" if isinstance(material, dict) else material, "volume": volume,
                        "kOverride": k_factor, "process": process, "general": general,
                        "tol": [{"kind": k, "tol": v} for k, v in (tolerances.items() if isinstance(tolerances, dict)
                                                              else tolerances or ())]}}
    if body is not None:
        ask["body"] = body
    return Check(ask, _ask({**ask, "files": False}, timeout), timeout)


class Check:
    """The answer for one part, material and volume, with its reasons. ``data`` holds everything as plain values."""

    def __init__(self, request: dict, reply: dict, timeout: float = 300):
        self.request, self.data, self.summary = request, reply["data"], reply["summary"]
        self._text, self._rules, self._files, self._timeout = reply["text"], reply["rules_text"], None, timeout
        self._ideas = None

    # ---- the answer ----
    @property
    def name(self) -> str:
        return self.data["file"].rsplit(".", 1)[0]

    @property
    def answer(self) -> str:
        """``"yes"``, ``"if"`` (yes, if something changes), ``"ask"`` (ask tooling) or ``"no"``."""
        return self.data["answer"]["result"]

    @property
    def title(self) -> str:
        return self.data["answer"]["title"]

    @property
    def findings(self) -> list[dict]:
        """Every finding with its reason, the dimension to change, the suggested solutions and the rule behind it."""
        return self.data["findings"]

    @property
    def must_change(self) -> list[dict]:
        return [f for f in self.findings if f["group"] == "has to change"]

    @property
    def changes(self) -> list[dict]:
        """The changes this result counts with."""
        return self.data["accepted_changes"]

    @property
    def tolerances(self) -> list[dict]:
        """Every tolerance that can be judged, with what is held, whether that is enough, and the ways to hold more.
        ``data["tolerances_not_judged"]`` has the others with the reason, ``data["general_tolerance"]`` the title
        block."""
        return self.data["tolerances"]

    @property
    def compared_with(self) -> dict | None:
        """What changed against ``old``, which of the changes it needed are done, and under ``existing_die`` what the new
        version means for a die of the old one: the stations that have to be opened, the tools that are new, and the cost
        of the change before the design, before heat treatment and after the steel is cut."""
        return self.data["compared_with"]

    # ---- ways of making it ----
    @property
    def processes(self) -> list[dict]:
        """Every way of making it, cheapest first, then those that do not work with the reason."""
        ways = self.data.get("processes") or []
        return sorted(ways, key=lambda q: (not q["possible"], q.get("price_per_part") or 0))

    @property
    def best(self) -> dict | None:
        """The way that is planned: the best at this volume, or the one that was asked for."""
        return next((q for q in self.processes if q["chosen"]), None)

    @property
    def price(self) -> float | None:
        """Price of one part, in the shop's currency; None when the part cannot be made as it is."""
        return self.best["price_per_part"] if self.best and self.data["answer"]["price_holds"] else None

    @property
    def cheaper(self) -> list[dict]:
        """What would make the part cheaper: each idea with what it saves a part and why. Calculated when it is first
        asked for. ``accept`` takes an idea that changes the shape by its text, as it takes a suggested change."""
        if self._ideas is None:
            reply = _ask({**self.request, "files": False, "ideas": True}, self._timeout)
            self._ideas = reply["data"].get("cheaper") or []
        return self._ideas

    # ---- strip and die ----
    @property
    def strip(self) -> dict | None:
        return self.data.get("strip_layout")

    @property
    def layouts(self) -> list[dict]:
        """Every strip layout that works, cheapest first, with what one part costs in it."""
        return (self.strip or {}).get("layouts", [])

    @property
    def die(self) -> dict | None:
        return self.data.get("die_set")

    @property
    def checks(self) -> list[dict]:
        """The checks on the finished die, each with value, limit, result, formula, numbers and reason."""
        return (self.die or {}).get("checks", [])

    @property
    def parts(self) -> list[dict]:
        """The parts list of the die set."""
        return (self.die or {}).get("parts", [])

    @property
    def reasons(self) -> list[dict]:
        """Every decision as ``{"question", "answer", "because"}``, strip first, then the die."""
        return (self.strip or {}).get("reasons", []) + (self.die or {}).get("decisions", [])

    # ---- the same part again ----
    def _again(self, **changes) -> "Check":
        ask = {**self.request, **changes}
        return Check(ask, _ask({**ask, "files": False}, self._timeout), self._timeout)

    def accept(self, *texts: str) -> "Check":
        """The result with these suggested changes accepted; the beginning of each text is enough."""
        return self._again(accept=[*self.request["accept"], *texts])

    def accept_all(self) -> "Check":
        """The result with every necessary change accepted."""
        return self._again(acceptAll=True)

    def at_volume(self, volume: float) -> "Check":
        return self._again(settings={**self.request["settings"], "volume": volume})

    def with_layout(self, layout: str) -> "Check":
        """The strip and the die with another way of carrying the part."""
        return self._again(layout=layout)

    # ---- text and files ----
    def text(self, rules: bool = False) -> str:
        """The answer and its reasoning as text; ``rules=True`` adds every rule with formula, numbers and source."""
        return self._rules if rules else self._text

    @property
    def files(self) -> dict[str, str]:
        """The files the app saves, by name. They are made when they are first asked for."""
        if self._files is None:
            self._files = _ask({**self.request, "files": True, "ideas": True}, self._timeout)["files"]
        return self._files

    def file(self, ending: str) -> str:
        """The content of the file whose name ends like this, for example ``"flat.svg"`` or ``"strip.step"``."""
        hit = [data for name, data in self.files.items() if name.endswith(ending)]
        if not hit:
            raise EngineError(f"No file of this part ends with {ending!r}. There are: {', '.join(self.files)}.")
        return hit[0]

    def save(self, folder: str | os.PathLike) -> list[Path]:
        """Write every file in ``folder``: report, page to sign, data, list of changes, flat pattern (DXF, SVG), strip
        and die (STEP), strip drawing and parts list of the die."""
        out = Path(folder)
        out.mkdir(parents=True, exist_ok=True)
        paths = []
        for name, data in self.files.items():
            path = out / name
            path.write_bytes(data.encode("utf-8"))
            paths.append(path)
        return paths

    def __repr__(self):
        way = f"; {self.best['name']}, {self.price:.3g} {self.data['currency']} a part" if self.price is not None else ""
        return f"<Check {self.name!r}: {self.title}{way}>"


def compare(old, new, material="dc01", volume: float = 20000, **options) -> dict:
    """What changed between two versions of a part, and what that costs in a die for the old one: see
    :attr:`Check.compared_with`."""
    return check(new, material, volume, old=old, **options).compared_with
