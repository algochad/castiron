# Upstream: Pi Desktop

CastIron Desktop is a fork of [FaqFirebase/pi-desktop](https://github.com/FaqFirebase/pi-desktop),
licensed under the Apache License 2.0 (see `LICENSE`).

- Upstream commit: `a114e4fa1861b8e3f2c0311e1ac3284b2c6e630a`
- Upstream project: https://github.com/FaqFirebase/pi-desktop

## Changes in this fork

- Rebranded the application as **CastIron Desktop** (`dev.castiron.desktop`,
  `castiron-desktop.desktop`, CastIron icon, product name, data directory
  `~/.config/castiron-desktop`, and local Linux launcher/installer).
- Engine resolution prefers the CastIron binary (`castiron`) in the
  omp-compatible engine slot and in auto-detection, falling back to `omp` and
  then `pi`. Added CastIron install locations and tests.
- Disabled the upstream Pi Desktop update feed. CastIron Desktop will not offer
  Pi Desktop releases as its own updates.
- Kept upstream Pi RPC compatibility, which CastIron inherits as an omp fork.
- Added the local Linux installer used by this repository.

All upstream source, tests, and documentation remain under the Apache-2.0
license in `LICENSE`; see `CONTRIBUTING.md` and `CLA.md` for upstream
contribution terms (not applicable to CastIron changes unless submitted
upstream).
