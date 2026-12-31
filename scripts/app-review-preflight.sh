#!/usr/bin/env bash
# App Store Review readiness (local checks only — no ASC upload).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

ok() { echo -e "${GREEN}✓${NC} $1"; }
warn() { echo -e "${YELLOW}!${NC} $1"; }
fail() { echo -e "${RED}✗${NC} $1"; exit 1; }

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

echo "App Store Review preflight (2.1 Information Needed)"
echo "===================================================="

API_URL=$(node -pe "JSON.parse(require('fs').readFileSync('eas.json','utf8')).build.production.env.EXPO_PUBLIC_API_BASE_URL")
ok "Store build API: $API_URL"
require_live_stripe_key
if [[ "$API_URL" != "https://api-netqwix.com" ]]; then
  warn "Reviewer demo accounts must exist on the same API as this build"
fi

check_file() {
  local path="$1" label="$2"
  if [[ -f "$path" ]]; then ok "$label"; else fail "Missing: $path ($label)"; fi
}

check_file "src/features/account-lifecycle/screens/DeleteAccountScreen.tsx" "In-app account deletion UI"
check_file "src/features/settings/screens/BlockedUsersScreen.tsx" "Blocked users UI"
check_file "src/features/settings/api/privacyApi.ts" "Block/report API client"
check_file "docs/store-and-release/app-review-notes.template.txt" "App Review notes template"
check_file "docs/store-and-release/APP_STORE_REVIEW.md" "App Review runbook"

ASC_ID=$(node -pe "JSON.parse(require('fs').readFileSync('eas.json','utf8')).submit.production.ios.ascAppId")
BUNDLE=$(node -pe "JSON.parse(require('fs').readFileSync('app.json','utf8')).expo.ios.bundleIdentifier")
ok "ASC app id: $ASC_ID · bundle: $BUNDLE"

if grep -q "REPLACE_WITH" eas.json 2>/dev/null; then
  warn "eas.json still contains REPLACE_WITH placeholders"
fi

echo ""
echo "Manual checklist (cannot verify from git):"
echo "  [ ] EAS production: EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY (pk_live_*) — also set in the EAS environment, not only local .env"
echo "  [ ] Production reviewer Enthusiast + Expert accounts + passwords in ASC"
echo "  [ ] Physical-device screen recording URL in App Review Notes"
echo "  [ ] App Privacy + screenshots show real in-app UI"
echo "  [ ] Stripe secret key IP allowlist includes prod API egress"
echo ""
echo "Next: fill docs/store-and-release/app-review-notes.template.txt → App Store Connect → Resubmit"
echo "Guide: docs/store-and-release/APP_STORE_REVIEW.md"
