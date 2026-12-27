#!/bin/sh
# out/steam-deck-keyboard.zip and its .sha256, from the files the simulator tested; the same input gives the same zip
set -eu
cd "$(dirname "$0")/.."
list=$(node scripts/provenance.mjs package-list)
mkdir -p out
printf '%s\n' "$list" | python3 -c '
import hashlib, sys, zipfile
name = "steam-deck-keyboard"
with zipfile.ZipFile(f"out/{name}.zip", "w") as z:
    for line in sys.stdin.read().splitlines():
        src, dst = line.split("\t")
        info = zipfile.ZipInfo(f"{name}/{dst}", date_time=(2020, 1, 1, 0, 0, 0))
        info.external_attr = 0o644 << 16
        with open(src, "rb") as f:
            z.writestr(info, f.read(), zipfile.ZIP_DEFLATED, 9)
with open(f"out/{name}.zip", "rb") as f:
    sha = hashlib.sha256(f.read()).hexdigest()
with open(f"out/{name}.zip.sha256", "w") as f:
    f.write(f"{sha}  {name}.zip\n")
print(f"out/{name}.zip {sha}")
'
