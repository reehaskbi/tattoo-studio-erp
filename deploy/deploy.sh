#!/usr/bin/env bash
# Publish www/ to the Hostinger VPS that serves https://erp.mhaanvia.tech.
# Run from the project folder in Git Bash:  bash deploy/deploy.sh
# Uses your SSH key (~/.ssh/id_ed25519). Bump VERSION in www/sw.js first so installed apps update.
# Each deploy goes into releases/<time>; "current" is switched only after the upload finishes,
# and the 5 newest releases are kept so you can roll back by re-pointing "current".
set -euo pipefail
HOST=root@189.72.185.44
APP=/var/www/inkhouse
TS=$(date +%Y%m%d-%H%M%S)
cd "$(dirname "$0")/.."

echo "Uploading www/ as release $TS…"
tar -C www -cf - . | ssh -o BatchMode=yes "$HOST" "set -e
  mkdir -p $APP/releases/$TS
  tar -x -C $APP/releases/$TS
  ln -sfn $APP/releases/$TS $APP/current
  cd $APP/releases && ls -1 | sort -r | tail -n +6 | xargs -r rm -rf --"
echo "Live: https://erp.mhaanvia.tech (release $TS)"
