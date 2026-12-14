# Desktop program

`main.go` is a small Go program that embeds the complete simulator (`web/app.html`, built by `../build.py`) and
serves it on 127.0.0.1 to the default browser. It needs no installation and no network, and stops a few seconds after
the last browser tab is closed (`--keep` keeps it running).

```bash
python3 ../build.py      # refresh web/app.html from src/
./build.sh               # Windows (x64, Arm), macOS (Apple silicon, Intel), Linux into ../dist/release
```

On Windows without bash: `powershell -File build.ps1`. The release workflow adds the icon in `winres/icon.png` to
the Windows files with go-winres.
