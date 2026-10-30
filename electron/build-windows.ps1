$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $projectRoot
$pyLauncher = Get-Command py -ErrorAction SilentlyContinue
$python = Get-Command python -ErrorAction SilentlyContinue
if ($pyLauncher) { $pythonCommand = $pyLauncher.Source; $pythonPrefix = @('-3') }
elseif ($python) { $pythonCommand = $python.Source; $pythonPrefix = @() }
else { throw 'Python 3 is required once on the developer machine to build the sidecar. End users do not need Python.' }
& $pythonCommand @pythonPrefix -m pip install -r (Join-Path $projectRoot 'src/local-tool/requirements-build.txt')
if ($LASTEXITCODE -ne 0) { throw 'Could not install PyInstaller.' }
$sidecarOutput = Join-Path $projectRoot 'build/zalo-sidecar'
$sidecarWork = Join-Path $projectRoot 'build/pyinstaller-work'
$sidecarSpec = Join-Path $projectRoot 'build/pyinstaller-spec'
New-Item -ItemType Directory -Force -Path $sidecarOutput, $sidecarWork, $sidecarSpec | Out-Null
& $pythonCommand @pythonPrefix -m PyInstaller --clean --noconfirm --onefile --noconsole --name zalo_draft_tool --distpath $sidecarOutput --workpath $sidecarWork --specpath $sidecarSpec (Join-Path $projectRoot 'src/local-tool/zalo_draft_tool.py')
if ($LASTEXITCODE -ne 0) { throw 'Could not package the Python tool.' }
npm run desktop:package:win
if ($LASTEXITCODE -ne 0) { throw 'Could not create the Electron installer.' }
Write-Host ''
Write-Host ('Build complete. Installer folder: ' + (Join-Path $projectRoot 'release/zalo-desktop-0.1.1'))