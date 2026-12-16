#!/usr/bin/env bash
# Construit l'installateur Windows : bash installateur/build-setup.sh [dossier de sortie]
# Prérequis (Linux) : makensis (apt install nsis), curl, sha256sum.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
OUT="${1:-$ROOT/dist}"
mkdir -p "$OUT" && OUT="$(cd "$OUT" && pwd)" # chemin absolu : makensis résout les chemins relatifs depuis installateur/
NODE_VERSION="${NODE_VERSION:-v26.15.0}"
VERSION="$(node -p "require('$ROOT/package.json').version")"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$OUT" "$WORK/app" "$WORK/node"

# Node.js pour Windows, vérifié avec les sommes officielles
CACHE="${NODE_CACHE:-$HOME/.cache/cockpit-node/$NODE_VERSION}"
mkdir -p "$CACHE"
if [ ! -f "$CACHE/node.exe" ]; then
  curl -sfL "https://nodejs.org/dist/$NODE_VERSION/win-x64/node.exe" -o "$CACHE/node.exe"
  curl -sfL "https://raw.githubusercontent.com/nodejs/node/$NODE_VERSION/LICENSE" -o "$CACHE/LICENSE"
fi
EXPECTED="$(curl -sfL "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt" | awk '$2=="win-x64/node.exe"{print $1}')"
ACTUAL="$(sha256sum "$CACHE/node.exe" | cut -d' ' -f1)"
[ "$EXPECTED" = "$ACTUAL" ] || { echo "Somme SHA-256 de node.exe incorrecte" >&2; exit 1; }
cp "$CACHE/node.exe" "$CACHE/LICENSE" "$WORK/node/"

# Fichiers de l'application (sans données, tests ni scripts de la version zip)
for n in server public connector outils seed package.json README.md CHANGELOG.md; do cp -r "$ROOT/$n" "$WORK/app/"; done

makensis -V2 -DVERSION="$VERSION" -DSRC="$WORK/app" -DNODE="$WORK/node" -DOUTDIR="$OUT" "$HERE/cockpit-setup.nsi"
ls -la "$OUT/Cockpit-EDN-2027-Setup-$VERSION.exe"
