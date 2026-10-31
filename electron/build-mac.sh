#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_ROOT"

case "$(uname -m)" in
  arm64) MAC_ARCH="arm64" ;;
  x86_64) MAC_ARCH="x64" ;;
  *) echo "Unsupported Mac architecture: $(uname -m)" >&2; exit 1 ;;
esac

PYTHON_BIN="${PYTHON_BIN:-python3}"
VENV_DIR="$PROJECT_ROOT/build/macos-build-venv"
"$PYTHON_BIN" -m venv "$VENV_DIR"
source "$VENV_DIR/bin/activate"
python -m pip install --upgrade pip
python -m pip install -r src/local-tool/requirements-build.txt

python -m PyInstaller --clean --noconfirm --onefile --console \
  --name zalo_draft_tool \
  --distpath build/zalo-sidecar-mac \
  --workpath build/pyinstaller-work-mac \
  --specpath build/pyinstaller-spec-mac \
  src/local-tool/zalo_draft_tool.py

npm run desktop:package:mac -- --"$MAC_ARCH"
echo "Build complete. Check release/zalo-desktop-mac-0.1.4 for the DMG."
