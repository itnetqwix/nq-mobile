#!/usr/bin/env bash
# TestFlight: build on this Mac (free) + submit via EAS Submit (same profiles as cloud deploy).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ "$(xcode-select -p 2>/dev/null)" == *"CommandLineTools"* && -d /Applications/Xcode.app/Contents/Developer ]]; then
  export DEVELOPER_DIR="/Applications/Xcode.app/Contents/Developer"
fi

RED='\033[0;31m'
NC='\033[0m'
fail() { echo -e "${RED}✗${NC} $1"; exit 1; }
ok() { echo "✓ $1"; }

# Store/production builds must use a LIVE Stripe publishable key (value is never printed).
require_live_stripe_key() {
  local key="${EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY:-}"
  if [[ -z "$key" && -f .env ]]; then
    key="$(grep -E '^[[:space:]]*(export[[:space:]]+)?EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY=' .env | tail -1 | sed -E 's/^[^=]*=//; s/^[[:space:]]*["'"'"']?//; s/["'"'"']?[[:space:]]*$//' || true)"
  fi
  if [[ -z "$key" ]]; then
    fail "EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY is not set (env or .env). Store builds need a pk_live_* key."
  fi
  if [[ "$key" != pk_live_* ]]; then
    fail "EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY is not a live key (must start with pk_live_). Refusing to build for the store with a test/invalid key."
  fi
  ok "Stripe publishable key is a live key (pk_live_*)"
}

require_live_stripe_key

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
