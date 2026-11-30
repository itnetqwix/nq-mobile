#!/usr/bin/env bash
# Extra checks before a *local* iOS EAS build (free — does not use EAS cloud build quota).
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

echo "iOS local EAS build preflight"
echo "=============================="

command -v eas >/dev/null || fail "eas-cli not found — npm install -g eas-cli"

DEV_DIR="$(xcode-select -p 2>/dev/null || true)"
if [[ "$DEV_DIR" == *"CommandLineTools"* && -d /Applications/Xcode.app/Contents/Developer ]]; then
  export DEVELOPER_DIR="/Applications/Xcode.app/Contents/Developer"
  warn "xcode-select still points at CLT — using DEVELOPER_DIR=$DEVELOPER_DIR for this build"
  warn "For a permanent fix run: sudo xcode-select -s /Applications/Xcode.app/Contents/Developer"
  DEV_DIR="$DEVELOPER_DIR"
fi
if [[ -z "$DEV_DIR" ]]; then
  fail "No Xcode developer directory — install Xcode from the Mac App Store"
fi
if [[ "$DEV_DIR" == *"CommandLineTools"* ]]; then
  fail "Command Line Tools only — install full Xcode, then run: sudo xcode-select -s /Applications/Xcode.app/Contents/Developer"
fi
if ! xcodebuild -version >/dev/null 2>&1; then
  fail "xcodebuild failed — open Xcode once to accept the license and install components"
fi
XCODE_VER="$(xcodebuild -version | head -1)"
XCODE_MAJOR="$(xcodebuild -version | awk '/Xcode/ {print int($2)}')"
# Apple ITMS-90725: from April 2027 uploads need iOS 27 SDK (Xcode 27+).
# Local eas build --local uses this Mac's Xcode, not the EAS image pin.
if [[ -z "${XCODE_MAJOR}" || "${XCODE_MAJOR}" -lt 27 ]]; then
  fail "Need Xcode 27+ for App Store (got ${XCODE_VER}). Install from Mac App Store, then: sudo xcode-select -s /Applications/Xcode.app/Contents/Developer — or use cloud: npm run build:testflight"
fi
ok "Xcode usable (${XCODE_VER})"
warn "If archive fails with \"iOS X is not installed\", install that iOS platform in Xcode → Settings → Components"

# Local device/simulator builds fail mid-rsync with "No space left on device" when the
# data volume is nearly full (Stripe / LiveKit frameworks are large).
AVAIL_KB="$(df -k /System/Volumes/Data 2>/dev/null | awk 'NR==2 {print $4}')"
if [[ -n "${AVAIL_KB}" && "${AVAIL_KB}" -lt 5242880 ]]; then
  fail "Only ~$((AVAIL_KB / 1024))MB free on disk — need ≥5GB. Clear Xcode DerivedData: rm -rf ~/Library/Developer/Xcode/DerivedData/NetQwix-*"
fi
ok "Disk space OK (~$((AVAIL_KB / 1024 / 1024))GB free)"

command -v fastlane >/dev/null || fail "fastlane not found — brew install fastlane (required for eas build --local)"
ok "fastlane installed ($(fastlane --version 2>/dev/null | head -1))"

if ! eas whoami >/dev/null 2>&1; then
  fail "Not logged in to Expo — run: eas login"
fi
ok "Expo account: $(eas whoami 2>/dev/null | tail -1)"

echo "Applying patch-package patches..."
if ! npx patch-package >/dev/null 2>&1; then
  fail "patch-package failed — fix patches/ before building (native iOS compile depends on them)"
fi
ok "patch-package applied"

if [[ -n "$(git status --porcelain 2>/dev/null)" ]]; then
  if [[ "${ALLOW_DIRTY_TREE:-}" == "1" ]]; then
    warn "Working tree has uncommitted changes (ALLOW_DIRTY_TREE=1)"
  else
    fail "Uncommitted changes — commit or stash first, or ALLOW_DIRTY_TREE=1 to override"
  fi
else
  ok "Git working tree clean"
fi

HEAD="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
ok "Build will use commit $HEAD"

if [[ "${SKIP_RELEASE_CHECKS:-}" != "1" ]]; then
  echo "Running typecheck + lint (SKIP_RELEASE_CHECKS=1 to skip)..."
  npm run typecheck
  npm run lint
  ok "typecheck + lint passed"
fi

echo ""
ok "Ready for local iOS build (does not consume EAS cloud iOS build quota)"
