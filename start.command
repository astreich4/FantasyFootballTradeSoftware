#!/bin/zsh
set -e

SCRIPT_DIR=${0:A:h}
cd "$SCRIPT_DIR"

if command -v node >/dev/null 2>&1; then
  NODE_BIN=$(command -v node)
elif [[ -x "/Users/adamstreich/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node" ]]; then
  NODE_BIN="/Users/adamstreich/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
else
  echo "Dynasty Room needs Node.js 20 or newer. Install it from https://nodejs.org and run this file again."
  read -k 1 "?Press any key to close."
  exit 1
fi

echo "Starting Dynasty Room…"
"$NODE_BIN" server.mjs
