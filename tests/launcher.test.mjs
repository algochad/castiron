import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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
function run(state = {}) {
	const dir = mkdtempSync(join(tmpdir(), "castiron-"));
	const logPath = join(dir, "state.json");
	writeFileSync(logPath, JSON.stringify(state));
	const bin = fakeOmp(logPath);
	const result = spawnSync(process.execPath, [LAUNCHER, "--version"], {
		encoding: "utf8",
		env: { ...process.env, CASTIRON_BIN: bin },
	});
	return { status: result.status, state: JSON.parse(readFileSync(logPath, "utf8")) };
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
