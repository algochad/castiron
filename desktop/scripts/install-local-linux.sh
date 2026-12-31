#!/bin/bash
# Build CastIron Desktop and install it for the current user on Linux.
#
#   cd desktop
#   bash scripts/install-local-linux.sh
#
# Installs:
#   ~/.local/lib/castiron-desktop/CastIron Desktop  (Electron unpacked app)
#   ~/.local/bin/castiron-desktop                   (launcher)
#   ~/.local/share/applications/castiron-desktop.desktop
#   ~/.local/share/icons/hicolor/512x512/apps/castiron-desktop.png
set -euo pipefail

DESKTOP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_NAME="CastIron Desktop"
APP_EXE="castiron-desktop"
APP_ID="castiron-desktop"
INSTALL_DIR="${CASTIRON_DESKTOP_HOME:-$HOME/.local/lib/castiron-desktop}"
BIN_DIR="${CASTIRON_DESKTOP_BIN_DIR:-$HOME/.local/bin}"
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}"
APPS_DIR="$DATA_DIR/applications"
ICON_DIR="$DATA_DIR/icons/hicolor/512x512/apps"

cd "$DESKTOP_DIR"

if [ "${CASTIRON_DESKTOP_BUILD:-0}" = "1" ] || [ ! -x "release/linux-unpacked/$APP_EXE" ]; then
  command -v npm >/dev/null 2>&1 || { echo "npm is required to build CastIron Desktop" >&2; exit 1; }
  if [ ! -d node_modules ]; then
    npm ci --no-audit --no-fund
  fi
  npm run build
  npx electron-builder --linux dir
fi

SRC="$DESKTOP_DIR/release/linux-unpacked"
[ -x "$SRC/$APP_EXE" ] || { echo "Build output missing: $SRC/$APP_EXE" >&2; exit 1; }

mkdir -p "$INSTALL_DIR" "$BIN_DIR" "$APPS_DIR" "$ICON_DIR"
# Replace the app atomically enough for a user install: remove old files first.
rm -rf "$INSTALL_DIR"
cp -a "$SRC" "$INSTALL_DIR"

cat > "$BIN_DIR/$APP_ID" <<EOF
#!/bin/sh
exec "$INSTALL_DIR/$APP_EXE" --no-sandbox "\$@"
EOF
chmod 755 "$BIN_DIR/$APP_ID"

install -m 644 "$DESKTOP_DIR/resources/icons/icon-512.png" "$ICON_DIR/$APP_ID.png"

cat > "$APPS_DIR/$APP_ID.desktop" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=CastIron Desktop
Comment=Desktop GUI for the CastIron and oh-my-pi coding agents
Exec="$BIN_DIR/$APP_ID" %F
Icon=$ICON_DIR/$APP_ID.png
Terminal=false
Categories=Development;
StartupWMClass=$APP_ID
X-CastIron-Desktop-Generated=true
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f "$DATA_DIR/icons/hicolor" >/dev/null 2>&1 || true
fi

echo "CastIron Desktop installed."
echo "  binary:  $BIN_DIR/$APP_ID"
echo "  app:     $INSTALL_DIR/$APP_EXE"
echo "  launcher: $APPS_DIR/$APP_ID.desktop"
echo "Run: castiron-desktop"
