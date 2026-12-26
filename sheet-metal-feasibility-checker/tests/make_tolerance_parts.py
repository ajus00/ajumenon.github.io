"""Draws the parts t01 to t03: a bracket whose STEP file (AP242) carries dimensions with tolerances, geometric tolerances
and datums as data, the way a CAD system writes them. tests/js/tolerances.mjs compares what the app reads and answers with
the numbers below. Needs CadQuery (pip install cadquery), whose OpenCascade kernel writes the files.

    python tests/make_tolerance_parts.py [t01]
"""
import sys
from pathlib import Path

import cadquery as cq
from OCP.Interface import Interface_Static
from OCP.STEPCAFControl import STEPCAFControl_Writer
from OCP.STEPControl import STEPControl_AsIs
from OCP.TCollection import TCollection_ExtendedString, TCollection_HAsciiString
from OCP.TDF import TDF_LabelSequence
from OCP.TDocStd import TDocStd_Document
from OCP.XCAFApp import XCAFApp_Application
from OCP.XCAFDimTolObjects import (XCAFDimTolObjects_DatumObject, XCAFDimTolObjects_DimensionObject,
                                   XCAFDimTolObjects_DimensionType, XCAFDimTolObjects_GeomToleranceObject,
                                   XCAFDimTolObjects_GeomToleranceType, XCAFDimTolObjects_GeomToleranceTypeValue)
from OCP.XCAFDoc import XCAFDoc_Datum, XCAFDoc_Dimension, XCAFDoc_DocumentTool, XCAFDoc_GeomTolerance

OUT = Path(__file__).parent / "parts"
t, R = 2.0, 2.0                             # sheet and inside radius


def bracket():
    """Base 60 x 40 mm with two holes Ø6.5 at x = 25, flange 30 mm high with a hole Ø5 at half its width."""
    side = (cq.Workplane("XZ").moveTo(60, 0).lineTo(R + t, 0).radiusArc((0, R + t), R + t).lineTo(0, 30).lineTo(t, 30)
            .lineTo(t, R + t).radiusArc((R + t, t), -R).lineTo(60, t).close().extrude(-40))
    return (side.cut(cq.Workplane("XY").pushPoints([(25, 10), (25, 30)]).circle(3.25).extrude(10))
                .cut(cq.Workplane("YZ").pushPoints([(20, 20)]).circle(2.5).extrude(10))).val()


class Drawing:
    """One solid with tolerances on its faces."""

    def __init__(self, solid):
        self.solid = solid
        name = TCollection_ExtendedString("MDTV-XCAF")
        self.doc = TDocStd_Document(name)
        XCAFApp_Application.GetApplication_s().NewDocument(name, self.doc)
        self.shapes = XCAFDoc_DocumentTool.ShapeTool_s(self.doc.Main())
        self.tool = XCAFDoc_DocumentTool.DimTolTool_s(self.doc.Main())
        self.root = self.shapes.AddShape(solid.wrapped, False)

    def plane(self, normal, at):
        n = cq.Vector(*normal)
        return self._one(lambda f: f.geomType() == "PLANE" and (f.normalAt() - n).Length < 1e-6
                         and abs(f.Center().dot(n) - at) < 1e-6)

    def hole(self, x, y, z, d):
        return self._one(lambda f: f.geomType() == "CYLINDER" and (f.Center() - cq.Vector(x, y, z)).Length < 1.5
                         and abs(f._geomAdaptor().Cylinder().Radius() - d / 2) < 1e-6)

    def _one(self, test):
        found = [f for f in self.solid.Faces() if test(f)]
        assert found, "no such face"
        return found

    def _labels(self, faces=()):
        s = TDF_LabelSequence()
        for f in faces:
            s.Append(self.shapes.AddSubShape(self.root, f.wrapped))
        return s

    def size(self, kind, value, low, high, first, second=()):
        """A dimension of one feature, or between two."""
        label = self.tool.AddDimension()
        self.tool.SetDimension(self._labels(first), self._labels(second), label)
        o = XCAFDimTolObjects_DimensionObject()
        o.SetType(getattr(XCAFDimTolObjects_DimensionType, f"XCAFDimTolObjects_DimensionType_{kind}"))
        o.SetValue(value)
        o.SetUpperTolValue(high)
        o.SetLowerTolValue(low)
        XCAFDoc_Dimension.Set_s(label).SetObject(o)

    def form(self, kind, zone, faces, datums=(), round_zone=False):
        """A geometric tolerance; datums: [(letter, faces)] in their order."""
        label = self.tool.AddGeomTolerance()
        self.tool.SetGeomTolerance(self._labels(faces), label)
        o = XCAFDimTolObjects_GeomToleranceObject()
        o.SetType(getattr(XCAFDimTolObjects_GeomToleranceType, f"XCAFDimTolObjects_GeomToleranceType_{kind}"))
        if round_zone:
            o.SetTypeOfValue(XCAFDimTolObjects_GeomToleranceTypeValue.XCAFDimTolObjects_GeomToleranceTypeValue_Diameter)
        o.SetValue(zone)
        XCAFDoc_GeomTolerance.Set_s(label).SetObject(o)
        for k, (letter, on) in enumerate(datums):
            d = self.tool.AddDatum()
            q = XCAFDimTolObjects_DatumObject()
            q.SetName(TCollection_HAsciiString(letter))
            q.SetPosition(k + 1)
            XCAFDoc_Datum.Set_s(d).SetObject(q)
            self.tool.SetDatum(self._labels(on), d)
            self.tool.SetDatumToGeomTol(d, label)

    def save(self, name):
        w = STEPCAFControl_Writer()                                 # the schema can be set once a writer exists
        assert Interface_Static.SetCVal_s("write.step.schema", "AP242DIS")
        w.SetDimTolMode(True)
        w.SetNameMode(True)
        assert w.Transfer(self.doc, STEPControl_AsIs)
        w.Write(str(OUT / f"{name}.step"))
        print(name)


def features(d):
    return {"a": d.hole(25, 10, 1, 6.5), "b": d.hole(25, 30, 1, 6.5), "c": d.hole(1, 20, 20, 5),
            "under": d.plane((0, 0, -1), 0), "back": d.plane((-1, 0, 0), 0), "top": d.plane((0, 0, 1), 30),
            "tip": d.plane((1, 0, 0), 60), "side": d.plane((0, -1, 0), 0)}


def t01():
    """Tolerances as they stand on many drawings: most of them are held, the angle and one hole are not."""
    d = Drawing(bracket())
    f = features(d)
    d.size("Size_Diameter", 6.5, 0, 0.1, f["a"])
    d.size("Location_LinearDistance", 20, -0.1, 0.1, f["a"], f["b"])
    d.size("Location_LinearDistance", 20, -0.15, 0.15, f["c"], f["under"])
    d.size("Location_LinearDistance", 25, -0.1, 0.1, f["a"], f["back"])
    d.size("Location_Angular", 90, -0.5, 0.5, f["under"], f["back"])
    d.size("Location_LinearDistance", 30, -0.3, 0.3, f["top"], f["under"])
    d.size("Size_Thickness", 2, -0.1, 0.1, f["under"])
    d.form("Flatness", 0.2, f["under"])
    d.form("Position", 0.2, f["a"])                                 # without a datum it says nothing
    d.form("Position", 0.4, f["b"], [("A", f["under"]), ("B", f["back"]), ("C", f["side"])], round_zone=True)
    d.save("t01-bracket-tolerances")


def t02():
    """A dimension that is not the one of the model, and tolerances that need care, a second operation or luck."""
    d = Drawing(bracket())
    f = features(d)
    d.size("Location_LinearDistance", 26, -0.2, 0.2, f["b"], f["back"])     # the model has 25
    d.size("Size_Diameter", 6.5, -0.02, 0.02, f["a"])
    d.size("Size_Diameter", 6.5, -0.02, 0.02, f["b"])
    d.size("Location_LinearDistance", 20, -0.03, 0.03, f["a"], f["b"])
    d.size("Location_LinearDistance", 60, -0.05, 0.05, f["tip"], f["back"])
    d.form("Perpendicularity", 0.2, f["back"], [("A", f["under"])])
    d.save("t02-bracket-too-tight")


def t03():
    """The next version of t01: one tolerance is wider as agreed, one is as before, the position is gone."""
    d = Drawing(bracket())
    f = features(d)
    d.size("Location_LinearDistance", 25, -0.15, 0.15, f["a"], f["back"])
    d.size("Location_Angular", 90, -0.5, 0.5, f["under"], f["back"])
    d.save("t03-bracket-next-version")


if __name__ == "__main__":
    for draw in (t01, t02, t03):
        if len(sys.argv) < 2 or draw.__name__ in sys.argv[1:]:
            draw()
