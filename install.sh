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

# --- tern-web -----------------------------------------------------------------
# The web client Tern embeds in CastIron Desktop: Stencil's Tern with a theme
# sync patch (github.com/algochad/tern), so the terminal panel follows the
# Omarchy theme. Without it Tern serves its stock client, which wears its own
# built-in themes.
tern_web_base="${CASTIRON_TERN_WEB_BASE:-https://github.com/algochad/tern/releases/download/tern-web-1.0.8}"
tern_web_dir="$HOME_DIR/tern-web"
tern_web_installed=""
if curl -fsSL --retry 2 -o "$tmp/tern-web.tar.gz" "$tern_web_base/tern-web.tar.gz" 2>/dev/null &&
	curl -fsSL --retry 2 -o "$tmp/tern-web.tar.gz.sha256" "$tern_web_base/tern-web.tar.gz.sha256" 2>/dev/null; then
	expected_web="$(cut -d' ' -f1 <"$tmp/tern-web.tar.gz.sha256")"
	if command -v sha256sum >/dev/null 2>&1; then
		actual_web="$(sha256sum "$tmp/tern-web.tar.gz" | cut -d' ' -f1)"
	else
		actual_web="$(shasum -a 256 "$tmp/tern-web.tar.gz" | cut -d' ' -f1)"
	fi
	if [ -n "$expected_web" ] && [ "$actual_web" = "$expected_web" ] && mkdir -p "$tmp/tern-web" && tar -xzf "$tmp/tern-web.tar.gz" -C "$tmp/tern-web"; then
		mkdir -p "$tern_web_dir"
		# Keep the theme bundle the hook writes; every client file comes from the archive.
		for entry in "$tern_web_dir"/* "$tern_web_dir"/.*; do
			[ -e "$entry" ] || continue
			case "${entry##*/}" in themes.json | . | ..) continue ;; esac
			rm -rf "$entry"
		done
		cp -R "$tmp/tern-web/." "$tern_web_dir/"
		tern_web_installed=1
	else
		printf 'castiron: the Tern web client download failed its checksum; keeping what was installed\n' >&2
	fi
fi

# --- tern settings ------------------------------------------------------------
# Tern keeps pane hibernation on but waits an hour of idleness. An agent session
# idles far longer than that; five minutes (ten while shown but unfocused) lets
# an idle pane's process stop and its memory come back, with the pane waking on
# touch. Only the defaults are written: any value the user already chose stays.
if command -v jq >/dev/null 2>&1; then
	tern_settings_dir="${XDG_CONFIG_HOME:-$HOME/.config}/tern"
	mkdir -p "$tern_settings_dir"
	tern_settings="$tern_settings_dir/settings.json"
	[ -f "$tern_settings" ] || printf '{}\n' >"$tern_settings"
	tern_settings_tmp="$(mktemp "$tern_settings_dir/.settings.XXXXXX")"
	if jq '
		(.hibernate // {}) as $h
		| .hibernate = ($h + {
			enabled: (if ($h | has("enabled")) then $h.enabled else true end),
			idle_minutes: (if ($h | has("idle_minutes")) then $h.idle_minutes else 5 end),
			visible_idle_minutes: (if ($h | has("visible_idle_minutes")) then $h.visible_idle_minutes else 10 end),
			min_rss_mb: (if ($h | has("min_rss_mb")) then $h.min_rss_mb else 100 end)
		})' "$tern_settings" >"$tern_settings_tmp"; then
		chmod 644 "$tern_settings_tmp"
		mv -f "$tern_settings_tmp" "$tern_settings"
	else
		rm -f "$tern_settings_tmp"
	fi
fi

# --- omarchy ------------------------------------------------------------------
# On Omarchy, follow the desktop theme: install a generator that renders the
# active palette into CastIron's own theme format, and a theme-set hook that
# runs it into omp's custom themes as `omarchy-system`.
omarchy_theme_dir="$HOME/.local/state/omarchy/current/theme"
omarchy_synced=""
if [ -d "$omarchy_theme_dir" ]; then
	mkdir -p "$HOME/.config/omarchy/hooks/theme-set.d" "$HOME_DIR"
	awk_tmp="$(mktemp "$HOME_DIR/.omarchy-theme.XXXXXX")"
	cat >"$awk_tmp" <<'AWK'
# omarchy-theme.awk — render CastIron's theme from an Omarchy colors.toml.
#
#   awk -f omarchy-theme.awk ~/.local/state/omarchy/current/theme/colors.toml
#
# Writes the `omarchy-system` theme JSON on stdout. A theme palette is a set of
# hues, not of legible pairs, so every colour is derived from the palette and
# then moved until it clears a WCAG 2.x contrast floor:
#
#   4.5:1  body text: text on panels, accent-coloured text, status, syntax
#   3.5:1  text meant to recede but still be read: dim text, code comments
#   3:1    borders of controls
#
# Text is measured against the lighter of the two panel colours. The CLI reads
# a theme's polarity from `statusLineBg`, which is the panel, so one file
# serves both terminal appearances.
#
# Only POSIX awk features are used (gawk, mawk and busybox awk all run it).

function chan(n, i) {
	if (i == 0) return int(n / 65536)
	if (i == 1) return int((n % 65536) / 256)
	return n % 256
}

# "#rgb" / "#rrggbb" -> packed 0xRRGGBB, or -1 when it is not a hex colour.
function hex2n(h,   i, c, v, n) {
	h = tolower(substr(h, 2))
	if (length(h) == 3) h = substr(h, 1, 1) substr(h, 1, 1) substr(h, 2, 1) substr(h, 2, 1) substr(h, 3, 1) substr(h, 3, 1)
	if (length(h) != 6) return -1
	n = 0
	for (i = 1; i <= 6; i++) {
		v = index("0123456789abcdef", substr(h, i, 1)) - 1
		if (v < 0) return -1
		n = n * 16 + v
	}
	return n
}

function n2hex(n) {
	return sprintf("#%02x%02x%02x", chan(n, 0), chan(n, 1), chan(n, 2))
}

function lin(c) {
	c = c / 255
	return (c <= 0.04045) ? c / 12.92 : ((c + 0.055) / 1.055) ^ 2.4
}

function unlin(c) {
	c = (c <= 0.0031308) ? 12.92 * c : 1.055 * (c ^ (1 / 2.4)) - 0.055
	c = int(c * 255 + 0.5)
	return (c < 0) ? 0 : ((c > 255) ? 255 : c)
}

# WCAG relative luminance.
function lum(n) {
	return 0.2126 * lin(chan(n, 0)) + 0.7152 * lin(chan(n, 1)) + 0.0722 * lin(chan(n, 2))
}

function contrast(a, b,   la, lb, t) {
	la = lum(a); lb = lum(b)
	if (la < lb) { t = la; la = lb; lb = t }
	return (la + 0.05) / (lb + 0.05)
}

# Where black and white read equally well on a colour: luminance 0.18.
function islight(n) {
	return lum(n) > 0.18
}

# OKLab, the space CSS `color-mix(in oklab)` mixes in; OL/OA/OB are its axes.
function tolab(n,   r, g, b, l, m, s) {
	r = lin(chan(n, 0)); g = lin(chan(n, 1)); b = lin(chan(n, 2))
	l = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) ^ (1 / 3)
	m = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) ^ (1 / 3)
	s = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) ^ (1 / 3)
	OL = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s
	OA = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s
	OB = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
}

function fromlab(   l, m, s, r, g, b) {
	l = (OL + 0.3963377774 * OA + 0.2158037573 * OB) ^ 3
	m = (OL - 0.1055613458 * OA - 0.0638541728 * OB) ^ 3
	s = (OL - 0.0894841775 * OA - 1.2914855480 * OB) ^ 3
	r = unlin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)
	g = unlin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)
	b = unlin(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)
	return r * 65536 + g * 256 + b
}

# `a` moved `w` of the way toward `b` (0 keeps a, 1 gives b).
function mix(a, b, w,   la, aa, ab, lb, ba, bb) {
	if (w <= 0) return a
	if (w >= 1) return b
	tolab(a); la = OL; aa = OA; ab = OB
	tolab(b); lb = OL; ba = OA; bb = OB
	OL = la + (lb - la) * w; OA = aa + (ba - aa) * w; OB = ab + (bb - ab) * w
	return fromlab()
}

# The smallest change to `c` that reaches `min` contrast against `against`:
# away from it, toward black on a light background, toward white on a dark one.
function lift(c, against, min,   pole, lo, hi, mid, i) {
	if (contrast(c, against) >= min) return c
	# Aim a little past the floor: the result is rounded to 8 bits per channel,
	# and a rounded colour can land just under it.
	min = min + 0.06
	pole = islight(against) ? 0 : 16777215
	lo = 0; hi = 1
	for (i = 0; i < 20; i++) {
		mid = (lo + hi) / 2
		if (contrast(mix(c, pole, mid), against) >= min) hi = mid; else lo = mid
	}
	return mix(c, pole, hi)
}

function dist(a, b,   d, i, s) {
	s = 0
	for (i = 0; i < 3; i++) { d = chan(a, i) - chan(b, i); s += d * d }
	return sqrt(s)
}

# The first of the palette keys that is a hex colour (-1 when none is).
function first(keys, n,   i, c) {
	for (i = 1; i <= n; i++) {
		if (!(keys[i] in C)) continue
		c = hex2n(C[keys[i]])
		if (c >= 0) return c
	}
	return -1
}

# The first of the palette keys whose colour differs from every taken one.
function distinct(keys, n, taken,   i, j, c) {
	for (i = 1; i <= n; i++) {
		if (!(keys[i] in C)) continue
		c = hex2n(C[keys[i]])
		if (c < 0) continue
		for (j = 1; j <= taken[0]; j++) if (dist(c, taken[j]) <= SAME_HUE) break
		if (j > taken[0]) return c
	}
	return -1
}

# The surface a colour reads worst on, among the panels and tool boxes.
function worst(c,   i, w, d) {
	w = SURF[1]
	for (i = 2; i <= NSURF; i++) if (contrast(c, SURF[i]) < contrast(c, w)) w = SURF[i]
	return w
}

# A text colour lifted against the surface it reads worst on.
function tx(c, floor) {
	return lift(c, worst(c), floor)
}

function put(k, v) {
	NK++; K[NK] = k; V[NK] = n2hex(v)
}

BEGIN {
	T_TEXT = 4.5; T_DIM = 3.5; T_CTRL = 3
	SAME_HUE = 48
	NK = 0
}

FNR == 1 { delete C }
/^[ \t]*($|#)/ { next }
{
	line = $0
	sub(/\r$/, "", line)
	if (line !~ /^[ \t]*[A-Za-z0-9_]+[ \t]*=[ \t]*"#[0-9A-Fa-f]+"[ \t]*$/) next
	key = line
	sub(/[ \t]*=.*$/, "", key)
	gsub(/[ \t]/, "", key)
	val = line
	sub(/^[^"]*"/, "", val); sub(/".*$/, "", val)
	C[key] = val
}

END {
	split("accent blue color4 cyan color6", k); acc = first(k, 5)
	split("background", k); bg = first(k, 1)
	split("foreground", k); fg = first(k, 1)
	if (bg < 0 || fg < 0 || acc < 0) {
		print "omarchy-theme: background, foreground, accent must be hex colours" > "/dev/stderr"
		exit 1
	}

	# Palette hues, with the fallbacks a theme that omits a key gets.
	split("red color1 bright_red", k); red = first(k, 3); if (red < 0) red = acc
	split("green color2 bright_green", k); green = first(k, 3); if (green < 0) green = acc
	split("yellow color3 bright_yellow", k); yellow = first(k, 3); if (yellow < 0) yellow = acc
	# A status colour the eye cannot tell from the accent says nothing: when a
	# theme's red or green is its accent, the first distinct variant is taken.
	taken[0] = 1; taken[1] = acc
	if (dist(red, acc) <= SAME_HUE) { split("red color1 bright_red", k); c = distinct(k, 3, taken); if (c >= 0) red = c }
	if (dist(green, acc) <= SAME_HUE) { split("green color2 bright_green", k); c = distinct(k, 3, taken); if (c >= 0) green = c }
	split("blue color4 bright_blue", k); blue = first(k, 3); if (blue < 0) blue = acc
	split("magenta color5 bright_magenta", k); magenta = first(k, 3); if (magenta < 0) magenta = acc
	split("cyan color6 bright_cyan", k); cyan = first(k, 3); if (cyan < 0) cyan = acc
	split("orange brown", k); orange = first(k, 2); if (orange < 0) orange = yellow
	split("selection selection_background cursor", k); selection = first(k, 3); if (selection < 0) selection = acc
	split("muted color8", k); palemuted = first(k, 2); if (palemuted < 0) palemuted = mix(fg, bg, 0.5)

	# Surfaces: mixes of the background toward the foreground, and the tinted
	# tool boxes. Every text colour is measured against the one it reads worst on.
	panel = mix(bg, fg, 0.06)
	panelAlt = mix(bg, fg, 0.10)
	accent = lift(acc, panelAlt, T_TEXT)
	success = lift(green, panelAlt, T_TEXT)
	error = lift(red, panelAlt, T_TEXT)
	selectedBg = lift(mix(bg, accent, 0.22), fg, T_TEXT)
	toolPendingBg = lift(mix(bg, accent, 0.12), fg, T_TEXT)
	toolSuccessBg = lift(mix(bg, green, 0.12), fg, T_TEXT)
	toolErrorBg = lift(mix(bg, red, 0.12), fg, T_TEXT)
	NSURF = 5
	SURF[1] = panel; SURF[2] = panelAlt; SURF[3] = toolPendingBg; SURF[4] = toolSuccessBg; SURF[5] = toolErrorBg

	# The hues again, now against every surface.
	accent = tx(acc, T_TEXT)
	success = tx(green, T_TEXT)
	error = tx(red, T_TEXT)
	text = tx(fg, T_TEXT)
	muted = tx(mix(fg, bg, 0.34), T_TEXT)
	dim = tx(mix(fg, bg, 0.52), T_DIM)
	border = lift(mix(bg, fg, 0.30), bg, T_CTRL)
	borderMuted = mix(bg, fg, 0.20)
	# Some themes use their accent as the yellow; a warning the eye cannot tell
	# from the accent is no warning, so the first distinct warm hue is taken.
	split("yellow orange brown blue", k)
	taken[0] = 3; taken[1] = accent; taken[2] = success; taken[3] = error
	warn = distinct(k, 4, taken); if (warn < 0) warn = yellow
	warning = tx(warn, T_TEXT)
	magentat = tx(magenta, T_TEXT)
	cyant = tx(cyan, T_TEXT)
	bluet = tx(blue, T_TEXT)
	yellowt = tx(yellow, T_TEXT)

	put("accent", accent); put("border", border); put("borderAccent", accent); put("borderMuted", borderMuted)
	put("success", success); put("error", error); put("warning", warning)
	put("muted", muted); put("dim", dim); put("text", text)
	put("assistantMessageText", text); put("thinkingText", dim)
	put("userMessageText", text); put("customMessageText", text); put("customMessageLabel", accent)
	put("toolTitle", accent); put("toolOutput", text)
	put("mdHeading", magentat); put("mdLink", accent); put("mdExtensionLink", tx(mix(text, accent, 0.45), T_TEXT))
	put("mdLinkUrl", cyant); put("mdCode", cyant); put("mdCodeBlock", text)
	put("mdCodeBlockBorder", borderMuted); put("mdQuote", muted); put("mdQuoteBorder", borderMuted)
	put("mdHr", borderMuted); put("mdListBullet", magentat)
	put("toolDiffAdded", success); put("toolDiffRemoved", error); put("toolDiffContext", muted)
	put("syntaxComment", dim); put("syntaxKeyword", magentat); put("syntaxFunction", bluet)
	put("syntaxVariable", accent); put("syntaxString", success); put("syntaxNumber", yellowt)
	put("syntaxType", bluet); put("syntaxOperator", magentat); put("syntaxPunctuation", muted)
	put("thinkingOff", borderMuted); put("thinkingMinimal", accent); put("thinkingLow", accent)
	put("thinkingMedium", accent); put("thinkingHigh", accent); put("thinkingXhigh", accent)
	put("thinkingMax", error); put("thinkingPersistent", accent)
	put("bashMode", yellowt); put("pythonMode", bluet); put("btwMode", accent)
	put("statusLineSep", border); put("statusLineModel", accent); put("statusLinePath", cyant)
	put("statusLineGitClean", success); put("statusLineGitDirty", yellowt)
	put("statusLineContext", magentat); put("statusLineSpend", cyant)
	put("statusLineStaged", success); put("statusLineDirty", yellowt); put("statusLineUntracked", error)
	put("statusLineOutput", muted); put("statusLineCost", bluet); put("statusLineSubagents", accent)
	put("selectedBg", selectedBg); put("userMessageBg", panel); put("customMessageBg", panelAlt)
	put("toolPendingBg", toolPendingBg); put("toolSuccessBg", toolSuccessBg); put("toolErrorBg", toolErrorBg)
	put("statusLineBg", panel)

	# Subagent names: up to six palette hues that differ from the accent, the
	# error colour and each other. Fewer are declared when the palette has
	# fewer; the CLI derives the rest from the accent itself.
	split("blue green yellow magenta cyan orange brown bright_red bright_green bright_yellow bright_blue bright_magenta bright_cyan", k)
	taken[0] = 2; taken[1] = accent; taken[2] = error
	NS = 0
	while (NS < 6) {
		c = distinct(k, 14, taken)
		if (c < 0) break
		NS++
		put("subagent" NS, tx(c, T_TEXT))
		taken[0]++; taken[taken[0]] = c
	}

	printf "{\n  \"name\": \"omarchy-system\",\n  \"colors\": {\n"
	for (i = 1; i <= NK; i++) printf "    \"%s\": \"%s\"%s\n", K[i], V[i], (i < NK) ? "," : ""
	printf "  },\n"
	printf "  \"export\": {\n    \"pageBg\": \"%s\",\n    \"cardBg\": \"%s\",\n    \"infoBg\": \"%s\"\n  },\n", n2hex(bg), n2hex(panel), n2hex(panelAlt)
	printf "  \"terminal\": {\n    \"background\": \"%s\",\n    \"foreground\": \"%s\",\n    \"chrome\": \"%s\",\n    \"widget\": \"%s\",\n    \"ansi\": [\n", n2hex(bg), n2hex(text), n2hex(mix(bg, fg, 0.02)), n2hex(mix(bg, fg, 0.10))

	# The 16 ANSI slots: a theme's own `colorN` wins, then the palette's named
	# colour, then a sensible neighbour.
	split("color0 red green yellow blue magenta cyan color7 color8 bright_red bright_green bright_yellow bright_blue bright_magenta bright_cyan bright_foreground", k)
	split("background red green yellow blue magenta cyan foreground muted bright_red bright_green bright_yellow bright_blue bright_magenta bright_cyan bright_foreground", a)
	split("bg red green yellow blue magenta cyan fg palemuted red green yellow blue magenta cyan fg", f)
	for (i = 1; i <= 16; i++) {
		split(k[i] " " a[i], t)
		c = first(t, 2)
		if (c < 0) c = f[i]
		printf "      \"%s\"%s\n", n2hex(c), (i < 16) ? "," : ""
	}
	printf "    ]\n  }\n}\n"
}
AWK
	chmod 644 "$awk_tmp"
	mv -f "$awk_tmp" "$HOME_DIR/omarchy-theme.awk"

	hook="$HOME/.config/omarchy/hooks/theme-set.d/50-castiron-sync"
	hook_tmp="$(mktemp "$HOME/.config/omarchy/hooks/theme-set.d/.castiron.XXXXXX")"
	cat >"$hook_tmp" <<'HOOK'
#!/bin/sh
# Render the active Omarchy palette into CastIron's theme, for the default
# agent directory and for every named profile.
set -eu
awk_file="${CASTIRON_HOME:-$HOME/.local/share/castiron}/omarchy-theme.awk"
theme_dir="$HOME/.local/state/omarchy/current/theme"
[ -f "$awk_file" ] && [ -f "$theme_dir/colors.toml" ] || exit 0
json="$(mktemp)"
trap 'rm -f "$json"' EXIT INT TERM
awk -f "$awk_file" "$theme_dir/colors.toml" >"$json"
for dir in "${PI_CODING_AGENT_DIR:-$HOME/.omp/agent}/themes" "$HOME"/.omp/profiles/*/agent/themes; do
	[ -d "$dir" ] || continue
	tmp="$(mktemp "$dir/.omarchy-system.XXXXXX")"
	cp "$json" "$tmp"
	chmod 644 "$tmp"
	mv -f "$tmp" "$dir/omarchy-system.json"
done
# Tern's web client, embedded in CastIron Desktop, reads its theme from
# themes.json beside its page; the native Tern app's colors from settings.json.
mode="$(sed -n 's/^mode *= *"\([a-z]*\)".*/\1/p' "$theme_dir/colors.toml" | head -1)"
[ "$mode" = "light" ] && appearance="Light" || appearance="Dark"
assets="${CASTIRON_HOME:-$HOME/.local/share/castiron}/tern-web"
mkdir -p "$assets"
bundle="$(mktemp)"
{ printf '{"themes":{"omarchy-system":\n'; cat "$json"; printf '},"choice":{"dark":"omarchy-system","light":"omarchy-system"},"theme":"%s"}\n' "$appearance"; } >"$bundle"
tmp="$(mktemp "$assets/.themes.XXXXXX")"
cp "$bundle" "$tmp"
chmod 644 "$tmp"
mv -f "$tmp" "$assets/themes.json"
rm -f "$bundle"
if command -v jq >/dev/null 2>&1; then
	settings_dir="${XDG_CONFIG_HOME:-$HOME/.config}/tern"
	mkdir -p "$settings_dir"
	settings="$settings_dir/settings.json"
	[ -f "$settings" ] || printf '{}\n' >"$settings"
	tmp="$(mktemp "$settings_dir/.settings.XXXXXX")"
	# Idle panes go to sleep on their own (Tern keeps their screen and wakes
	# them on touch), so an idle CastIron session releases its process instead
	# of holding a few hundred MB per terminal. Existing choices win.
	if jq --arg theme "$appearance" '
		(.hibernate // {}) as $h
		| .theme = $theme
		| .theme_dark = "omarchy-system"
		| .theme_light = "omarchy-system"
		| .hibernate = ($h + {
			enabled: (if ($h | has("enabled")) then $h.enabled else true end),
			idle_minutes: (if ($h | has("idle_minutes")) then $h.idle_minutes else 5 end),
			visible_idle_minutes: (if ($h | has("visible_idle_minutes")) then $h.visible_idle_minutes else 10 end),
			min_rss_mb: (if ($h | has("min_rss_mb")) then $h.min_rss_mb else 100 end)
		})' "$settings" >"$tmp"; then
		chmod 644 "$tmp"
		mv -f "$tmp" "$settings"
	else
		rm -f "$tmp"
	fi
fi
HOOK
	chmod 755 "$hook_tmp"
	mv -f "$hook_tmp" "$hook"

	# Earlier installers rendered an `omp.json` template through Omarchy's
	# themed-config pass. The generator replaces it, so that template and its
	# last rendering go.
	tpl="$HOME/.config/omarchy/themed/omp.json.tpl"
	if [ -f "$tpl" ] && grep -q '"name": "omarchy-system"' "$tpl"; then
		rm -f "$tpl" "$omarchy_theme_dir/omp.json"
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
if [ -n "$tern_web_installed" ]; then
	printf 'castiron: installed the Tern web client for the desktop terminal\n'
fi
case ":$PATH:" in
*":$BIN_DIR:"*) ;;
*) printf 'castiron: %s is not on PATH — add it:\n    export PATH="%s:$PATH"\n' "$BIN_DIR" "$BIN_DIR" ;;
esac
printf 'castiron: run `castiron` to start a session\n'
