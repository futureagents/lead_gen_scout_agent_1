---
name: test-apis
description: Run the health check for every outside service and report which ones work.
disable-model-invocation: true
---

1. Run `npm run test:apis $ARGUMENTS`. It calls each check in `lib/health.ts` once, with cheap test inputs. The alert checks send a test message only when the user passes `--email`, `--telegram` or `--whatsapp`.
2. Show a table: service, PASS, FAIL or OFF, time taken, and the message for any FAIL.
3. For each FAIL, say the most likely cause (variable missing in `.env.local`, wrong key, no credits, endpoint changed) and what the user should check. Compare the failing call with docs/api-tests.md.
4. Never print a key. Never open `.env.local`; ask the user to check it.
