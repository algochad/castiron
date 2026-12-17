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

## Install

The fork is [algochad/omp-castiron](https://github.com/algochad/omp-castiron), a
fork of `can1357/oh-my-pi`.

```sh
mise use -g github:algochad/omp-castiron   # installs `omp` from the fork
```

Then put the CastIron CLI on `PATH`:

```sh
ln -sfn "$(pwd)/bin/castiron.mjs" ~/.local/bin/castiron
```

## Use

```sh
castiron                            # start a session
castiron "fix the failing test"     # start a session with a prompt
castiron --continue                 # any omp flag works
```

The launcher runs the fork's binary, sets `theme.dark: castiron` in the omp
config, and sets the terminal title prefix to `CastIron`. A theme you picked
yourself, and a title prefix you set, are both left alone.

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
