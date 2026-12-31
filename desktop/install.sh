#!/bin/bash
# CastIron Desktop — install from this repository on Linux.
exec bash "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/scripts/install-local-linux.sh" "$@"
