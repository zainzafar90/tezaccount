#!/usr/bin/env bash
set -euo pipefail

MESSAGE="${1:-}"
CHANNEL="${CHANNEL:-production}"
ENVIRONMENT="${ENVIRONMENT:-$CHANNEL}"
PLATFORM="${PLATFORM:-all}"

if [ -z "$MESSAGE" ]; then
  echo "Usage: $0 \"Short description of update\" (optional env: CHANNEL=production PLATFORM=all|android|ios)" >&2
  exit 1
fi

case "$PLATFORM" in
  all|android|ios) ;;
  *)
    echo "Invalid PLATFORM=$PLATFORM (expected all, android, or ios)." >&2
    exit 1
    ;;
esac

if [ "${ALLOW_DIRTY:-0}" != "1" ] && [ -n "$(git status --porcelain)" ]; then
  echo "Working tree has uncommitted changes. Commit first (or pass ALLOW_DIRTY=1)." >&2
  exit 1
fi

if [ -z "${EXPO_TOKEN:-}" ] && [ -f "$HOME/.config/expo/token" ]; then
  EXPO_TOKEN="$(tr -d ' \r\n' < "$HOME/.config/expo/token")"
  export EXPO_TOKEN
fi

export EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-https://tezaccount.com}"
export EXPO_PUBLIC_WEB_URL="${EXPO_PUBLIC_WEB_URL:-https://tezaccount.com}"
export EXPO_PUBLIC_COMMIT_SHA="$(git rev-parse --short=8 HEAD)"

case "$EXPO_PUBLIC_API_URL" in
  https://*) ;;
  *)
    echo "Refusing OTA publish: EXPO_PUBLIC_API_URL must start with https:// (got: $EXPO_PUBLIC_API_URL)." >&2
    exit 1
    ;;
esac

cd "$(dirname "$0")/../apps/mobile"

TMP_DIST=""
cleanup() {
  if [ -n "$TMP_DIST" ]; then
    rm -rf "$TMP_DIST"
  fi
}
trap cleanup EXIT

echo "Publishing OTA update ($EXPO_PUBLIC_COMMIT_SHA) to channel=$CHANNEL env=$ENVIRONMENT platform=$PLATFORM api=$EXPO_PUBLIC_API_URL"

EXTRA_ARGS=()
if [ "$(uname -s)" = "Linux" ] && [ "$(uname -m)" = "aarch64" ]; then
  TMP_DIST="$(mktemp -d)"
  EXPORT_PLATFORMS=()
  if [ "$PLATFORM" = "all" ]; then
    EXPORT_PLATFORMS=(--platform ios --platform android)
  else
    EXPORT_PLATFORMS=(--platform "$PLATFORM")
  fi
  echo "ARM64 Linux detected: exporting JS bundle with --no-bytecode before EAS upload"
  npx expo export "${EXPORT_PLATFORMS[@]}" --no-bytecode --output-dir "$TMP_DIST"
  EXTRA_ARGS=(--skip-bundler --input-dir "$TMP_DIST")
fi

npx -y eas-cli@latest update \
  --channel "$CHANNEL" \
  --environment "$ENVIRONMENT" \
  --platform "$PLATFORM" \
  --message "$MESSAGE" \
  --non-interactive \
  "${EXTRA_ARGS[@]}"
