#!/usr/bin/env bash
# Stage one AWS run of the B52 layout check into STAGE_DIR, then send it with the burst runner (it runs
# go.sh). Builds both pages first: the real site (dist/, mainnet, exactly what ships) and the screens page
# (dist-layout/). Static files and the check only: no .env, no keys, no node_modules.
#
#   layout/aws/stage.sh STAGE_DIR
set -euo pipefail
STAGE=${1:?STAGE_DIR}
SITE=$(cd "$(dirname "$0")/../.." && pwd)
[ -e "$STAGE" ] && { echo "$STAGE exists: stage into a fresh folder" >&2; exit 1; }
cd "$SITE"
SAFU_POOL_NETWORK=mainnet npm run build >/dev/null
SAFU_POOL_NETWORK=mainnet npx vite build --config layout/vite.config.ts >/dev/null
mkdir -p "$STAGE/runner"
cp -r dist "$STAGE/dist"
cp -r dist-layout "$STAGE/dist-layout"
cp layout/check.mjs "$STAGE/runner/"
cp -r layout/hq "$STAGE/runner/hq"
cp layout/aws/go.sh "$STAGE/go.sh"
echo "staged $(du -sh "$STAGE" | cut -f1) at $STAGE"
