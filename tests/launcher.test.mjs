import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const LAUNCHER = new URL("../bin/castiron.mjs", import.meta.url).pathname;

/** A fake omp that records the `config set` calls it is given. */
function fakeOmp(logPath) {
	const dir = mkdtempSync(join(tmpdir(), "castiron-fake-"));
	const bin = join(dir, "omp");
	writeFileSync(
		bin,
		`#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
if (args[0] === "config" && args[1] === "get") {
	const key = args[2];
	const store = ${JSON.stringify(logPath)};
	const state = fs.existsSync(store) ? JSON.parse(fs.readFileSync(store, "utf8")) : {};
	process.stdout.write(state[key] ?? "");
	process.exit(0);
}
if (args[0] === "config" && args[1] === "set") {
	const store = ${JSON.stringify(logPath)};
	const state = fs.existsSync(store) ? JSON.parse(fs.readFileSync(store, "utf8")) : {};
	state[args[2]] = args[3];
	fs.writeFileSync(store, JSON.stringify(state));
	process.exit(0);
}
process.exit(0);
`,
		{ mode: 0o755 },
	);
	return bin;
}

/** Run the launcher against a fake omp whose config state is `state`. */
function run(state = {}, options = {}) {
	const dir = mkdtempSync(join(tmpdir(), "castiron-"));
	const home = join(dir, "home");
	mkdirSync(home, { recursive: true });
	const logPath = join(dir, "state.json");
	writeFileSync(logPath, JSON.stringify(state));
	if (options.omarchyTheme) {
		const themeDir = join(home, ".local", "state", "omarchy", "current", "theme");
		mkdirSync(themeDir, { recursive: true });
		writeFileSync(join(themeDir, "omp.json"), JSON.stringify(options.omarchyTheme));
	}
	const bin = fakeOmp(logPath);
	const result = spawnSync(process.execPath, [LAUNCHER, "--version"], {
		encoding: "utf8",
		env: { ...process.env, HOME: home, PI_CODING_AGENT_DIR: "", CASTIRON_BIN: bin },
	});
	return { status: result.status, state: JSON.parse(readFileSync(logPath, "utf8")), home };
}

test("the dark theme becomes the castiron theme", () => {
	const { state } = run({ "theme.dark": "titanium" });
	assert.equal(state["theme.dark"], "castiron");
});

test("a theme the user picked is left alone", () => {
	const { state } = run({ "theme.dark": "dark-ember" });
	assert.equal(state["theme.dark"], "dark-ember");
});

test("an unset theme becomes the castiron theme", () => {
	const { state } = run({});
	assert.equal(state["theme.dark"], "castiron");
});

test("the title prefix is set when the user has none", () => {
	const { state } = run({});
	assert.equal(state["tui.titlePrefix"], "CastIron");
});

test("a title prefix the user set is left alone", () => {
	const { state } = run({ "tui.titlePrefix": "mine" });
	assert.equal(state["tui.titlePrefix"], "mine");
});

test("on Omarchy the active theme is synced and selected", () => {
	const theme = { name: "omarchy-system", colors: { background: "#00110b" } };
	const { state, home } = run({}, { omarchyTheme: theme });
	assert.equal(state["theme.dark"], "omarchy-system");
	assert.equal(state["theme.light"], "omarchy-system");
	const path = join(home, ".omp", "agent", "themes", "omarchy-system.json");
	assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), theme);
});

test("on Omarchy a theme the user picked is left alone", () => {
	const { state, home } = run(
		{ "theme.dark": "dark-ember", "theme.light": "catppuccin-latte" },
		{ omarchyTheme: { name: "omarchy-system" } },
	);
	assert.equal(state["theme.dark"], "dark-ember");
	assert.equal(state["theme.light"], "catppuccin-latte");
	assert.ok(existsSync(join(home, ".omp", "agent", "themes", "omarchy-system.json")));
});
