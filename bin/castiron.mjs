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
 * the CastIron palette already. The launcher writes it into the user's config
 * so an existing install switches over too, and it sets the title prefix when
 * the user has none.
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** The theme the fork ships: the CastIron palette, white with orange accents. */
const THEME = "castiron";

/** Upstream omp's default dark theme, picked by its setup wizard. */
const UPSTREAM_DEFAULT_THEME = "titanium";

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

/**
 * Put the CastIron theme and the brand in the user's config.
 *
 * The theme is replaced when it is unset or still upstream's default — the
 * setup wizard picks `titanium`, which nobody chose on purpose. A theme the
 * user did pick is left alone. The title prefix is only written when the
 * user has none, so their own prefix survives.
 */
function applyBranding() {
	const theme = configured("theme.dark");
	if (theme === undefined || theme === THEME || theme === UPSTREAM_DEFAULT_THEME) {
		spawnSync(binary(), ["config", "set", "theme.dark", THEME], { stdio: "ignore" });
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
