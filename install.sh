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

# --- branding -----------------------------------------------------------------
# The fork already defaults `theme.dark` to castiron; this only moves an install
# that upstream's wizard set to `titanium`, and sets the terminal title prefix
# when the user has none. A theme or prefix the user chose is left alone.
configured() {
	"$HOME_DIR/$asset" config get "$1" 2>/dev/null || true
}
theme="$(configured theme.dark)"
if [ -z "$theme" ] || [ "$theme" = "titanium" ] || [ "$theme" = "castiron" ]; then
	"$HOME_DIR/$asset" config set theme.dark castiron >/dev/null 2>&1 || true
fi
if [ -z "$(configured tui.titlePrefix)" ]; then
	"$HOME_DIR/$asset" config set tui.titlePrefix CastIron >/dev/null 2>&1 || true
fi

# --- report -------------------------------------------------------------------
printf 'castiron: installed %s\n' "$HOME_DIR/$asset"
printf 'castiron: linked %s\n' "$BIN_DIR/castiron"
case ":$PATH:" in
*":$BIN_DIR:"*) ;;
*) printf 'castiron: %s is not on PATH — add it:\n    export PATH="%s:$PATH"\n' "$BIN_DIR" "$BIN_DIR" ;;
esac
printf 'castiron: run `castiron` to start a session\n'
