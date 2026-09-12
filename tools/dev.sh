#!/usr/bin/env bash
# ── StillKickin dev server ──────────────────────
# Starts Vite with HMR, accessible on the local network.
# Your phone can reach it at https://<lan-ip>:3000

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

if [ ! -d node_modules ]; then
    echo "Installing dependencies..."
    npm install
fi

echo ""
echo "  StillKickin dev server"
echo "  ──────────────────────"
echo "  Local:    https://localhost:3000"
echo "  Network:  https://$(hostname -I | awk '{print $1}'):3000"
echo ""
echo "  Open the Network URL on your phone."
echo "  Add to Home Screen for full PWA experience."
echo ""

npx vite --host 0.0.0.0 --port 3000
