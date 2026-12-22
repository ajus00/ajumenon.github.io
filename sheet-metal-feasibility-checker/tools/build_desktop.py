"""Builds the Windows app desktop/dist/SheetMetalChecker.exe from the web app in app/.

    python tools/build.py            # first: app/index.html from src/
    python tools/build_desktop.py    # then: desktop/web and the .exe, on Windows, Linux or macOS
    python tools/build_desktop.py --web-only

Needs Go 1.22 or newer. The page is made independent of the internet: three.js and the Inter font come
from the npm registry in fixed versions, are checked against the hashes below and end up inside the .exe.
"""
import argparse
import base64
import hashlib
import io
import os
import pathlib
import re
import shutil
import subprocess
import tarfile
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
APP, DESK = ROOT / "app", ROOT / "desktop"
WEB, CACHE, DIST = DESK / "web", DESK / ".cache", DESK / "dist"
WINRES = "github.com/tc-hib/go-winres@v0.3.3"

NPM = "https://registry.npmjs.org/"
PACKAGES = {
    "three": ("three/-/three-0.147.0.tgz",
              "LPTOslYQXFkmvceQjFTNnVVli2LaVF6C99Pv34fJypp8NbQLbTlu3KinZ0zURghS5zEehK+VQyvWuPZ/Sm8fzw=="),
    "inter": ("@fontsource-variable/inter/-/inter-5.3.2.tgz",
              "uCZvVMkXSHx/ZIfx4ahVFFH1iyI+Lm2utPI5X12NXXfoAjWBm50tC6N9clm5vBrAl0Fm0sa5Vrnr1qYGcEs67A=="),
}
CDN = "https://cdn.jsdelivr.net/npm/three@0.147.0/"
SUBSETS = ("latin", "latin-ext", "greek")


def package(name):
    """The files of an npm package as {path: bytes}, checked against its hash."""
    path, sha512 = PACKAGES[name]
    file = CACHE / path.rsplit("/", 1)[1]
    if not file.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(NPM + path, timeout=60) as r:
            file.write_bytes(r.read())
    data = file.read_bytes()
    if base64.b64encode(hashlib.sha512(data).digest()).decode() != sha512:
        file.unlink()
        raise SystemExit(f"{file.name} does not match its hash and was removed; try again")
    with tarfile.open(fileobj=io.BytesIO(data)) as tar:
        return {m.name.split("/", 1)[1]: tar.extractfile(m).read() for m in tar if m.isfile()}


def write(file, text):
    """The same bytes on every system, so that the same source always gives the same .exe."""
    file.write_text(text, encoding="utf-8", newline="\n")


def swap(html, old, new):
    if html.count(old) != 1:
        raise SystemExit(f"app/index.html: expected once, found {html.count(old)} times: {old}")
    return html.replace(old, new)


def go_licenses():
    """The licence texts of the Go modules that end up in the .exe."""
    out = []
    for mod in ("github.com/wailsapp/go-webview2", "golang.org/x/sys"):
        path = subprocess.run(["go", "list", "-m", "-f", "{{.Dir}}", mod], cwd=DESK, check=True,
                              capture_output=True, text=True).stdout.strip()
        out.append((mod, (pathlib.Path(path) / "LICENSE").read_text(encoding="utf-8")))
    return out


def build_web():
    if WEB.exists():
        shutil.rmtree(WEB)
    shutil.copytree(APP, WEB, ignore=shutil.ignore_patterns("package.json"))
    three, inter = package("three"), package("inter")
    (WEB / "lib/three.min.js").write_bytes(three["build/three.min.js"])
    (WEB / "lib/OrbitControls.js").write_bytes(three["examples/js/controls/OrbitControls.js"])
    (WEB / "fonts").mkdir()
    ranges = dict(re.findall(r"/\* inter-([a-z-]+)-opsz-normal \*/.*?unicode-range: ([^;]+);", inter["opsz.css"].decode(), re.S))
    css = []
    for sub in SUBSETS:
        name = f"inter-{sub}-opsz-normal.woff2"
        (WEB / "fonts" / name).write_bytes(inter["files/" + name])
        css.append(f"@font-face{{font-family:Inter;font-style:normal;font-display:swap;font-weight:100 900;"
                   f"src:url({name}) format('woff2');unicode-range:{ranges[sub]}}}")
    write(WEB / "fonts/inter.css", "\n".join(css) + "\n")

    html = (APP / "index.html").read_text(encoding="utf-8")
    html, n = re.subn(r'<link rel="preconnect" href="https://fonts\.googleapis\.com">.*?\n<link rel="stylesheet" '
                      r'href="https://fonts\.googleapis\.com[^"]*">', '<link rel="stylesheet" href="fonts/inter.css">', html)
    if n != 1:
        raise SystemExit("app/index.html: font links not found")
    html = swap(html, '<link rel="stylesheet" href="fonts/inter.css">',
                '<link rel="stylesheet" href="fonts/inter.css">\n<link rel="icon" href="favicon.svg">')
    shutil.copy(ROOT / "assets/favicon.svg", WEB / "favicon.svg")
    html = swap(html, CDN + "build/three.min.js", "lib/three.min.js")
    html = swap(html, CDN + "examples/js/controls/OrbitControls.js", "lib/OrbitControls.js")
    html = swap(html, '<script type="module" src="js/app.js"></script>',
                '<script src="desktop.js"></script>\n<script type="module" src="js/app.js"></script>')
    html = swap(html, "Geometry is read in your browser; the STEP file is not uploaded.",
                'Everything runs on this computer; nothing is sent over the internet. <a href="licenses.txt">Licences</a>')
    if left := re.findall(r'(?:src|href)="(https?://[^"]*\.(?:js|css|woff2?)[^"]*)"', html):
        raise SystemExit(f"still loaded from the internet: {left}")
    write(WEB / "index.html", html)

    parts = [("Sheet Metal Feasibility Checker", (ROOT / "LICENSE").read_text(encoding="utf-8")),
             ("three.js 0.147.0", three["LICENSE"].decode()), ("Inter font", inter["LICENSE"].decode()),
             ("earcut 2.2.4 (ISC) and polygon-clipping 0.15.7 (MIT)",
              "https://github.com/mapbox/earcut\nCopyright (c) 2016, Mapbox\n\nPermission to use, copy, modify, and/or "
              "distribute this software for any purpose with or without fee is hereby granted, provided that the above "
              "copyright notice and this permission notice appear in all copies.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\" "
              "AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF "
              "MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR "
              "CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN "
              "ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR "
              "PERFORMANCE OF THIS SOFTWARE.\n\nhttps://github.com/mfogel/polygon-clipping\nCopyright (c) 2018 Mike "
              "Fogel, MIT licence (same terms as above)"), *go_licenses()]
    write(WEB / "licenses.txt", "\n\n\n".join(f"{name}\n{'=' * len(name)}\n\n{text.strip()}" for name, text in parts) + "\n")
    size = sum(p.stat().st_size for p in WEB.rglob("*") if p.is_file())
    print(f"desktop/web: {sum(1 for p in WEB.rglob('*') if p.is_file())} files, {size / 1e6:.1f} MB")


def version():
    return re.search(r'__version__ = "([\d.]+)"',
                     (ROOT / "python/sheetmetal_checker/__init__.py").read_text(encoding="utf-8")).group(1)


def build_exe():
    v = version()
    subprocess.run(["go", "run", WINRES, "make", "--arch", "amd64", "--in", "winres/winres.json", "--out", "rsrc",
                    "--file-version", v, "--product-version", v], cwd=DESK, check=True)
    DIST.mkdir(exist_ok=True)
    exe = DIST / "SheetMetalChecker.exe"
    subprocess.run(["go", "build", "-trimpath", "-buildvcs=false", "-ldflags", "-H windowsgui", "-o", str(exe), "."], cwd=DESK, check=True,
                   env={**os.environ, "GOOS": "windows", "GOARCH": "amd64", "CGO_ENABLED": "0"})
    data = exe.read_bytes()
    print(f"desktop/dist/{exe.name}: version {v}, {len(data) / 1e6:.1f} MB\nSHA-256 {hashlib.sha256(data).hexdigest()}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--web-only", action="store_true", help="prepare desktop/web without building the .exe")
    args = ap.parse_args()
    build_web()
    if not args.web_only:
        build_exe()
