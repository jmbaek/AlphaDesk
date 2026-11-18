#!/bin/bash
set -euo pipefail

ROOT="/Users/jbaek/Documents/AlphaDesk"
LABEL="com.jbaek.alpha-desk"
DOMAIN="gui/$(id -u)"

cd "$ROOT"
export PATH="/usr/local/bin:/usr/bin:/bin"

echo "Building Alpha Desk..."
npm run build

if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
  echo "Restarting LaunchAgent ${LABEL}..."
  launchctl kickstart -k "$DOMAIN/$LABEL"
else
  echo "LaunchAgent ${LABEL} is not loaded. Run scripts/alpha-desk-install.sh" >&2
  exit 1
fi
