# Tests of the engine

Nothing to install, only [Node.js](https://nodejs.org) 18.3 or newer:

```bash
node tests/js/run.mjs                      # everything, about four minutes on four cores
node tests/js/run.mjs dies                 # one test
node tests/js/run.mjs dies s03-m6-collar   # one test, one part (or several with commas)
```

| Test | What it checks |
|---|---|
| `rules` | Every rule of the rule book (`app/js/rulebook.js`) is reached by a part with a known fault, measures what was drawn, and its first suggestion solves the finding |
| `answers` | Every part gets the answer, the findings and the way of making it that are written down in `js/cases.mjs`, and only changes that work |
| `dies` | Every strip frees its part, every die passes its own checks, and no rule, reason or number is missing |
| `files` | Every file the page saves: report, page to sign, data, changes, flat pattern (SVG and DXF), strip and die (STEP), parts list |
| `versions` | The comparison of two versions of a part: every change is found and nothing else, and which agreed changes are still open |
| `rework` | The new version in the die of the old one: which stations have to be opened and for what, and what that costs at each stage |
| `shop` | A shop's own rates, tool prices, limits, presses, grades, measured springback, tolerances and currency |
| `general` | Units, assemblies, unreadable files, and that the same part gets the same price however it was saved |
| `tolerances` | Tolerances in AP242 files: every one is read, measured where it belongs and judged by what the machines hold |
| `command` | The command line tool gives the same answers as the page |
| `docs` | The guides name every rule, check and proof that the engine shows, their tables hold its limits and prices, and every link in them works |

The Python package has its own tests in `python/tests`.

## The parts

`parts` holds 81 STEP files. `parts/versions` has 26 versions of a few parts, and `parts/split` eleven parts of the set once more, with their
faces cut in pieces the way CAD programs do it.

| Files | Where they come from |
|---|---|
| `s…` | A review of version 1.1 by an AI agent in the role of a senior toolmaker |
| `01…` to `20…` | A review of version 1.1 by an AI agent in the role of a junior designer |
| `m…` | Added while the findings of these reviews were worked on |
| `t…` | A bracket whose file carries tolerances as data. `make_tolerance_parts.py` draws it |
| `r…` | One known fault each, for the `rules` test. `make_rule_parts.py` draws them, and the parts in `split` (needs [CadQuery](https://cadquery.readthedocs.io)) |
| `versions/v…` | A bracket and eight changes of it. The others, `e…` a bracket with an emboss, `c…` a cup, `k…` a small clip and `m…` a plate with a milled pocket, are drawn by `make_version_parts.py` |

The expected answers in `js/cases.mjs` come from the reviews and from the rules. They are not the word of a real
toolmaker: if you are one and disagree with an answer, please open an issue.
