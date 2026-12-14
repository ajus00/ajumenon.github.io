"""Builds ML Workbench from the source modules in this folder.

    python build.py                 -> ../index.html, the standalone app: Inter loaded from ../fonts,
                                       strict content security policy (no network connections)
    python build.py --out FILE      -> the standalone app, written to FILE
    python build.py --hosted FILE   -> a variant that loads Inter from Google Fonts, for hosting the page alone

No dependencies. The output is one self-contained HTML file (plus fonts/ and xlsx.full.min.js beside it).
"""
import sys
from pathlib import Path

HERE = Path(__file__).parent
PAGES = ['p_data.html', 'p_model.html', 'p_train.html', 'p_results.html', 'p_predict.html', 'p_pipe.html', 'p_export.html']
SCRIPTS = ['core.js', 'models.js', 'analysis.js', 'iris.js', 'app.js', 'model.js', 'train.js', 'viz.js',
           'results.js', 'predict.js', 'pipe.js', 'export.js']
GOOGLE_FONTS = ('<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
                '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400..700&display=swap">')
LATIN = ('U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,'
         'U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD')
LATIN_EXT = ('U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,'
             'U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF')
def face(file, rng):
    return ('@font-face{font-family:"Inter";font-style:normal;font-weight:100 900;font-display:swap;'
            f'src:url(fonts/{file}) format("woff2-variations"),url(fonts/{file}) format("woff2");unicode-range:{rng}}}')
LOCAL_FONTS = '<style>' + face('inter-latin-wght-normal.woff2', LATIN) + face('inter-latin-ext-wght-normal.woff2', LATIN_EXT) + '</style>'
CSP = ("<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; "
       "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline'; "
       "font-src 'self' data:; img-src 'self' data: blob:; connect-src 'none'; object-src 'none'; base-uri 'none'\">")

def read(name):
    return (HERE / name).read_text(encoding='utf-8')

def build(release):
    html = read('shell.html').replace('/*BASE*/', read('base.css').strip())
    html = html.replace('<!--FONTS-->', LOCAL_FONTS if release else GOOGLE_FONTS)
    if release:
        html = html.replace('<meta name="claude:search"', '<meta name="description"')
        html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n' + CSP, 1)
    html = html.replace('<!--PAGES-->', ''.join(read(p) for p in PAGES))
    return html.replace('/*JS*/', '\n'.join(read(s) for s in SCRIPTS))

if __name__ == '__main__':
    args = sys.argv[1:]
    hosted = '--hosted' in args
    if hosted:
        out = Path(args[args.index('--hosted') + 1])
    elif '--out' in args:
        out = Path(args[args.index('--out') + 1])
    else:
        out = HERE.parent / 'index.html'
    html = build(release=not hosted)
    out.write_text(html, encoding='utf-8')
    print(f'wrote {out} ({len(html):,} characters)')
