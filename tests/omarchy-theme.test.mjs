import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

/** The generator `install.sh` writes next to the binary, cut out of the installer. */
const install = new URL("../install.sh", import.meta.url).pathname;
const source = readFileSync(install, "utf8");
const open = "<<'AWK'\n";
const start = source.indexOf(open);
const end = source.indexOf("\nAWK\n");
assert.ok(start >= 0 && end > start, "install.sh must embed the awk generator in an AWK heredoc");
const awk = source.slice(start + open.length, end + 1);

const hasAwk = spawnSync("awk", ["--version"]).status === 0 || spawnSync("awk", ["-W", "version"]).status === 0;

// Every colour token the omp theme format declares. `subagentN` is optional
// and only written when the palette has that many distinct hues.
const FOREGROUND = `accent border borderAccent borderMuted success error warning muted dim text
assistantMessageText thinkingText userMessageText customMessageText customMessageLabel toolTitle toolOutput
mdHeading mdLink mdExtensionLink mdLinkUrl mdCode mdCodeBlock mdCodeBlockBorder mdQuote mdQuoteBorder mdHr
mdListBullet toolDiffAdded toolDiffRemoved toolDiffContext syntaxComment syntaxKeyword syntaxFunction
syntaxVariable syntaxString syntaxNumber syntaxType syntaxOperator syntaxPunctuation thinkingOff
thinkingMinimal thinkingLow thinkingMedium thinkingHigh thinkingXhigh thinkingMax thinkingPersistent bashMode
pythonMode btwMode statusLineSep statusLineModel statusLinePath statusLineGitClean statusLineGitDirty
statusLineContext statusLineSpend statusLineStaged statusLineDirty statusLineUntracked statusLineOutput
statusLineCost statusLineSubagents subagent1 subagent2 subagent3 subagent4 subagent5 subagent6`.split(/\s+/);
const BACKGROUND = "selectedBg userMessageBg customMessageBg toolPendingBg toolSuccessBg toolErrorBg statusLineBg".split(" ");
const HEX = /^#[0-9a-f]{6}$/;

const lin = (c) => {
	c /= 255;
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex) => {
	const n = parseInt(hex.slice(1), 16);
	return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};
const contrast = (a, b) => {
	const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p);
	return (hi + 0.05) / (lo + 0.05);
};

function render(toml) {
	const dir = mkdtempSync(join(tmpdir(), "castiron-omarchy-"));
	const file = join(dir, "colors.toml");
	const program = join(dir, "omarchy-theme.awk");
	writeFileSync(file, toml);
	writeFileSync(program, awk);
	return spawnSync("awk", ["-f", program, file], { encoding: "utf8" });
}

// A dark palette whose yellow is its accent (so a warning must come from
// elsewhere), and a light one with a weak green and a pale selection.
const DARK = `mode = "dark"
accent = "#D1FFb0"
cursor = "#E25F4B"
foreground = "#e6f6f0"
background = "#00110b"
selection = "#E25F4B"
red = "#ff3370"
green = "#00a86b"
yellow = "#D1FFb0"
blue = "#FF6600"
magenta = "#8fc85c"
cyan = "#80d4b5"
muted = "#3E6650"
`;
const LIGHT = `mode = "light"
accent = "#1e66f5"
foreground = "#4c4f69"
background = "#eff1f5"
selection = "#ccd0da"
red = "#d20f39"
green = "#40a02b"
yellow = "#df8e1d"
blue = "#1e66f5"
magenta = "#ea76cb"
cyan = "#179299"
muted = "#acb0be"
`;

test("the generator is portable awk: no gawk-only syntax", () => {
	const code = awk.split("\n").filter((line) => !/^\s*#/.test(line)).join("\n");
	assert.doesNotMatch(code, /\b(BEGINFILE|ENDFILE|gensub|strtonum|asort|and|or|lshift|rshift|strftime|systime|nextfile)\b/);
	assert.doesNotMatch(code, /\{[0-9]+,[0-9]+\}/, "interval expressions are not portable to every awk");
	assert.match(awk, /function lift\(/);
});

test("a palette without background, foreground or accent is refused", { skip: !hasAwk }, () => {
	const run = render('mode = "dark"\nbackground = "#101820"\n');
	assert.notEqual(run.status, 0);
	assert.equal(run.stdout, "");
	assert.match(run.stderr, /omarchy-theme/);
});

for (const [name, toml, mode] of [
	["dark", DARK, "dark"],
	["light", LIGHT, "light"],
]) {
	test(`the ${name} palette renders a complete theme whose text is legible`, { skip: !hasAwk }, () => {
		const run = render(toml);
		assert.equal(run.status, 0, run.stderr);
		const theme = JSON.parse(run.stdout);
		assert.equal(theme.name, "omarchy-system");
		const c = theme.colors;
		for (const key of [...FOREGROUND, ...BACKGROUND]) {
			if (/^subagent[1-6]$/.test(key)) continue;
			assert.match(c[key] ?? "", HEX, `${key} is missing or not a hex colour`);
		}
		assert.equal(theme.terminal.ansi.length, 16);
		for (const slot of theme.terminal.ansi) assert.match(slot, HEX);

		// Polarity: the CLI decides dark vs light from statusLineBg alone.
		const n = parseInt(c.statusLineBg.slice(1), 16);
		const luma = (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
		assert.equal(luma > 0.5, mode === "light", "statusLineBg must carry the palette's polarity");

		const surfaces = ["userMessageBg", "customMessageBg", "toolPendingBg", "toolSuccessBg", "toolErrorBg"].map((k) => c[k]);
		for (const key of FOREGROUND) {
			if (/^subagent[1-6]$/.test(key)) continue;
			if (["border", "borderMuted", "borderAccent", "statusLineSep", "mdQuoteBorder", "mdHr", "mdCodeBlockBorder", "thinkingOff"].includes(key)) continue;
			const floor = ["dim", "thinkingText", "syntaxComment"].includes(key) ? 3.5 : 4.5;
			for (const surface of surfaces) {
				const ratio = contrast(c[key], surface);
				assert.ok(ratio >= floor, `${key} ${c[key]} on ${surface} is ${ratio.toFixed(2)}:1, below ${floor}:1`);
			}
		}
		assert.ok(contrast(c.border, theme.terminal.background) >= 3, "borders must stand out from the background");
		assert.ok(contrast(c.text, c.selectedBg) >= 4.5, "text must read on the selection fill");
		assert.ok(contrast(c.text, c.toolPendingBg) >= 4.5);
		// A warning the eye cannot tell from the accent is no warning.
		assert.notEqual(c.warning, c.accent);
		assert.notEqual(c.success, c.accent);
		for (const key of ["subagent1", "subagent2", "subagent3", "subagent4", "subagent5", "subagent6"]) {
			if (!c[key]) continue;
			assert.notEqual(c[key], c.accent, `${key} repeats the accent`);
			assert.notEqual(c[key], c.error, `${key} repeats the error colour`);
			for (const surface of surfaces) assert.ok(contrast(c[key], surface) >= 4.5, `${key} on ${surface}`);
		}
	});
}
