#!/bin/sh
# Run inside Linux amd64 with the pinned release mounted at /lean.
set -eu
cd "$(dirname "$0")"
export PATH=/lean/bin:$PATH
lean --version | grep 'version 4.8.0,'
mkdir -p ../.lean
lean -DwarningAsError=true -c ../.lean/depth.c Depth.lean
leanc -O3 -o ../.lean/depth ../.lean/depth.c -Wl,--gc-sections -s
sh check.sh
