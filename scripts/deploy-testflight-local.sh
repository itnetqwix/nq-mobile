#!/usr/bin/env bash
# TestFlight: build on this Mac (free) + submit via EAS Submit (same profiles as cloud deploy).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ "$(xcode-select -p 2>/dev/null)" == *"CommandLineTools"* && -d /Applications/Xcode.app/Contents/Developer ]]; then
  export DEVELOPER_DIR="/Applications/Xcode.app/Contents/Developer"
fi

echo "NetQwix TestFlight — local build + EAS submit"
echo "============================================="
echo "This uses eas build --local (no EAS cloud build minutes)."
echo ""

bash scripts/store-preflight.sh
echo ""
bash scripts/ios-local-preflight.sh
echo ""

eas build --platform ios --profile testflight --local --non-interactive

echo ""
echo "Uploading to App Store Connect..."
IPA="$(ls -t "$ROOT"/build-*.ipa 2>/dev/null | head -1)"
if [[ -z "$IPA" || ! -f "$IPA" ]]; then
  echo "No local build-*.ipa found — did eas build --local finish?"
  exit 1
fi
echo "Submitting $IPA"
eas submit --platform ios --profile testflight --path "$IPA" --non-interactive

echo ""
echo "Done. Check TestFlight processing:"
echo "  https://appstoreconnect.apple.com/apps/6778370988/testflight/ios"
