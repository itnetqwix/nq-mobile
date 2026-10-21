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
if [[ -z "$DEV_DIR" ]]; then
  fail "No Xcode developer directory — install Xcode from the Mac App Store"
fi
if [[ "$DEV_DIR" == *"CommandLineTools"* ]]; then
  fail "Command Line Tools only — install full Xcode, then run: sudo xcode-select -s /Applications/Xcode.app/Contents/Developer"
fi
if ! xcodebuild -version >/dev/null 2>&1; then
  fail "xcodebuild failed — open Xcode once to accept the license and install components"
fi
ok "Xcode usable ($(xcodebuild -version | head -1))"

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
