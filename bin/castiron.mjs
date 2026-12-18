#!/usr/bin/env node
/**
 * castiron — the CastIron CLI.
 *
 * Runs the omp fork with the CastIron look: the `castiron` theme (white with
 * orange accents) and the CastIron terminal title. Every omp flag works, so
 *
 *   castiron                         start a session
 *   castiron "fix the failing test"  start a session with a prompt
 *   castiron --continue              any omp flag works
 *
 * The theme is the fork's default dark theme, so a fresh install comes up in
 * the CastIron palette already. On Omarchy, the active Omarchy palette is
 * synced into the `omarchy-system` custom theme and selected instead. The
 * launcher writes the theme and title prefix into the user's config so an
 * existing install switches over too, leaving a theme or prefix the user chose
 * alone.
 */

import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/** The theme the fork ships: the CastIron palette, white with orange accents. */
const THEME = "castiron";

/** Upstream omp's default dark theme, picked by its setup wizard. */
const UPSTREAM_DEFAULT_THEME = "titanium";

/** The custom theme rendered from Omarchy's active palette. */
const OMARCHY_THEME = "omarchy-system";

/** omp's default light theme, replaced when Omarchy supplies the palette. */
const OMP_DEFAULT_LIGHT_THEME = "light";

/** The name the terminal title carries. */
const BRAND = process.env.CASTIRON_BRAND || "CastIron";

/** The omp fork's binary; a plain `omp` is the fallback when it is not built. */
const FORK_BINARY =
	process.env.CASTIRON_BIN ||
	join(homedir(), "Projects", "omp-castiron", "packages", "coding-agent", "binaries", "omp-linux-x64");

const args = process.argv.slice(2);

/**
 * The binary to run: the fork when it is built, a plain `omp` otherwise.
 *
 * The fork carries the CastIron theme and the Nexum provider, so it is what
 * the launcher prefers; `omp` still works, minus those two.
 */
function binary() {
	return existsSync(FORK_BINARY) ? FORK_BINARY : "omp";
}

/** The value the user's config holds for a setting, or undefined. */
function configured(key) {
	const result = spawnSync(binary(), ["config", "get", key], { encoding: "utf8" });
	if (result.status !== 0) return undefined;
	const value = result.stdout.trim();
	return value.length > 0 ? value : undefined;
}

/** The theme Omarchy rendered for its active theme. */
function omarchyThemePath() {
	return join(homedir(), ".local", "state", "omarchy", "current", "theme", "omp.json");
}

/** Where omp reads the custom `omarchy-system` theme. */
function omarchyThemeTarget() {
	const agentDir = process.env.PI_CODING_AGENT_DIR || join(homedir(), ".omp", "agent");
	return join(agentDir, "themes", `${OMARCHY_THEME}.json`);
}

/** Copy Omarchy's rendered omp theme into omp's custom themes directory. */
function syncOmarchyTheme() {
	const source = omarchyThemePath();
	if (!existsSync(source)) return false;
	const target = omarchyThemeTarget();
	const tmp = `${target}.${process.pid}.tmp`;
	try {
		mkdirSync(dirname(target), { recursive: true });
		copyFileSync(source, tmp);
		renameSync(tmp, target);
		return true;
	} catch {
		return false;
	}
}

/**
 * Put the active theme and the brand in the user's config.
 *
 * On Omarchy, `omarchy-system` replaces the default dark slot and, when that
 * slot was ours, the default light slot too. Otherwise the CastIron theme is
 * used. The default is replaced when unset, still upstream's `titanium`, or
 * already one of ours; a theme the user did pick is left alone. The title
 * prefix is only written when the user has none, so their own survives.
 */
function applyBranding() {
	const omarchy = syncOmarchyTheme();
	const theme = configured("theme.dark");
	const replaceable = [undefined, THEME, UPSTREAM_DEFAULT_THEME];
	if (omarchy) replaceable.push(OMARCHY_THEME);
	if (replaceable.includes(theme)) {
		spawnSync(binary(), ["config", "set", "theme.dark", omarchy ? OMARCHY_THEME : THEME], { stdio: "ignore" });
		if (omarchy) {
			const light = configured("theme.light");
			if ([undefined, OMP_DEFAULT_LIGHT_THEME, THEME, UPSTREAM_DEFAULT_THEME, OMARCHY_THEME].includes(light)) {
				spawnSync(binary(), ["config", "set", "theme.light", OMARCHY_THEME], { stdio: "ignore" });
			}
		}
	}
	if (!configured("tui.titlePrefix")) {
		spawnSync(binary(), ["config", "set", "tui.titlePrefix", BRAND], { stdio: "ignore" });
	}
}

applyBranding();

const child = spawn(binary(), args, { stdio: "inherit" });
child.on("exit", (code, signal) => {
	if (signal) {
		process.kill(process.pid, signal);
		return;
	}
	process.exit(code ?? 0);
});
