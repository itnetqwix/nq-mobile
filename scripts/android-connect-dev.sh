#!/usr/bin/env bash
# Connect an installed NetQwix Android dev client to Metro over USB (most reliable).
# Wi‑Fi/LAN URLs break when the Mac changes network or the router isolates clients.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=/dev/null
source "$ROOT/scripts/android-dev-env.sh"

PORT="${EXPO_METRO_PORT:-8081}"
PACKAGE="com.netqwix.app"
DEV_URL="http://127.0.0.1:${PORT}"
ENCODED_URL="$(node -e "console.log(encodeURIComponent(process.argv[1]))" "$DEV_URL")"
DEEP_LINK="exp+netqwix://expo-development-client/?url=${ENCODED_URL}"

echo "=== NetQwix Android → Metro (USB) ==="

DEVICE_STATE="$(adb devices | awk 'NR>1 && $1 != "" { print $2; exit }')"
if [[ "$DEVICE_STATE" == "unauthorized" ]]; then
  echo ""
  echo "Phone connected but USB debugging is not authorized."
  echo "Unplug USB, replug, tap Allow on the phone, then re-run:"
  echo "  npm run android:connect"
  exit 1
fi
if [[ -z "$DEVICE_STATE" || "$DEVICE_STATE" == "offline" ]]; then
  echo "No Android device on USB. Plug in the phone and enable USB debugging."
  exit 1
fi

adb reverse "tcp:${PORT}" "tcp:${PORT}"
echo "USB port forward: phone 127.0.0.1:${PORT} → Mac Metro :${PORT}"

if curl -sf "http://127.0.0.1:${PORT}/status" >/dev/null 2>&1; then
  echo "Metro is running on port ${PORT}."
else
  echo ""
  echo "Metro is NOT running on port ${PORT}."
  echo "In another terminal, start it with:"
  echo "  cd $ROOT && npm start"
  echo ""
  echo "Then re-run:"
  echo "  npm run android:connect"
  exit 1
fi

echo "Opening NetQwix with ${DEV_URL} …"
adb shell am start -a android.intent.action.VIEW -d "$DEEP_LINK" 2>/dev/null \
  || adb shell monkey -p "$PACKAGE" -c android.intent.category.LAUNCHER 1 >/dev/null

echo ""
echo "If the dev launcher still shows an old server, tap Enter URL manually and paste:"
echo "  exp://127.0.0.1:${PORT}"
echo ""
echo "Do NOT use Expo Go. Use the NetQwix app icon."
