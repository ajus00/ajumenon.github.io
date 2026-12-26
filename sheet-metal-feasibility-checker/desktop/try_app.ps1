# Tries the finished .exe on Windows, the way a user meets it. Pictures and files go to desktop/dist/try.
#   powershell -ExecutionPolicy Bypass -File desktop/try_app.ps1
$ErrorActionPreference = 'Stop'
$exe = "$PSScriptRoot/dist/SheetMetalChecker.exe"
$out = "$PSScriptRoot/dist/try"
New-Item -ItemType Directory -Force $out | Out-Null
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

function Start-App([string[]]$options) {
    $p = if ($options) { Start-Process $exe -ArgumentList $options -PassThru } else { Start-Process $exe -PassThru }
    $null = $p.Handle # without this PowerShell forgets the exit code
    $p
}

# 1. The program goes through the sample part by itself, saves the strip, the die, the page to sign and the report, and ends.
$p = Start-App '--self-test', "`"$out`""
if (-not $p.WaitForExit(240000)) { $p.Kill(); throw 'The self-test did not end.' }
if (-not (Test-Path "$out/self-test.json")) { throw "No result, exit code $($p.ExitCode)." }
$result = Get-Content "$out/self-test.json" -Raw -Encoding utf8 | ConvertFrom-Json
$hash = (Get-FileHash $exe -Algorithm SHA256).Hash.ToLower()
Write-Host "::notice title=Self-test::exit code $($p.ExitCode), SHA-256 $hash, $($result | ConvertTo-Json -Compress)"
if ($p.ExitCode -ne 0) { throw 'The self-test found errors.' }
if (-not $result.in_window) { throw 'The app ran in a browser instead of its own window.' }
if (-not ($result.view3d -and $result.die3d)) { throw 'A 3D view is missing.' }
foreach ($f in 'faulty-strip.step', 'faulty-die-set.step', 'faulty-page-to-sign.html', 'faulty-feasibility-report.html') {
    if (-not (Test-Path "$out/$f")) { throw "$f was not saved." }
}

# 2. A user opens the window, looks at it and closes it.
$p = Start-App
Start-Sleep 15
$screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$picture = New-Object System.Drawing.Bitmap $screen.Width, $screen.Height
[System.Drawing.Graphics]::FromImage($picture).CopyFromScreen($screen.Location, [System.Drawing.Point]::Empty, $screen.Size)
$picture.Save("$out/window.png")
if (-not $p.CloseMainWindow()) { throw 'There is no window.' }
if (-not $p.WaitForExit(20000)) { $p.Kill(); throw 'The window did not close.' }
Write-Host "Window closed, exit code $($p.ExitCode)."
if ($p.ExitCode -ne 0) { throw 'The app ended with an error.' }
