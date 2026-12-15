#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../apps/mobile"

if [ ! -f play-service-account.json ]; then
  echo "Missing apps/mobile/play-service-account.json (Play service account key)." >&2
  exit 1
fi

eas() {
  npx -y eas-cli@latest "$@"
}

build_id=$(eas build -p android --profile production --non-interactive --wait --json \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[0].id))')

echo "Built $build_id, uploading to Play internal testing"
eas submit -p android --profile production --id "$build_id" --non-interactive --wait
