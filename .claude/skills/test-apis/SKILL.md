---
name: test-apis
description: Run the health check for every outside service and report which ones work.
disable-model-invocation: true
---

1. Run `npm run test:apis`. It calls each check in `lib/health.ts` once. Every check is free and sends nothing. It has no option that sends a message: real test alerts are the "Send test alert" buttons on the API Health page (`/health`), and only the user clicks those.
2. Show the table it prints: service, OK, Off or Failed, time taken, and the detail. Off means a variable is empty, not a failure.
3. For each Failed row, say the most likely cause (variable missing in `.env.local`, wrong key, no credits, endpoint changed) and what the user should check. Compare the failing call with docs/api-tests.md.
4. Never print a key. Never open `.env.local`; ask the user to check it.
