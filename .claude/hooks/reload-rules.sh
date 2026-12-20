#!/bin/bash
# SessionStart hook (matcher: compact): runs after /compact or an automatic compact.
# Whatever this prints is added to Claude's context, so the key rules are fresh again.
# Claude Code re-reads CLAUDE.md by itself; this adds the short list and where the work stands.

PROJECT="${CLAUDE_PROJECT_DIR:-$(pwd)}"

cat <<'RULES'
Context was just compacted. The rules in CLAUDE.md still apply. The ones that matter most:
- Plan first and wait for "go". One feature at a time.
- npm run build must pass before you say "done".
- Never read, print or edit .env files. Secrets are server-only, through lib/env.server.ts.
- Row Level Security on every table. Migrations are written by the db-architect agent and run by the user. No Supabase MCP or CLI.
- Never guess an API: copy from docs/api-tests.md. Missions and tools are defined in docs/scout-definition.md.
- Scout never contacts a lead. Code decides alerts; every signal and score needs an evidence link.
If you were in the middle of a task, re-read the files you were changing before you continue.
RULES

if git -C "$PROJECT" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo
  echo "Last commits:"
  git -C "$PROJECT" log --oneline -5 2>/dev/null
  echo
  echo "Uncommitted changes:"
  git -C "$PROJECT" status --short 2>/dev/null | head -20
fi

exit 0
