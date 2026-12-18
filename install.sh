#!/bin/sh
# Install the CastIron CLI.
#
#   curl -fsSL https://raw.githubusercontent.com/algochad/castiron/main/install.sh | sh
#
# CastIron is the omp fork with the CastIron look, the Nexum (Dialagram) router
# and the built-in `castiron` model-role preset. The binary is a self-contained
# build of that fork, so nothing else is required — no node, no bun.
# Run `sh -s -- --help` for the options.
set -eu

REPO="algochad/omp-castiron"
BASE="${CASTIRON_RELEASE_BASE:-https://github.com/$REPO/releases}"
HOME_DIR="${CASTIRON_HOME:-$HOME/.local/share/castiron}"
BIN_DIR="${CASTIRON_BIN_DIR:-$HOME/.local/bin}"
VERSION=""

die() {
	printf 'castiron: %s\n' "$1" >&2
	exit 1
}

usage() {
	cat <<'EOF'
Install the CastIron CLI.

  curl -fsSL https://raw.githubusercontent.com/algochad/castiron/main/install.sh | sh

Options (pass after `sh -s --`):
  --version <tag>   install a pinned release (default: the latest one)
  --home <dir>      install root (default: $CASTIRON_HOME, else ~/.local/share/castiron)
  --bin-dir <dir>   where the `castiron` symlink goes (default: $CASTIRON_BIN_DIR, else ~/.local/bin)
  -h, --help        show this help

Environment:
  CASTIRON_HOME, CASTIRON_BIN_DIR   same as --home / --bin-dir
  CASTIRON_RELEASE_BASE             mirror base URL for the release assets
                                    (default: https://github.com/algochad/omp-castiron/releases)

Only linux-x64 is published; other platforms are refused.
On Omarchy, the active desktop theme is also followed automatically.
EOF
}

while [ $# -gt 0 ]; do
	case "$1" in
	--version)
		[ $# -ge 2 ] || die "--version needs a tag"
		VERSION="$2"
		shift 2
		;;
	--home)
		[ $# -ge 2 ] || die "--home needs a directory"
		HOME_DIR="$2"
		shift 2
		;;
	--bin-dir)
		[ $# -ge 2 ] || die "--bin-dir needs a directory"
		BIN_DIR="$2"
		shift 2
		;;
	-h | --help)
		usage
		exit 0
		;;
	*)
		die "unknown option: $1 (try --help)"
		;;
	esac
done

# --- platform -----------------------------------------------------------------
os="$(uname -s)"
arch="$(uname -m)"
[ "$os" = "Linux" ] || die "only Linux is published (this is $os); build the fork from source instead"
case "$arch" in
x86_64 | amd64) asset="castiron-linux-x64" ;;
*) die "only x86_64 is published (this is $arch); build the fork from source instead" ;;
esac

command -v curl >/dev/null 2>&1 || die "curl is required"

if [ -n "$VERSION" ]; then
	url="$BASE/download/$VERSION/$asset"
else
	url="$BASE/latest/download/$asset"
fi

# --- download + verify --------------------------------------------------------
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT INT TERM

printf 'castiron: downloading %s\n' "$asset"
curl -fsSL --retry 3 -o "$tmp/$asset" "$url" || die "download failed: $url"
curl -fsSL --retry 3 -o "$tmp/$asset.sha256" "$url.sha256" || die "checksum download failed: $url.sha256"

expected="$(cut -d' ' -f1 <"$tmp/$asset.sha256")"
[ -n "$expected" ] || die "empty checksum file: $url.sha256"
if command -v sha256sum >/dev/null 2>&1; then
	actual="$(sha256sum "$tmp/$asset" | cut -d' ' -f1)"
elif command -v shasum >/dev/null 2>&1; then
	actual="$(shasum -a 256 "$tmp/$asset" | cut -d' ' -f1)"
else
	die "no sha256sum or shasum to verify the download"
fi
[ "$actual" = "$expected" ] || die "checksum mismatch: expected $expected, got $actual"

# --- install ------------------------------------------------------------------
mkdir -p "$HOME_DIR" "$BIN_DIR"
# Copy then rename, so a running session keeps the inode it already mapped.
cp "$tmp/$asset" "$HOME_DIR/$asset.new"
chmod 755 "$HOME_DIR/$asset.new"
mv -f "$HOME_DIR/$asset.new" "$HOME_DIR/$asset"
ln -sfn "$HOME_DIR/$asset" "$BIN_DIR/castiron"

# --- omarchy ------------------------------------------------------------------
# On Omarchy, follow the desktop theme: install an Omarchy template that renders
# the full omp token set into the current theme, and a theme-set hook that copies
# it into omp's custom themes as `omarchy-system`.
omarchy_theme_dir="$HOME/.local/state/omarchy/current/theme"
omarchy_synced=""
if [ -d "$omarchy_theme_dir" ]; then
	mkdir -p "$HOME/.config/omarchy/themed" "$HOME/.config/omarchy/hooks/theme-set.d"
	tpl_tmp="$(mktemp "$HOME/.config/omarchy/themed/.omp.XXXXXX")"
	cat >"$tpl_tmp" <<'TPL'
{
  "name": "omarchy-system",
  "vars": {
    "background": "{{ background }}",
    "foreground": "{{ foreground }}",
    "accent": "{{ accent }}",
    "selectionBackground": "{{ selection_background }}",
    "selectionForeground": "{{ selection_foreground }}",
    "selectedBackground": "{{ mix background accent 22% }}",
    "panel": "{{ mix background foreground 6% }}",
    "panelAlt": "{{ mix background foreground 10% }}",
    "panelPending": "{{ mix background accent 12% }}",
    "panelSuccess": "{{ mix background green 12% }}",
    "panelError": "{{ mix background red 12% }}",
    "border": "{{ mix background foreground 30% }}",
    "borderMuted": "{{ mix background foreground 20% }}",
    "mutedText": "{{ mix foreground background 34% }}",
    "dimText": "{{ mix foreground background 52% }}",
    "color0": "{{ background }}",
    "color1": "{{ red }}",
    "color2": "{{ green }}",
    "color3": "{{ yellow }}",
    "color4": "{{ blue }}",
    "color5": "{{ magenta }}",
    "color6": "{{ cyan }}",
    "color7": "{{ foreground }}",
    "color8": "{{ muted }}",
    "color9": "{{ bright_red }}",
    "color10": "{{ bright_green }}",
    "color11": "{{ bright_yellow }}",
    "color12": "{{ bright_blue }}",
    "color13": "{{ bright_magenta }}",
    "color14": "{{ bright_cyan }}",
    "color15": "{{ bright_foreground }}"
  },
  "colors": {
    "accent": "accent",
    "border": "border",
    "borderAccent": "accent",
    "borderMuted": "borderMuted",
    "success": "color2",
    "error": "color1",
    "warning": "color3",
    "muted": "mutedText",
    "dim": "dimText",
    "text": "foreground",
    "assistantMessageText": "foreground",
    "thinkingText": "dimText",
    "selectedBg": "selectedBackground",
    "userMessageBg": "panel",
    "userMessageText": "foreground",
    "customMessageBg": "panelAlt",
    "customMessageText": "foreground",
    "customMessageLabel": "accent",
    "toolPendingBg": "panelPending",
    "toolSuccessBg": "panelSuccess",
    "toolErrorBg": "panelError",
    "toolTitle": "accent",
    "toolOutput": "foreground",
    "mdHeading": "color5",
    "mdLink": "accent",
    "mdLinkUrl": "color6",
    "mdCode": "color6",
    "mdCodeBlock": "foreground",
    "mdCodeBlockBorder": "borderMuted",
    "mdQuote": "mutedText",
    "mdQuoteBorder": "borderMuted",
    "mdHr": "borderMuted",
    "mdListBullet": "color5",
    "toolDiffAdded": "color2",
    "toolDiffRemoved": "color1",
    "toolDiffContext": "mutedText",
    "syntaxComment": "dimText",
    "syntaxKeyword": "color5",
    "syntaxFunction": "color4",
    "syntaxVariable": "accent",
    "syntaxString": "color2",
    "syntaxNumber": "color3",
    "syntaxType": "color4",
    "syntaxOperator": "color5",
    "syntaxPunctuation": "mutedText",
    "thinkingOff": "borderMuted",
    "thinkingMinimal": "accent",
    "thinkingLow": "accent",
    "thinkingMedium": "accent",
    "thinkingHigh": "accent",
    "thinkingXhigh": "accent",
    "thinkingMax": "color1",
    "thinkingPersistent": "accent",
    "bashMode": "color3",
    "pythonMode": "color4",
    "btwMode": "accent",
    "statusLineBg": "panel",
    "statusLineSep": "border",
    "statusLineModel": "accent",
    "statusLinePath": "color6",
    "statusLineGitClean": "color2",
    "statusLineGitDirty": "color3",
    "statusLineContext": "color5",
    "statusLineSpend": "color6",
    "statusLineStaged": "color2",
    "statusLineDirty": "color3",
    "statusLineUntracked": "color1",
    "statusLineOutput": "mutedText",
    "statusLineCost": "color4",
    "statusLineSubagents": "accent"
  },
  "export": {
    "pageBg": "{{ background }}",
    "cardBg": "{{ mix background foreground 6% }}",
    "infoBg": "{{ mix background foreground 10% }}"
  },
  "terminal": {
    "background": "{{ background }}",
    "foreground": "{{ foreground }}",
    "chrome": "{{ mix background foreground 2% }}",
    "widget": "{{ mix background foreground 10% }}",
    "ansi": [
      "{{ background }}",
      "{{ red }}",
      "{{ green }}",
      "{{ yellow }}",
      "{{ blue }}",
      "{{ magenta }}",
      "{{ cyan }}",
      "{{ foreground }}",
      "{{ muted }}",
      "{{ bright_red }}",
      "{{ bright_green }}",
      "{{ bright_yellow }}",
      "{{ bright_blue }}",
      "{{ bright_magenta }}",
      "{{ bright_cyan }}",
      "{{ bright_foreground }}"
    ]
  }
}
TPL
	chmod 644 "$tpl_tmp"
	mv -f "$tpl_tmp" "$HOME/.config/omarchy/themed/omp.json.tpl"

	hook="$HOME/.config/omarchy/hooks/theme-set.d/50-castiron-sync"
	hook_tmp="$(mktemp "$HOME/.config/omarchy/hooks/theme-set.d/.castiron.XXXXXX")"
	cat >"$hook_tmp" <<'HOOK'
#!/bin/sh
# Copy the Omarchy theme CastIron rendered into omp's custom themes directory.
set -eu
src="$HOME/.local/state/omarchy/current/theme/omp.json"
themes_dir="${PI_CODING_AGENT_DIR:-$HOME/.omp/agent}/themes"
[ -f "$src" ] || exit 0
mkdir -p "$themes_dir"
tmp="$(mktemp "$themes_dir/.omarchy-system.XXXXXX")"
trap 'rm -f "$tmp"' EXIT INT TERM
cp "$src" "$tmp"
chmod 644 "$tmp"
mv -f "$tmp" "$themes_dir/omarchy-system.json"
HOOK
	chmod 755 "$hook_tmp"
	mv -f "$hook_tmp" "$hook"

	# Render the template for the current theme (also runs the hook), then make
	# sure the theme is synced even if the refresh could not run.
	if command -v omarchy >/dev/null 2>&1; then
		omarchy theme refresh >/dev/null 2>&1 || true
	fi
	sh "$hook" 2>/dev/null || true
	omp_themes_dir="${PI_CODING_AGENT_DIR:-$HOME/.omp/agent}/themes"
	if [ -f "$omp_themes_dir/omarchy-system.json" ]; then
		omarchy_synced=1
	fi
fi

# --- branding -----------------------------------------------------------------
# The fork already defaults `theme.dark` to castiron; this only moves an install
# that upstream's wizard set to `titanium`, and sets the terminal title prefix
# when the user has none. On Omarchy, `omarchy-system` is the owned default
# instead. A theme or prefix the user chose is left alone.
configured() {
	"$HOME_DIR/$asset" config get "$1" 2>/dev/null || true
}
theme="$(configured theme.dark)"
if [ -n "$omarchy_synced" ]; then
	if [ -z "$theme" ] || [ "$theme" = "titanium" ] || [ "$theme" = "castiron" ] || [ "$theme" = "omarchy-system" ]; then
		"$HOME_DIR/$asset" config set theme.dark omarchy-system >/dev/null 2>&1 || true
		light="$(configured theme.light)"
		if [ -z "$light" ] || [ "$light" = "light" ] || [ "$light" = "titanium" ] || [ "$light" = "castiron" ] || [ "$light" = "omarchy-system" ]; then
			"$HOME_DIR/$asset" config set theme.light omarchy-system >/dev/null 2>&1 || true
		fi
	fi
elif [ -z "$theme" ] || [ "$theme" = "titanium" ] || [ "$theme" = "castiron" ]; then
	"$HOME_DIR/$asset" config set theme.dark castiron >/dev/null 2>&1 || true
fi
if [ -z "$(configured tui.titlePrefix)" ]; then
	"$HOME_DIR/$asset" config set tui.titlePrefix CastIron >/dev/null 2>&1 || true
fi

# --- report -------------------------------------------------------------------
printf 'castiron: installed %s\n' "$HOME_DIR/$asset"
printf 'castiron: linked %s\n' "$BIN_DIR/castiron"
if [ -n "$omarchy_synced" ]; then
	printf 'castiron: following the Omarchy theme\n'
fi
case ":$PATH:" in
*":$BIN_DIR:"*) ;;
*) printf 'castiron: %s is not on PATH — add it:\n    export PATH="%s:$PATH"\n' "$BIN_DIR" "$BIN_DIR" ;;
esac
printf 'castiron: run `castiron` to start a session\n'
