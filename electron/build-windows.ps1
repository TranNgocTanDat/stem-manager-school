$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $projectRoot
$appVersion = (Get-Content (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json).version
$python = Get-Command python -ErrorAction SilentlyContinue
$pyLauncher = Get-Command py -ErrorAction SilentlyContinue
$tesseractHome = $env:STEM_TESSERACT_HOME
if (-not $tesseractHome) {
    foreach ($programFiles in @($env:ProgramFiles, ${env:ProgramFiles(x86)})) {
        if ($programFiles) {
            $candidate = Join-Path $programFiles 'Tesseract-OCR'
            if (Test-Path (Join-Path $candidate 'tesseract.exe')) { $tesseractHome = $candidate; break }
        }
    }
}
if (-not $tesseractHome -or -not (Test-Path (Join-Path $tesseractHome 'tesseract.exe'))) {
    throw 'Tesseract OCR is required to build the Windows tool. Install Tesseract with Vietnamese and English data, or set STEM_TESSERACT_HOME to its installation folder.'
}
$sourceTessdata = Join-Path $tesseractHome 'tessdata'
if (-not (Test-Path (Join-Path $sourceTessdata 'eng.traineddata'))) {
    throw 'Tesseract language data is missing: eng.traineddata.'
}
$sourceVietnameseModel = $env:STEM_TESSERACT_VIE_DATA
if (-not $sourceVietnameseModel) {
    $preferredVietnameseModel = Join-Path $projectRoot 'build/ocr-models/vie.traineddata'
    if (Test-Path $preferredVietnameseModel) { $sourceVietnameseModel = $preferredVietnameseModel }
    else { $sourceVietnameseModel = Join-Path $sourceTessdata 'vie.traineddata' }
}
if (-not (Test-Path $sourceVietnameseModel)) {
    throw 'Tesseract language data is missing: vie.traineddata. Install it or set STEM_TESSERACT_VIE_DATA to the Vietnamese traineddata file.'
}
$pythonCommand = $null
$pythonPrefix = @()
if ($python) { $pythonCommand = $python.Source }
elseif ($pyLauncher) { $pythonCommand = $pyLauncher.Source; $pythonPrefix = @('-3') }
if (-not $pythonCommand) { throw 'Python 3 is required once on the developer machine to build the sidecar. End users do not need Python.' }
& $pythonCommand @pythonPrefix -m pip install -r (Join-Path $projectRoot 'src/local-tool/requirements-build.txt')
if ($LASTEXITCODE -ne 0) { throw 'Could not install PyInstaller.' }
$sidecarOutput = Join-Path $projectRoot ('build/zalo-sidecar-' + $appVersion)
$sidecarWork = Join-Path $projectRoot 'build/pyinstaller-work'
$sidecarSpec = Join-Path $projectRoot 'build/pyinstaller-spec'
$tesseractOutput = Join-Path $projectRoot 'build/tesseract'
New-Item -ItemType Directory -Force -Path $sidecarOutput, $sidecarWork, $sidecarSpec | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $tesseractOutput 'tessdata') | Out-Null
Copy-Item -LiteralPath (Join-Path $tesseractHome 'tesseract.exe') -Destination $tesseractOutput -Force
Get-ChildItem -LiteralPath $tesseractHome -Filter '*.dll' -File | Copy-Item -Destination $tesseractOutput -Force
Copy-Item -LiteralPath (Join-Path $sourceTessdata 'eng.traineddata') -Destination (Join-Path $tesseractOutput 'tessdata') -Force
Copy-Item -LiteralPath $sourceVietnameseModel -Destination (Join-Path $tesseractOutput 'tessdata/vie.traineddata') -Force
foreach ($configFolder in @('configs', 'tessconfigs')) {
    $sourceConfig = Join-Path $sourceTessdata $configFolder
    if (Test-Path $sourceConfig) { Copy-Item -LiteralPath $sourceConfig -Destination (Join-Path $tesseractOutput 'tessdata') -Recurse -Force }
}
& $pythonCommand @pythonPrefix -m PyInstaller --clean --noconfirm --onefile --console --name zalo_draft_tool --distpath $sidecarOutput --workpath $sidecarWork --specpath $sidecarSpec (Join-Path $projectRoot 'src/local-tool/zalo_draft_tool.py')
if ($LASTEXITCODE -ne 0) { throw 'Could not package the Python tool.' }
npm run desktop:package:win
if ($LASTEXITCODE -ne 0) { throw 'Could not create the Electron installer.' }
Write-Host ''
Write-Host ('Build complete. Installer folder: ' + (Join-Path $projectRoot ('release/zalo-desktop-' + $appVersion)))
