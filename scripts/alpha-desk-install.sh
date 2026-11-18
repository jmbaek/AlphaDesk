#!/bin/bash
set -euo pipefail

ROOT="/Users/jbaek/Documents/AlphaDesk"
LOG_DIR="$HOME/Library/Logs/AlphaDesk"
DOMAIN="gui/$(id -u)"

chmod +x "$ROOT/scripts/alpha-desk-start.sh" "$ROOT/scripts/alpha-desk-restart.sh"

mkdir -p "$HOME/Library/LaunchAgents" "$LOG_DIR" "$ROOT/data/universe"

install_agent() {
  local label="$1"
  local plist_src="$ROOT/scripts/${label}.plist"
  local plist_dst="$HOME/Library/LaunchAgents/${label}.plist"
  cp "$plist_src" "$plist_dst"
  if launchctl print "$DOMAIN/$label" >/dev/null 2>&1; then
    launchctl bootout "$DOMAIN" "$plist_dst" || true
  fi
  launchctl bootstrap "$DOMAIN" "$plist_dst"
  launchctl enable "$DOMAIN/$label" || true
}

install_agent "com.jbaek.alpha-desk"
launchctl kickstart -k "$DOMAIN/com.jbaek.alpha-desk"

install_agent "com.jbaek.alpha-desk.universe"

echo "Alpha Desk LaunchAgent loaded."
echo "URL: http://localhost:3001"
echo "Daily universe score: 7:00 AM local time (com.jbaek.alpha-desk.universe)"
echo "Snapshots: $ROOT/data/universe/"
echo "Logs: $LOG_DIR"
echo "After code changes: $ROOT/scripts/alpha-desk-restart.sh"
echo "Run universe now: npm run universe:daily"
echo "Unload server: launchctl bootout $DOMAIN $HOME/Library/LaunchAgents/com.jbaek.alpha-desk.plist"
echo "Unload daily job: launchctl bootout $DOMAIN $HOME/Library/LaunchAgents/com.jbaek.alpha-desk.universe.plist"
