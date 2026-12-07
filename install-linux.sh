#!/usr/bin/env bash
set -euo pipefail

SOURCE_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
APP_DIR="$DATA_HOME/coop-search-desktop"
BIN_DIR="${XDG_BIN_HOME:-$HOME/.local/bin}"
APP_HOME="$DATA_HOME/applications"

if [ ! -f "$SOURCE_DIR/runtime/bun" ] && ! command -v bun >/dev/null 2>&1; then
  echo "Download the Linux release ZIP with the included runtime."
  exit 1
fi
if ! command -v tar >/dev/null 2>&1; then
  echo "The tar utility is required to install the app."
  exit 1
fi

mkdir -p "$APP_DIR" "$BIN_DIR" "$APP_HOME"
if [ "$SOURCE_DIR" = "$(cd -- "$APP_DIR" && pwd)" ]; then
  echo "Co-op Search is already installed. Open it from the application menu."
  exit 0
fi
tar -C "$SOURCE_DIR" \
  --exclude='./.git' --exclude='./.git/*' \
  --exclude='./local_app/node_modules' --exclude='./local_app/node_modules/*' \
  --exclude='./local_app/data' --exclude='./local_app/data/*' \
  --exclude='./.env' --exclude='./.env.*' \
  -cf - . | tar -C "$APP_DIR" -xf -

if [ -f "$SOURCE_DIR/runtime/bun" ]; then
  mkdir -p "$APP_DIR/local_app/node_modules"
  cp -R "$SOURCE_DIR/local_app/node_modules/unpdf" "$APP_DIR/local_app/node_modules/"
fi
printf '#!/usr/bin/env bash\nexec bash %q "$@"\n' "$APP_DIR/start-macos-linux.sh" > "$BIN_DIR/coop-search"
chmod 755 "$BIN_DIR/coop-search" "$APP_DIR/start-macos-linux.sh"

desktop_escape() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  value="${value//%/%%}"
  printf '%s' "$value"
}
ESCAPED_LAUNCHER="$(desktop_escape "$BIN_DIR/coop-search")"
ESCAPED_WORKDIR="$(desktop_escape "$APP_DIR")"
cat > "$APP_HOME/coop-search.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Co-op Search
Comment=Find and review co-op jobs on this computer
Exec="$ESCAPED_LAUNCHER"
Path="$ESCAPED_WORKDIR"
Terminal=true
Categories=Office;Utility;
EOF
chmod 644 "$APP_HOME/coop-search.desktop"

echo "Installed Co-op Search for this Linux user."
echo "Open it from the application menu, or run: $BIN_DIR/coop-search"
echo "Your local profile data is kept in: $APP_DIR/local_app/data"
echo "The app needs internet access to search live listings; no account or cloud server is required."
