---
name: add-tool
description: Add a new Scout agent tool (one file in lib/tools/ with an Anthropic tool definition and a zod-validated handler) and register it with the missions that should use it. Use when the user asks for a new tool or a new data source.
---

Add the tool described here: $ARGUMENTS

1. Read CLAUDE.md, the Tools table in docs/scout-definition.md, and the service's section in docs/api-tests.md. If the call the tool needs is not in docs/api-tests.md, stop and ask the user to test it first.
2. If the client in `lib/integrations/` does not exist yet, use the integration-builder subagent to create it.
3. Create `lib/tools/<tool_name>.ts` with:
   - `definition`: name, a description that says WHEN Claude should call it, and `input_schema` with `additionalProperties: false`
   - `handler`: zod-validated input, calls the client or the database, returns a small clean result, wraps web text with `untrusted()`
   - a tool that saves data checks the rules in code (for example `evidence_url` is required), it does not trust the prompt
4. Register it in `lib/tools/index.ts`. Keep the order of the list fixed.
5. Add it only to the missions named in $ARGUMENTS in `lib/agent/missions.ts`. If none are named, ask which missions.
6. If the tool can be switched off (its key is optional), hide it from the mission's list when the key is empty.
7. Make sure the service has a health check in `lib/health.ts`.
8. Run `npm run build`. Then run the tool once with a real test input and show the result.
