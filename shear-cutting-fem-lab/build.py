#!/usr/bin/env python3
"""Build every distribution of Shear Cutting FEM Lab from src/.

  docs/app/index.html      web app for the website (three.js loaded from docs/app/three.min.js)
  desktop/web/app.html     single self-contained file embedded in the desktop launcher (works offline)
  python/scfem/js/*.js     solver, material data and models used by the Python package
  docs/index.html          landing page of the website (from src/site/index.html)
  README.md, CITATION.cff, LICENSE   from src/templates with the values of project.json
  dist/test.html           same as the desktop file, for local browser tests

Project name, version, GitHub and download links come from project.json.

Run:  python3 build.py
"""
import os, re, shutil, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'src')
import json
PROJ = json.load(open(os.path.join(ROOT, 'project.json'), encoding='utf-8'))
VERSION = PROJ['version']

def fill(text):
    """Replace {{KEY}} placeholders with project.json values (repo, website, download_base, ...)."""
    for k, v in PROJ.items():
        text = text.replace('{{' + k.upper() + '}}', str(v))
    return text

def rd(name):
    with open(os.path.join(SRC, name), encoding='utf-8') as f:
        return f.read()

def wr(path, text):
    path = os.path.join(ROOT, path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)

JS = ['solver.js', 'data.js', 'models.js', 'charts.js', 'viewer.js', 'designer.js', 'validation.js', 'app.js', 'shape3d.js']
SOLVER = ['solver.js', 'solver3d.js']   # both run in the background worker (script #solver-src)
for name in JS:
    assert '</script' not in rd(name).lower(), f'{name} contains a closing script tag'

def page(three_tag, home_link, target):
    parts = [three_tag, f'<script>window.SCFEM_BUILD = {{version: "{VERSION}", target: "{target}"}};</script>',
             '<script id="solver-src">\n' + '\n'.join(rd(n) for n in SOLVER) + '\n</script>']
    parts += ['<script>\n' + rd(n) + '\n</script>' for n in JS[1:]]
    html = rd('index.src.html')
    html = html.replace('<!--SCRIPTS-->', '\n'.join(parts))
    html = html.replace('<!--HOMELINK-->', home_link)
    html = html.replace('<!--VERSION-->', VERSION)
    return fill(html)

three_min = rd('vendor/three.min.js')
assert '</script' not in three_min.lower()

# 1. website build (static files, no CDN needed)
wr('docs/app/index.html', page('<script src="three.min.js"></script>',
                               '<a class="hbtn" href="../index.html">Website</a>', 'web'))
shutil.copyfile(os.path.join(SRC, 'vendor/three.min.js'), os.path.join(ROOT, 'docs/app/three.min.js'))

# 2. desktop build (one file, everything inlined, no network)
offline = page('<script>\n' + three_min + '\n</script>', '', 'desktop')
offline = re.sub(r'<link rel="preconnect"[^>]*>\s*', '', offline)
offline = re.sub(r'<link href="https://fonts.googleapis.com[^>]*>\s*', '', offline)
wr('desktop/web/app.html', offline)
wr('dist/test.html', offline)

# 3. landing page of the website
wr('docs/index.html', fill(rd('site/index.html')))   # pictures live in docs/assets (tools/screenshots.py)
wr('docs/.nojekyll', '')

# 4. README, citation and licence with the links and names of project.json
for name, dest in [('README.md', 'README.md'), ('CITATION.cff', 'CITATION.cff'), ('LICENSE', 'LICENSE')]:
    wr(dest, fill(rd('templates/' + name)))
nb = os.path.join(ROOT, 'python/notebooks/ShearCuttingFEM.ipynb')
if os.path.exists(nb):   # keep the notebook's link to the web app in step with project.json
    with open(nb, encoding='utf-8') as f:
        txt = f.read()
    txt = re.sub(r'\[web app\]\([^)]*\)', '[web app](' + PROJ['website'] + 'app/)', txt)
    with open(nb, 'w', encoding='utf-8', newline='\n') as f:
        f.write(txt)

# 5. Python package: the same solver, material data and models
for name in ['solver.js', 'solver3d.js', 'data.js', 'models.js']:
    shutil.copyfile(os.path.join(SRC, name), os.path.join(ROOT, 'python/scfem/js', name))
wr('python/scfem/_version.py', f'__version__ = "{VERSION}"\n')

kb = lambda p: os.path.getsize(os.path.join(ROOT, p)) // 1024
print(f'Shear Cutting FEM Lab {VERSION}: web app {kb("docs/app/index.html")} KB, desktop {kb("desktop/web/app.html")} KB, Python js copied')
