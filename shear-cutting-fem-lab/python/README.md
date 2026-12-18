# scfem: Python interface to Shear Cutting FEM Lab

Runs the same finite-element solver as the web app and the desktop program, from Python, through an
embedded V8 JavaScript engine (`mini-racer`). No Node.js needed.

```bash
pip install ./python          # from the repository root
jupyter lab python/notebooks/ShearCuttingFEM.ipynb
```

```python
import scfem
with scfem.Lab() as lab:
    res = lab.simulate(material="dp980", thickness=2.0, punch_diameter=10, clearance=10,
                       punch=scfem.Radius(0.02), die=scfem.Radius(0.03), quality="fast")
    print(res.summary)
    study = lab.life_study(material="dp980", thickness=1.5, quality="fast")
    print(study.evaluate(tool_steel="pmhss", coating="tialn", part="hole")["ev"]["Ng"])
    r3 = lab.simulate_3d(shape="rect", length=20, width=10, corner_radius=2, quality="fast")  # true 3D
    print(r3.summary)
```

See the notebook for every feature and the main README for the method and its limits.
