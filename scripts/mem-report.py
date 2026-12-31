#!/usr/bin/env python3
"""Report resident memory of the CastIron stack from /proc.

PSS and SwapPSS come from smaps_rollup (shared pages are split, unlike RSS).
Groups: CLI sessions, the omp worker daemon, Tern daemon/tray/web serve, and
the CastIron Desktop process tree.

    python3 scripts/mem-report.py
"""
import os
import re

GROUPS = (
    ("cli", "castiron CLI sessions"),
    ("worker", "omp worker daemon"),
    ("tern-daemon", "Tern daemon"),
    ("tern-tray", "Tern tray"),
    ("tern-web", "Tern web serve"),
    ("desktop", "CastIron Desktop tree"),
)


def classify(cmd: str) -> tuple[str, str] | None:
    if "castiron-desktop" in cmd:
        if "--type=renderer" in cmd:
            return "desktop", "renderer"
        if "--type=gpu-process" in cmd:
            return "desktop", "gpu"
        if "--type=utility" in cmd:
            return "desktop", "utility"
        if "--type=zygote" in cmd:
            return "desktop", "zygote"
        return "desktop", "main"
    if "tern" in cmd:
        if "web serve" in cmd:
            return "tern-web", ""
        if "daemon" in cmd and "tern" in cmd:
            return "tern-daemon", ""
        if "/tern" in cmd and "tray" in cmd:
            return "tern-tray", ""
    if "__omp_worker_daemon" in cmd:
        return "worker", ""
    if "castiron-linux-x64" in cmd or "/.local/bin/castiron" in cmd or "omp-linux-x64" in cmd:
        if "castiron-desktop" in cmd:
            return None
        return "cli", ""
    return None


def read(pid: str) -> tuple[str, int, int] | None:
    try:
        with open(f"/proc/{pid}/cmdline", "rb") as file:
            cmd = file.read().replace(b"\0", b" ").decode("utf-8", "replace").strip()
        with open(f"/proc/{pid}/smaps_rollup") as file:
            rollup = file.read()
        pss = int(re.search(r"^Pss:\s+(\d+)", rollup, re.M).group(1))
        swap = int(re.search(r"^SwapPss:\s+(\d+)", rollup, re.M).group(1))
        return cmd, pss, swap
    except (OSError, AttributeError):
        return None


def main() -> None:
    rows: dict[str, list[tuple[int, int, int, str]]] = {}
    for pid in os.listdir("/proc"):
        if not pid.isdigit():
            continue
        proc = read(pid)
        if proc is None:
            continue
        cmd, pss, swap = proc
        kind = classify(cmd)
        if kind is None:
            continue
        rows.setdefault(kind[0], []).append((int(pid), pss, swap, f"{kind[1]} {cmd}" if kind[1] else cmd))

    total_pss = total_swap = 0
    for key, label in GROUPS:
        procs = sorted(rows.get(key, []), key=lambda row: -row[1])
        pss = sum(row[1] for row in procs)
        swap = sum(row[2] for row in procs)
        total_pss += pss
        total_swap += swap
        if not procs:
            continue
        print(f"{label:24s} n={len(procs):2d}  PSS {pss / 1024:7.1f} MiB  SwapPSS {swap / 1024:6.1f} MiB")
        for pid, proc_pss, proc_swap, desc in procs:
            print(f"    {pid:7d}  PSS {proc_pss / 1024:7.1f} MiB  SwapPSS {proc_swap / 1024:6.1f} MiB  {desc[:110]}")
    print(f"{'TOTAL':24s}        PSS {total_pss / 1024:7.1f} MiB  SwapPSS {total_swap / 1024:6.1f} MiB")


if __name__ == "__main__":
    main()
