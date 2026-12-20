#!/bin/bash
# Stop hook: runs when Claude is about to finish.
# Runs a type check. If it fails, Claude keeps going and fixes the errors.
# Exit 2 = do not stop; the errors are shown to Claude.

# shellcheck source=lib.sh
. "${BASH_SOURCE[0]%/*}/lib.sh" 2>/dev/null
declare -F json_get >/dev/null || exit 0

INPUT="$(cat)"
PROJECT="${CLAUDE_PROJECT_DIR:-$(pwd)}"
TSC="$PROJECT/node_modules/.bin/tsc"

# Avoid an endless loop: if Claude is already continuing because of this hook, let it finish.
if [[ "$(json_get "$INPUT" "stop_hook_active")" == "true" ]]; then
  exit 0
fi

# Nothing to check until the project has TypeScript set up.
[[ ! -f "$PROJECT/tsconfig.json" || ! -x "$TSC" ]] && exit 0

cd "$PROJECT" || exit 0
OUTPUT="$("$TSC" --noEmit 2>&1)"
STATUS=$?

if [[ $STATUS -ne 0 ]]; then
  echo "TypeScript errors remain. Fix them before finishing:" >&2
  printf '%s\n' "$OUTPUT" | head -40 >&2
  exit 2
fi

exit 0
