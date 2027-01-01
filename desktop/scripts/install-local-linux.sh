#!/bin/bash
# Install CastIron Desktop for the current user on Linux.
#
# CastIron Desktop is the native Tern desktop with the CastIron workspace
# plugin: Tern's daemon and GPU-rendered window are the app; the plugin adds
# CastIron's workspaces and CastIron sessions in Tern's sidebar.
#
# Install with curl (installs Tern, CastIron CLI and the CastIron plugin):
#
#   curl -fsSL https://raw.githubusercontent.com/algochad/castiron/main/desktop/scripts/install-local-linux.sh | bash
#
# Or from a checkout of this repository:
#
#   cd desktop && bash scripts/install-local-linux.sh
#
# Installs:
#   Tern (from tern.sh) when no `tern` is found
#   CastIron CLI when `castiron` is not on PATH
#   ~/.config/tern/plugins/castiron          (CastIron workspace panel)
#   ~/.config/tern/settings.json             (Tiles layout with top bar, vertical tabs/sidebar, idle hibernate)
#   ~/.local/bin/castiron-desktop            (launcher)
#   ~/.local/share/applications/castiron-desktop.desktop
#   ~/.local/share/icons/hicolor/512x512/apps/castiron-desktop.png
set -euo pipefail

REPO_SLUG="algochad/castiron"
REF="${CASTIRON_DESKTOP_REF:-main}"
RAW_BASE="https://raw.githubusercontent.com/$REPO_SLUG/$REF"
ARCHIVE_URL="https://github.com/$REPO_SLUG/archive/refs/heads/$REF.tar.gz"
if [ -n "${CASTIRON_DESKTOP_ARCHIVE_URL:-}" ]; then
  ARCHIVE_URL="$CASTIRON_DESKTOP_ARCHIVE_URL"
elif [[ "$REF" == v* ]]; then
  ARCHIVE_URL="https://github.com/$REPO_SLUG/archive/refs/tags/$REF.tar.gz"
fi

SELF="${BASH_SOURCE[0]:-}"
SCRIPT_DIR=""
if [ -n "$SELF" ] && [ -f "$SELF" ]; then
  SCRIPT_DIR="$(cd "$(dirname "$SELF")" && pwd)"
fi

APP_ID="castiron-desktop"
BIN_DIR="${CASTIRON_DESKTOP_BIN_DIR:-$HOME/.local/bin}"
DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}"
APPS_DIR="$DATA_DIR/applications"
ICON_DIR="$DATA_DIR/icons/hicolor/512x512/apps"
TERNS_DIR="$CONFIG_DIR/tern"
PLUGIN_DIR="$TERNS_DIR/plugins/castiron"

PLUGIN_SRC=""
ICON_SRC=""
CLI_INSTALLER=""
TMP_DIR=""
cleanup() {
  if [ -n "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR"
  fi
}
trap cleanup EXIT

if [ -n "$SCRIPT_DIR" ] && [ -d "$SCRIPT_DIR/../native/plugins/castiron" ]; then
  DESKTOP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
  REPO_DIR="$(cd "$DESKTOP_DIR/.." && pwd)"
  PLUGIN_SRC="$DESKTOP_DIR/native/plugins/castiron"
  ICON_SRC="$DESKTOP_DIR/resources/icons/icon-512.png"
  if [ -f "$REPO_DIR/install.sh" ]; then
    CLI_INSTALLER="$REPO_DIR/install.sh"
  fi
else
  command -v curl >/dev/null 2>&1 || { echo "curl is required to install CastIron Desktop" >&2; exit 1; }
  command -v tar >/dev/null 2>&1 || { echo "tar is required to install CastIron Desktop" >&2; exit 1; }
  TMP_DIR="$(mktemp -d)"
  echo "Downloading CastIron Desktop..."
  if ! curl -fsSL "$ARCHIVE_URL" | tar -xz -C "$TMP_DIR"; then
    echo "Could not download CastIron Desktop from $ARCHIVE_URL" >&2
    exit 1
  fi
  SRC_DIR="$TMP_DIR/castiron-$REF"
  if [ ! -d "$SRC_DIR" ]; then
    SRC_DIR="$(find "$TMP_DIR" -mindepth 1 -maxdepth 1 -type d -print -quit)"
  fi
  PLUGIN_SRC="$SRC_DIR/desktop/native/plugins/castiron"
  ICON_SRC="$SRC_DIR/desktop/resources/icons/icon-512.png"
  if [ -f "$SRC_DIR/install.sh" ]; then
    CLI_INSTALLER="$SRC_DIR/install.sh"
  fi
  if [ ! -d "$PLUGIN_SRC" ]; then
    echo "Downloaded CastIron Desktop is missing desktop/native/plugins/castiron" >&2
    exit 1
  fi
fi

tern_bin() {
  for candidate in "${CASTIRON_TERN:-}" "$HOME/.local/bin/tern" "$(command -v tern 2>/dev/null || true)"; do
    if [ -n "$candidate" ] && [ -x "$candidate" ]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}

if ! TERN_BIN="$(tern_bin)"; then
  command -v curl >/dev/null 2>&1 || { echo "curl is required to install Tern" >&2; exit 1; }
  echo "Installing Tern..."
  curl -fsSL https://stencil.so/tern.sh | sh
  TERN_BIN="$(tern_bin)" || { echo "Tern installer finished without a tern binary" >&2; exit 1; }
fi

if ! command -v castiron >/dev/null 2>&1 && [ ! -x "$BIN_DIR/castiron" ]; then
  echo "Installing the CastIron CLI..."
  if [ -n "$CLI_INSTALLER" ] && [ -f "$CLI_INSTALLER" ]; then
    sh "$CLI_INSTALLER"
  else
    command -v curl >/dev/null 2>&1 || { echo "curl is required to install the CastIron CLI" >&2; exit 1; }
    curl -fsSL "$RAW_BASE/install.sh" | sh
  fi
fi

mkdir -p "$BIN_DIR" "$APPS_DIR" "$ICON_DIR" "$(dirname "$PLUGIN_DIR")"

# The plugin is a plain directory Tern reads from the config folder. Replace a
# previous copy or link so reinstalls always land the packaged version.
rm -rf "$PLUGIN_DIR" "$PLUGIN_DIR.path"
cp -a "$PLUGIN_SRC" "$PLUGIN_DIR"

if command -v jq >/dev/null 2>&1; then
  mkdir -p "$TERNS_DIR"
  settings="$TERNS_DIR/settings.json"
  [ -f "$settings" ] || printf '{}\n' >"$settings"
  tmp="$(mktemp "$TERNS_DIR/.settings.XXXXXX")"
  if jq '
      (.hibernate // {}) as $h
      | .hibernate = ($h + {
          enabled: (if ($h | has("enabled")) then $h.enabled else true end),
          idle_minutes: (if ($h | has("idle_minutes")) then $h.idle_minutes else 5 end),
          visible_idle_minutes: (if ($h | has("visible_idle_minutes")) then $h.visible_idle_minutes else 10 end),
          min_rss_mb: (if ($h | has("min_rss_mb")) then $h.min_rss_mb else 100 end)
        })
      | .layout = (if has("layout") then .layout else "Tiles" end)
      | .tabs = (if has("tabs") then .tabs else "Vertical" end)
    ' "$settings" >"$tmp"; then
    chmod 644 "$tmp"
    mv -f "$tmp" "$settings"
  else
    rm -f "$tmp"
  fi
else
  echo "jq not found: add layout Tiles, tabs Vertical and hibernate defaults to $TERNS_DIR/settings.json by hand" >&2
fi

cat > "$BIN_DIR/$APP_ID" <<EOF
#!/bin/sh
# CastIron Desktop: Tern's native desktop with the CastIron workspace plugin.
exec "$TERN_BIN" "\$@"
EOF
chmod 755 "$BIN_DIR/$APP_ID"

if [ -n "$ICON_SRC" ] && [ -f "$ICON_SRC" ]; then
  install -m 644 "$ICON_SRC" "$ICON_DIR/$APP_ID.png" 2>/dev/null || true
fi

cat > "$APPS_DIR/$APP_ID.desktop" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=CastIron Desktop
Comment=CastIron workspaces and agents in Tern's native UI
Exec="$BIN_DIR/$APP_ID"
Icon=$ICON_DIR/$APP_ID.png
Terminal=false
Categories=Development;
StartupWMClass=so.stencil.tern
X-CastIron-Desktop-Generated=true
EOF

# The old Electron app's installed files are no longer part of the app.
rm -rf "$HOME/.local/lib/castiron-desktop"

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f "$DATA_DIR/icons/hicolor" >/dev/null 2>&1 || true
fi

if [ -x "$TERN_BIN" ]; then
  "$TERN_BIN" plugin reload castiron --window "" >/dev/null 2>&1 || true
fi

echo "CastIron Desktop installed."
echo "  runtime:  $TERN_BIN"
echo "  plugin:   $PLUGIN_DIR"
echo "  launcher: $BIN_DIR/$APP_ID"
echo "  menu:     $APPS_DIR/$APP_ID.desktop"
echo "Run: castiron-desktop"
