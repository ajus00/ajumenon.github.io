"""Opens STEP assemblies in OpenCascade and checks what the app promises about them: every solid is
valid, and no two parts overlap.

    pip install cadquery
    python tools/check_step.py tray-tooling              # every STEP file in a folder
    python tools/check_step.py tray-tooling/tray-die-set.step [more files]

Exit code 0 when everything is in order, 1 otherwise.
"""
import sys
from pathlib import Path

from OCP.Bnd import Bnd_Box
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps
from OCP.IFSelect import IFSelect_RetDone
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label, TDF_LabelSequence
from OCP.TDocStd import TDocStd_Document
from OCP.TopAbs import TopAbs_SOLID
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.XCAFDoc import XCAFDoc_DocumentTool

LIMIT = 0.05  # mm3: a smaller common volume is rounding, not a clash


def _name(label):
    attr = TDataStd_Name()
    return attr.Get().ToExtString() if label.FindAttribute(TDataStd_Name.GetID_s(), attr) else ""


def volume(shape):
    g = GProp_GProps()
    BRepGProp.VolumeProperties_s(shape, g)
    return g.Mass()


def _solids(shape):
    n, ex = 0, TopExp_Explorer(shape, TopAbs_SOLID)
    while ex.More():
        n += 1
        ex.Next()
    return n


def _box(shape):
    b = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape, b, False, False)
    return b.Get()


def read(path):
    """Every placed part of the assembly as (name, group, shape)."""
    doc = TDocStd_Document(TCollection_ExtendedString("doc"))
    reader = STEPCAFControl_Reader()
    reader.SetNameMode(True)
    if reader.ReadFile(str(path)) != IFSelect_RetDone:
        raise ValueError(f"OpenCascade cannot read {path}")
    reader.Transfer(doc)
    tool = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    parts = []

    def walk(label, loc, group):
        target, here = label, loc
        if tool.IsReference_s(label):
            target = TDF_Label()
            tool.GetReferredShape_s(label, target)
            here = loc.Multiplied(tool.GetLocation_s(label))
        if tool.IsAssembly_s(target):
            seq = TDF_LabelSequence()
            tool.GetComponents_s(target, seq, False)
            for i in range(1, seq.Length() + 1):
                walk(seq.Value(i), here, _name(label) or _name(target))
        else:
            parts.append((_name(label) or _name(target), group, tool.GetShape_s(target).Located(here)))

    free = TDF_LabelSequence()
    tool.GetFreeShapes(free)
    for i in range(1, free.Length() + 1):
        walk(free.Value(i), TopLoc_Location(), "")
    return parts


def invalid(parts):
    """Names of the parts that are not one valid solid with a positive volume."""
    return [n for n, _, s in parts if not BRepCheck_Analyzer(s).IsValid() or _solids(s) != 1 or volume(s) <= 0]


def clashes(parts, limit=LIMIT):
    """Pairs of parts that share more than ``limit`` mm3, as (volume, name, name), and the pairs tried."""
    boxes, out, tried = [_box(s) for _, _, s in parts], [], 0
    for i in range(len(parts)):
        for j in range(i):
            a, b = boxes[i], boxes[j]
            if min(min(a[k + 3], b[k + 3]) - max(a[k], b[k]) for k in range(3)) < 0.01:
                continue
            tried += 1
            common = BRepAlgoAPI_Common(parts[i][2], parts[j][2])
            common.Build()
            v = volume(common.Shape()) if common.IsDone() else float("inf")
            if v > limit:
                out.append((v, parts[i][0], parts[j][0]))
    return out, tried


def main(paths):
    wrong = 0
    files = [f for p in map(Path, paths) for f in (sorted(p.glob("*.step")) if p.is_dir() else [p])]
    if not files:
        sys.exit("No STEP files there.")
    for path in map(str, files):
        parts = read(path)
        bad = invalid(parts)
        hit, tried = clashes(parts)
        wrong += len(bad) + len(hit)
        print(f"{path}: {len(parts)} parts, {len(bad)} invalid; {tried} neighbouring pairs, {len(hit)} overlap")
        for n in bad:
            print(f"  not valid: {n}")
        for v, a, b in hit:
            print(f"  overlap {v:.2f} mm3: {a} and {b}")
    return 1 if wrong else 0


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1:]))
