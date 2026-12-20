---
name: add-mission
description: Add or update a Scout mission (instruction file, tool list, step limit, cost cap, input and output schema, trigger) on the shared agent loop. Use when building Demand Watch, Prospect, Enrich, Assess or a new mission.
---

Add or update this mission: $ARGUMENTS

1. Read CLAUDE.md, and the mission's row and instructions in docs/scout-definition.md.
2. Write the instructions to `lib/agent/missions/<name>.md`. Copy them from the definition. Keep them in plain English.
3. In `lib/agent/missions.ts` set: the allowed tools in a fixed order, the step limit, the cost cap, the model (`claude-haiku-5-5`), the zod schema for the input, and the zod schema for the final JSON reply.
4. Check every tool on the list exists in `lib/tools/`. For each one that is missing, use /add-tool.
5. Wire the trigger named in the definition: the schedule, the jobs queue, or a button. Long work goes through the jobs queue, never inside a page request.
6. Check `runAgent` refuses tools outside the list, stops at the step limit and the cost cap, and logs every step.
7. Add a "Run Now" button for the mission on its screen, with a live view of the run's steps.
8. Run `npm run build`. Then run the mission once on real data and show: steps taken, tools called, items saved, cost.
