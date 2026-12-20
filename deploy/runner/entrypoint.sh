#!/usr/bin/env bash
# Take one job, then stop. Docker starts the container again, and because everything a job can
# write to is memory that goes when the container stops, the next job finds nothing of the last.
set -Eeuo pipefail

# The runner's program files are read-only in the image, and it writes beside wherever its own
# program is. So the program (bin, 80 MB) is copied into memory and the rest (Node, 330 MB) is
# linked: what it writes, its work folder and its log, lands in memory with it.
run=/home/runner/run
mkdir -p "$run"
cp -r /opt/actions-runner/bin "$run/bin"
ln -s /opt/actions-runner/externals "$run/externals"
# Its name and key, made once by register.sh and mounted read-only.
for item in .runner .credentials .credentials_rsaparams; do ln -s "/state/$item" "$run/$item"; done

cd "$run"
exec ./bin/Runner.Listener run --once
