#!/usr/bin/env bash
set -euo pipefail

TARGET="${1:-android}"
APPLE_ENV_FILE="${APPLE_ASC_ENV:-$HOME/.config/tezaccount-apple/asc.env}"

if [ -z "${EXPO_TOKEN:-}" ] && [ -f "$HOME/.config/expo/token" ]; then
  EXPO_TOKEN="$(tr -d ' \r\n' < "$HOME/.config/expo/token")"
  export EXPO_TOKEN
fi

cd "$(dirname "$0")/../apps/mobile"

eas() {
  npx -y eas-cli@latest "$@"
}

extract_build_id() {
  node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[0].id))'
}

release_android() {
  if [ ! -f play-service-account.json ]; then
    echo "Missing apps/mobile/play-service-account.json (Play service account key)." >&2
    exit 1
  fi

  local build_id
  build_id=$(eas build -p android --profile production --non-interactive --wait --json | extract_build_id)

  echo "Built Android $build_id, uploading to Play internal testing"
  eas submit -p android --profile production --id "$build_id" --non-interactive --wait
}

load_apple_env() {
  if [ -f "$APPLE_ENV_FILE" ]; then
    set -a
    # shellcheck disable=SC1090
    . "$APPLE_ENV_FILE"
    set +a
  fi

  local missing=0
  for var in ASC_API_KEY_PATH ASC_API_KEY_ID ASC_API_KEY_ISSUER_ID ASC_APP_ID APPLE_TEAM_ID; do
    if [ -z "${!var:-}" ]; then
      echo "Missing $var (set it in $APPLE_ENV_FILE or environment)." >&2
      missing=1
    fi
  done

  if [ "$missing" -ne 0 ]; then
    exit 1
  fi

  if [ ! -f "$ASC_API_KEY_PATH" ]; then
    echo "Missing App Store Connect .p8 key file at $ASC_API_KEY_PATH." >&2
    exit 1
  fi

  export EXPO_ASC_API_KEY_PATH="$ASC_API_KEY_PATH"
  export EXPO_ASC_KEY_ID="$ASC_API_KEY_ID"
  export EXPO_ASC_ISSUER_ID="$ASC_API_KEY_ISSUER_ID"
  export EXPO_APPLE_TEAM_ID="$APPLE_TEAM_ID"
  if [ -n "${APPLE_TEAM_TYPE:-}" ]; then
    export EXPO_APPLE_TEAM_TYPE="$APPLE_TEAM_TYPE"
  fi
}

release_ios() {
  load_apple_env

  local build_id
  build_id=$(eas build -p ios --profile production --non-interactive --wait --json | extract_build_id)

  echo "Built iOS $build_id, uploading to App Store Connect / TestFlight"
  eas submit -p ios --profile production --id "$build_id" --non-interactive --wait
}

build_ios_simulator() {
  local build_id
  build_id=$(eas build -p ios --profile preview --non-interactive --wait --json | extract_build_id)

  echo "Built iOS Simulator preview $build_id (no store submission)"
}

case "$TARGET" in
  android)
    release_android
    ;;
  ios)
    release_ios
    ;;
  all)
    release_android
    release_ios
    ;;
  ios-sim)
    build_ios_simulator
    ;;
  *)
    echo "Usage: $0 [android|ios|all|ios-sim]" >&2
    exit 1
    ;;
esac
