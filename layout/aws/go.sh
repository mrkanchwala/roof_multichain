#!/usr/bin/env bash
# Runs on the AWS box (burst runner): the B52 layout check. Staged by stage.sh.
# Results in burst-results/layout/ (screenshots + findings.json) and burst-results/run.txt.
set -uo pipefail
mkdir -p burst-results
docker run --rm --ipc=host -v "$PWD":/w -w /w/runner mcr.microsoft.com/playwright:v1.66.0-noble bash -c '
  set -e
  npm init -y >/dev/null && npm i --no-audit --no-fund --silent playwright@1.66.0 smol-toml@1.9.1
  set +e; node check.mjs --site /w/dist --screens /w/dist-layout --out /w/burst-results/layout
  echo "RUN EXIT $?"' 2>&1 | tee burst-results/run.txt
