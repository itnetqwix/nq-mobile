#!/usr/bin/env bash
# Build/install Android dev client, then connect over USB (not LAN IP).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=/dev/null
source "$ROOT/scripts/android-dev-env.sh"

PORT="${EXPO_METRO_PORT:-8081}"

# Forward Metro before the app opens so 127.0.0.1 works immediately.
if adb devices | awk 'NR>1 && $2 == "device" { exit 0 } END { exit 1 }'; then
  adb reverse "tcp:${PORT}" "tcp:${PORT}" 2>/dev/null || true
fi

# Tell Expo / RN to use localhost in the dev-client deep link (USB + adb reverse).
export REACT_NATIVE_PACKAGER_HOSTNAME="${REACT_NATIVE_PACKAGER_HOSTNAME:-127.0.0.1}"

cd "$ROOT"
expo run:android "$@"

# expo run:android may open a stale LAN URL — always reconnect via USB.
bash "$ROOT/scripts/android-connect-dev.sh"
