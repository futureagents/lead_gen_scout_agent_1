#!/bin/bash
# PreToolUse hook for Bash.
# Blocks shell commands that name a .env file (cat .env.local, grep KEY .env, cp .env ...).
# .env.example is allowed. Code such as "process.env.NAME" is not a file and is allowed.
# Exit 2 = block the command and show the message to Claude.

# shellcheck source=lib.sh
. "${BASH_SOURCE[0]%/*}/lib.sh" 2>/dev/null
if ! declare -F json_get >/dev/null; then
  echo "Blocked: the hook helper .claude/hooks/lib.sh could not be loaded, so this check cannot run. Ask the user to restore it." >&2
  exit 2
fi

INPUT="$(cat)"
COMMAND="$(json_get "$INPUT" "tool_input.command")"

[[ -z "$COMMAND" ]] && exit 0

# Find every ".env..." word that does not follow a letter, digit or underscore.
# Pure bash on purpose: no outside program that could be missing.
PATTERN='(^|[^A-Za-z0-9_])(\.env[A-Za-z0-9_.-]*)'
REST="$COMMAND"

while [[ "$REST" =~ $PATTERN ]]; do
  name="${BASH_REMATCH[2]}"
  REST="${REST#*"${BASH_REMATCH[0]}"}"
  # Drop a full stop at the end of a sentence, e.g. "see .env.example."
  while [[ "$name" == *. ]]; do name="${name%.}"; done
  if [[ "$name" != ".env.example" ]]; then
    echo "Blocked: this command names $name, which holds real keys. Never read, print, copy or change .env files. Use .env.example for the names." >&2
    exit 2
  fi
done

exit 0
