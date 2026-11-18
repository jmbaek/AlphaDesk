#!/bin/bash
set -euo pipefail

ROOT="/Users/jbaek/Documents/AlphaDesk"
NODE="/usr/local/bin/node"
NEXT_BIN="$ROOT/node_modules/next/dist/bin/next"

cd "$ROOT"

export HOME="/Users/jbaek"
export PATH="/usr/local/bin:/usr/bin:/bin"
export NODE_ENV="production"
export PORT="3001"

# Prefer launching Node directly from launchd. This script is for
# manual starts and for copies under ~/Library/Application Support.

if [[ ! -x "$NODE" ]]; then
  echo "Node not found at $NODE" >&2
  exit 1
fi

if [[ ! -x "$NEXT_BIN" ]]; then
  echo "Next.js is not installed. Run npm install in $ROOT" >&2
  exit 1
fi

if [[ ! -d "$ROOT/.next" ]]; then
  echo "No production build found. Run: npm run build" >&2
  exit 1
fi

exec "$NODE" "$NEXT_BIN" start -H 0.0.0.0 -p 3001
