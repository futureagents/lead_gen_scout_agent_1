#!/bin/bash
# PreToolUse hook for Edit and Write.
# Blocks changes to .env files (real keys) and to anything inside .git/.
# .env.example is allowed: it holds names only.
# Exit 2 = block the edit and show the message to Claude.

# shellcheck source=lib.sh
. "${BASH_SOURCE[0]%/*}/lib.sh" 2>/dev/null
if ! declare -F json_get >/dev/null; then
  echo "Blocked: the hook helper .claude/hooks/lib.sh could not be loaded, so this check cannot run. Ask the user to restore it." >&2
  exit 2
fi

INPUT="$(cat)"
FILE_PATH="$(json_get "$INPUT" "tool_input.file_path")"

[[ -z "$FILE_PATH" ]] && exit 0

NAME="${FILE_PATH##*/}"

if [[ "$NAME" == ".env.example" ]]; then
  exit 0
fi

if [[ "$NAME" == ".env" || "$NAME" == .env.* ]]; then
  echo "Blocked: $NAME holds real keys. Add the variable NAME to .env.example and ask the user to fill in the value." >&2
  exit 2
fi

if [[ "$FILE_PATH" == .git/* || "$FILE_PATH" == */.git/* || "$NAME" == ".git" ]]; then
  echo "Blocked: files inside .git/ are managed by git. Use git commands instead." >&2
  exit 2
fi

exit 0
