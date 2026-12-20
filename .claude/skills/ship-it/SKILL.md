---
name: ship-it
description: Check, review, commit and push the current phase so Vercel deploys it.
disable-model-invocation: true
---

Ship the current work. Message for the commit: $ARGUMENTS

1. Run `npm run build` and `npm run lint`. Fix anything that fails.
2. Use the code-reviewer subagent on the current changes. Fix every "Fix these first" item, then build again.
3. Run `git status`. Check that no `.env` file and nothing from `.playwright-mcp/` is about to be committed.
4. Show a short summary: what changed, any new migration the user still has to run, and any new environment variable.
5. Commit with a clear message (use $ARGUMENTS if given) and push to the current branch. Never force push.
6. Remind the user to add any new environment variables in Vercel, and to check the new deployment.
