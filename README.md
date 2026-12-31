# CastIron

The [omp](https://github.com/can1357/oh-my-pi) fork with the CastIron look and
the Nexum router built in.

- **The theme.** `castiron` is a built-in omp theme: white text on a near-black
  ground with orange accents. It is the fork's default dark theme, so the
  session comes up in it with no setup.
- **The wordmark.** The welcome card carries the `castiron` wordmark beside the
  logo, painted in the CastIron orange-to-white gradient.
- **The Nexum provider.** The [Dialagram](https://dialagram.me) router is a
  first-class provider: `/login nexum` stores a key, `omp models nexum` lists
  the roster the router serves, and the models bind to model roles like any
  other provider.
- **The model presets.** Three built-in presets assign every role, each with
  its own fallback chains:
  - `castiron` — mixed MiniMax + Nexum: `default` → `nexum/deepseek-v4.1-flash`,
    `slow`/`plan`/`advisor`/`judge` → `MiniMax-M4`, `smol` and the small roles →
    `MiniMax-M3.1-Flash`, `task` → `nexum/qwen-3.8-max`;
  - `castiron-minimax` — MiniMax only: the cheapest capable model
    (`MiniMax-M3.1-Flash`) covers every high-volume role including `task`, and
    `MiniMax-M4` is reserved for `slow`/`plan`/`advisor`/`judge`;
  - `castiron-nexum` — Nexum only: fast/omni router models for the light roles,
    `qwen-3.8-max` for the heavy ones.

  Role assignment prioritizes cost: the cheapest model that meets a role's
  effort bar takes the high-volume roles, the expensive strongest model is kept
  for the few hard roles, and fallback chains are ordered cheapest-first inside
  the preset's provider set. The preset matching your logged-in providers
  applies itself when you configured no roles of your own (both → `castiron`,
  MiniMax only → `castiron-minimax`, Nexum only → `castiron-nexum`);
  `/modelpreset switch <name>` turns any of them on explicitly.

## Install

```sh
curl -fsSL https://raw.githubusercontent.com/algochad/castiron/main/install.sh | sh
```

That fetches the prebuilt linux-x64 binary from the fork's
[latest release](https://github.com/algochad/omp-castiron/releases/latest),
verifies its SHA-256 before installing, puts it in `~/.local/share/castiron` and
links `~/.local/bin/castiron`. The binary is self-contained — no node, no bun.

Pin or relocate it with `sh -s -- --version v19.8.6`, `--home <dir>`,
`--bin-dir <dir>`; `sh -s -- --help` lists everything.

Only linux-x64 is published. Elsewhere, build the fork:

```sh
git clone https://github.com/algochad/omp-castiron
cd omp-castiron/packages/coding-agent
bun scripts/build-binary.ts   # needs the repo's dependencies (bun install at the root)
```

and run it through this repo's dev launcher (`bin/castiron.mjs`), which resolves
the fork binary at `~/Projects/omp-castiron/packages/coding-agent/binaries/omp-linux-x64`
or `CASTIRON_BIN`.

## Update

```sh
castiron update          # check GitHub releases and replace the binary in place
castiron upgrade         # alias for update
castiron update --check  # report whether a newer release exists
```

CastIron releases come from
[algochad/omp-castiron](https://github.com/algochad/omp-castiron/releases):
`update` downloads `castiron-linux-x64`, verifies its SHA-256, probes it, and
atomically replaces the running binary — open sessions keep running, and the
next launch uses the new build. `--canary` / `--stable` choose a release channel
(persisted as `update.channel`), `--check` reports without installing, and
`castiron update --plugins` still upgrades installed plugins.

The fork tracks upstream omp automatically: a scheduled workflow checks
[can1357/oh-my-pi](https://github.com/can1357/oh-my-pi) releases, merges clean
updates into `main`, builds the binary, and publishes the matching CastIron
release so `castiron update` picks upstream updates up. An upstream merge that
conflicts with CastIron changes opens an issue on the fork naming the files to
resolve.

## Use

```sh
castiron                            # start a session
castiron "fix the failing test"     # start a session with a prompt
castiron --continue                 # any omp flag works
```

The installer sets `theme.dark: castiron` and the terminal title prefix
`CastIron` in the omp config. A theme you picked yourself, and a title prefix
you set, are both left alone. The binary is the omp fork, so `castiron --version`
reports `omp/19.8.6`.

On Omarchy, CastIron follows the desktop's active theme instead (Tern too, the terminal CastIron Desktop embeds: the installer adds the web client of a Tern fork, `github.com/algochad/tern`, whose only change from upstream is the theme sync): the installer
puts a generator (`~/.local/share/castiron/omarchy-theme.awk`) and a theme-set
hook in place. The hook reads the active `colors.toml` and writes the custom
`omarchy-system` omp theme, selected for both theme slots, and the welcome logo
takes its gradient from that theme. A palette is a set of hues, not of legible
pairs, so every colour is moved until it clears a WCAG contrast floor (4.5:1
body text, 3.5:1 dim text and code comments, 3:1 borders); the result reads on
light and dark themes alike. Switching with `omarchy theme set` updates
CastIron's palette; a theme you picked inside CastIron is left alone.

## CastIron Desktop

A desktop GUI for CastIron lives in [`desktop/`](desktop/): a fork of
[Pi Desktop](https://github.com/FaqFirebase/pi-desktop) (Apache-2.0) that
defaults to the omp-compatible engine and prefers the CastIron binary, with
CastIron branding and a local Linux installer. See
[`desktop/README.md`](desktop/README.md) and
[`desktop/UPSTREAM.md`](desktop/UPSTREAM.md).

Build and install it on Linux from this repository:

```sh
cd desktop
npm ci
bash scripts/install-local-linux.sh
```

That installs **CastIron Desktop** under `~/.local/lib/castiron-desktop`,
with a `castiron-desktop` command and an application-menu launcher.

On Omarchy, the desktop follows the active Omarchy theme like the CLI: it
reads `~/.local/state/omarchy/current/theme/colors.toml` (the rendered
`omp.json` / `pi.json` only fill in what that file omits) into the
`Omarchy System` user theme, selects it on first launch when you have not
chosen a theme, and updates live when `omarchy theme set` switches themes.
Text colours are lifted to the same WCAG floors as the CLI's, text on an
accent or error fill uses the theme's own ink, and the logo repaints with the
theme.

## The Nexum provider

```sh
omp login nexum    # paste a Dialagram key (dgr_…)
omp models nexum   # the roster the router serves
```

Run `/login nexum` once per key: every stored credential joins omp's
multi-account selection, so a usage-limit hit rotates to a sibling key on its
own. `NEXUM_API_KEY` is the fallback when no credential is stored.

The router's models can be bound to roles like any other provider:

```yaml
# ~/.omp/agent/config.yml
modelRoles:
  default: nexum/qwen-3.8-max:high
  smol: nexum/qwen-3.8-omni-flash:medium
  slow: nexum/qwen-3.8-max:xhigh
```

## License

MIT. The fork keeps upstream omp's license; see the fork's `LICENSE`.
