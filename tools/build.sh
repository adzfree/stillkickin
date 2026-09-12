#!/usr/bin/env bash
# ── StillKickin build script ────────────────────
# Produces a static build in dist/ ready for deployment.
#
# Usage:
#   ./tools/build.sh          # Production build
#   ./tools/build.sh preview  # Build + start preview server
#
# For TWA / Play Store, you only need the dist/ output.

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

if [ ! -d node_modules ]; then
    npm install
fi

echo "Building..."
npx vite build

echo ""
echo "Build complete → dist/"
echo ""

if [ "$1" = "preview" ]; then
    echo "Starting preview server..."
    echo "  Network: https://$(hostname -I | awk '{print $1}'):4173"
    echo ""
    npx vite preview --host 0.0.0.0 --port 4173
fi
