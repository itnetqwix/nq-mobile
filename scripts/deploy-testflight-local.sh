#!/usr/bin/env bash
# TestFlight: build on this Mac (free) + submit via EAS Submit (same profiles as cloud deploy).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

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
eas submit --platform ios --profile testflight --latest --non-interactive

echo ""
echo "Done. Check TestFlight processing:"
echo "  https://appstoreconnect.apple.com/apps/6778370988/testflight/ios"
