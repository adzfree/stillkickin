#!/usr/bin/env bash
# ── One-shot: install deps, generate icons, build ──

set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_DIR"

echo "Installing dependencies..."
npm install

echo "Generating icons..."
node tools/generate-icons.js

echo "Building for production..."
npx vite build

echo ""
echo "Done. Output in dist/"
echo "  Total size: $(du -sh dist/ | cut -f1)"
