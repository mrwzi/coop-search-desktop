#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
TEMP_HOME="$(mktemp -d)"
trap 'rm -rf "$TEMP_HOME"' EXIT
mkdir -p "$TEMP_HOME/fakebin"
printf '#!/usr/bin/env bash\nexit 0\n' > "$TEMP_HOME/fakebin/bun"
chmod 755 "$TEMP_HOME/fakebin/bun"
PATH="$TEMP_HOME/fakebin:$PATH" HOME="$TEMP_HOME/home" XDG_DATA_HOME="$TEMP_HOME/data" XDG_BIN_HOME="$TEMP_HOME/bin" \
  bash "$ROOT/install-linux.sh"
test -x "$TEMP_HOME/bin/coop-search"
test -f "$TEMP_HOME/data/applications/coop-search.desktop"
test -f "$TEMP_HOME/data/coop-search-desktop/start-macos-linux.sh"
test ! -e "$TEMP_HOME/data/coop-search-desktop/local_app/data"
grep -q 'Name=Co-op Search' "$TEMP_HOME/data/applications/coop-search.desktop"
echo "Linux installer smoke check passed."
