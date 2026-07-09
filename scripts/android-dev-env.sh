#!/usr/bin/env bash
# Source this before any Android CLI:  source scripts/android-dev-env.sh
DEFAULT_ANDROID_SDK="/opt/homebrew/share/android-commandlinetools"
if [[ -z "${ANDROID_HOME:-}" || ! -d "$ANDROID_HOME" ]]; then
  export ANDROID_HOME="$DEFAULT_ANDROID_SDK"
fi
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:/opt/homebrew/bin:$PATH"
