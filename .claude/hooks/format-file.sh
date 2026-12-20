#!/bin/bash
# PostToolUse hook for Edit and Write.
# Formats the file Claude just changed with the project's own Prettier.
# Never blocks: if Prettier is not installed yet, it does nothing.

# shellcheck source=lib.sh
. "${BASH_SOURCE[0]%/*}/lib.sh" 2>/dev/null
declare -F json_get >/dev/null || exit 0

INPUT="$(cat)"
FILE_PATH="$(json_get "$INPUT" "tool_input.file_path")"
PROJECT="${CLAUDE_PROJECT_DIR:-$(pwd)}"
PRETTIER="$PROJECT/node_modules/.bin/prettier"

[[ -z "$FILE_PATH" || ! -f "$FILE_PATH" ]] && exit 0
[[ ! -x "$PRETTIER" ]] && exit 0

cd "$PROJECT" || exit 0
"$PRETTIER" --write --ignore-unknown "$FILE_PATH" >/dev/null 2>&1

exit 0
