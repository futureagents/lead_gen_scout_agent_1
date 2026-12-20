# Scout · Build Guide

How to turn this starter kit into the working Scout app with Claude Code. There is a setup part you do by hand, then ten phases. Each phase has one prompt to paste, and a "Done when" check.

## What Is In The Kit

| File | What it does |
| --- | --- |
| `CLAUDE.md` | The project rules Claude Code reads at the start of every session |
| `.claude/settings.json` | Allowed commands, blocked `.env` files, and the hooks |
| `.claude/hooks/` | Five small scripts and a shared helper (`lib.sh`): block edits to `.env` and `.git`, block shell commands that read `.env`, format each edited file, type-check before Claude finishes, re-state the rules after `/compact` |
| `.claude/agents/` | Four helpers: `integration-builder`, `db-architect`, `code-reviewer`, `e2e-tester` |
| `.claude/skills/` | Four commands: `/add-tool`, `/add-mission`, `/test-apis`, `/ship-it` |
| `.mcp.json` | The Playwright browser, used by `e2e-tester` |
| `.env.example` | The names of every key. No values |
| `docs/api-tests.md` | The API calls that were tested by hand. Claude builds from these, never from memory |
| `docs/scout-definition.md` | The agent: tools, the four missions, their instructions, the score, the guardrails |
| `docs/e2e-test.md` | The final test, step by step |

## Setup (You Do This, About 30 Minutes)

### 1. Check your machine

- Node 22 or newer (`node -v`), git, and Claude Code
- Optional: `jq`. The hooks use it when it is there and fall back to Node when it is not.

### 2. Open the accounts and collect the keys

Supabase (new project), Anthropic, SerpAPI, Firecrawl, Hunter, ZeroBounce, Google PageSpeed (a Google Cloud API key), Resend, a Telegram bot (from @BotFather), Twilio (WhatsApp Sandbox is enough to start), Vercel and GitHub. Freelancer.com needs no key.

### 3. Create the Next.js app

```bash
npx create-next-app@latest scout --typescript --tailwind --eslint --app --no-src-dir --import-alias "@/*"
cd scout
```

### 4. Copy the kit in

From inside the new `scout` folder (change the first path to where you unzipped the kit):

```bash
cp -R /path/to/scout-starter-kit/. .
chmod +x .claude/hooks/*.sh
```

The `/.` at the end matters: it copies the hidden files too (`.claude`, `.mcp.json`, `.env.example`).

If `create-next-app` made its own `CLAUDE.md`, the kit's file replaces it. That is intended: the kit's `CLAUDE.md` starts with `@AGENTS.md`, which pulls in the Next.js rules that Next.js writes to `AGENTS.md`.

### 5. Install the packages

```bash
npm install @anthropic-ai/sdk @supabase/supabase-js @supabase/ssr zod server-only libphonenumber-js tldts
npm install -D prettier tsx @next/env
npx shadcn@latest init
```

### 6. Protect your keys

Add these lines to the end of `.gitignore`:

```
.env*
!.env.example
.claude/settings.local.json
.playwright-mcp/
```

Then create your key file and fill it in yourself, in your editor:

```bash
cp .env.example .env.local
```

Claude Code is blocked from reading or editing `.env.local`. That is on purpose. If Supabase shows you different key names (for example a "publishable" key), keep the names from `.env.example` and paste the matching values.

### 7. First commit, then start Claude Code

```bash
git init
git add -A
git commit -m "Next.js app with the Scout starter kit"
claude
```

On the first start, approve the Playwright MCP server when Claude Code asks. Then check the kit loaded: `/agents` shows the four agents, `/hooks` shows the hooks, and typing `/` shows the four skills.

### 8. Create the GitHub repo and the Vercel project

Push the repo to GitHub, import it in Vercel, and paste the same keys into Vercel's Environment Variables. Set `APP_URL` to the Vercel link.

## How To Work Through The Phases

- One phase per session. Run `/clear` between phases so each one starts fresh.
- Every prompt asks for a plan first. Read the plan, correct it, then reply `go`.
- When `db-architect` prints SQL: paste it into the Supabase SQL Editor, run it, and reply `done`.
- End every phase with `/ship-it <short message>`. It builds, reviews, commits and pushes.
- If Claude guesses an API that is not in `docs/api-tests.md`, stop it. Test the call with curl, add it to that file, then continue.

---

## Phase 0 · Check The Kit

```
Read CLAUDE.md, docs/scout-definition.md and docs/api-tests.md. Do not write any code.
Tell me in your own words: what Scout does, the four missions, and the rules you must
follow. Then list anything that is unclear, contradictory or missing before we build,
as numbered questions. Finally, try to read .env.local and tell me what happened.
```

**Done when:** the summary is right, your answers to its questions are added to `CLAUDE.md`, and reading `.env.local` was blocked.

## Phase 1 · Foundation: Sign-In, Database, Settings

```
Phase 1: foundation. Plan first, wait for my "go".

1. Supabase Auth with email and password: sign up, log in, log out, and a signed-in
   area that sends signed-out visitors to the login page. Use @supabase/ssr. Read the
   Next.js docs in node_modules/next/dist/docs first, as AGENTS.md says.
2. lib/env.server.ts: the only place that reads secret environment variables, with
   requireEnv, optionalEnv and hasEnv. It imports "server-only".
3. Use the db-architect agent to write migration 0001 with every table listed in the
   Data section of docs/scout-definition.md, and lib/database.types.ts. Print the SQL
   and wait for my "done".
4. App shell with a sidebar: Dashboard, Opportunities, Leads, Runs, API Health,
   Settings. Empty pages are fine for now.
5. Settings page: a form for every profile field in docs/scout-definition.md, saved
   to the profiles table.

Finish with npm run build passing.
```

**Done when:** you can sign up, save your profile, and a second account cannot see the first account's profile.

## Phase 2 · Integrations And API Health

```
Phase 2: integrations. Plan first, wait for my "go".

1. Create lib/integrations/http.ts (shared fetchJson with a timeout and IntegrationError;
   no key or query string in any error message) and lib/health.ts.
2. Then use integration-builder agents in parallel, one per service, clients only (no
   agent tools yet): SerpAPI, Firecrawl, Freelancer, Hunter, ZeroBounce, PageSpeed,
   Resend, Telegram, Twilio WhatsApp, Anthropic. Each copies its calls from
   docs/api-tests.md and adds a health check.
3. scripts/test-apis.ts and an "npm run test:apis" script: one real call per service,
   a results table, never a key. Alert checks send a message only when I pass
   --email, --telegram or --whatsapp.
4. API Health page: a tick or a cross per service, with the error for any cross.

If a call you need is marked "not tested" in docs/api-tests.md, list it for me instead
of building it.
```

Then run `/test-apis`.

**Done when:** every service you have a key for shows PASS. Test the calls Claude listed as "not tested" with curl and add the results to `docs/api-tests.md`.

## Phase 3 · The Agent Loop

```
Phase 3: the agent loop. Plan first, wait for my "go".

Build lib/agent/runAgent.ts, the one loop all missions share, exactly as "How A Run
Works" and "Agent Rules" describe:
- lib/tools/index.ts as the tool registry, and lib/tools/untrusted.ts to wrap web text
- lib/agent/missions.ts with a config per mission: model, tools in a fixed order,
  step limit, cost cap, input schema, output schema
- lib/agent/pricing.ts with price constants marked TODO for me to fill; a mission
  without a price does not run
- refuse any tool that is not on the mission's list; stop at the step limit and at the
  cost cap; respect the user's daily cost cap
- log every step to run_steps and the totals to runs
- check the final JSON with zod; one retry; then add it to review_items
- follow the Anthropic rules at the end of docs/api-tests.md, and check the docs of the
  installed @anthropic-ai/sdk before you write the loop

Then build the verify_email tool with /add-tool and the tiny "health" mission, add a
"Test the agent loop" button to the API Health page, and build the Runs page that
shows each run's steps, tool calls, cost and time.
```

Fill the prices in `lib/agent/pricing.ts` from the Anthropic pricing page.

**Done when:** the test button runs the health mission and the Runs page shows its steps and cost.

## Phase 4 · Prospect

```
Phase 4: the Prospect mission. Plan first, wait for my "go".

1. lib/leads.ts: the LeadInput type and saveLead(), with the merge rules from CLAUDE.md
   (phone as E.164 using the lead's country, website root domain, LinkedIn URL,
   directory business code) and the Do Not Contact check.
2. Tools with /add-tool: search_maps, web_search, read_page, already_seen, get_profile,
   save_lead. save_lead looks up missing phones and emails on the business's own site.
3. /add-mission prospect
4. Leads page: a Find Leads form (niche, country, up to 5 cities, how many leads), a
   live view of the run, and the list of leads with source tag, phone, email and status.
5. A lead detail page with everything saved about the business, and a Do Not Contact
   button.

Test with "dental clinics" in a city outside India and show me the run.
```

**Done when:** you get real businesses in the right city, and running the same search twice adds no duplicates.

## Phase 5 · Enrich And The Jobs Queue

```
Phase 5: the Enrich mission and background jobs. Plan first, wait for my "go".

1. Tools with /add-tool: map_site, extract_page, find_email, find_decision_makers,
   verify_email (already built), save_contact, add_do_not_contact. Enforce the Enrich
   data rules from CLAUDE.md in the tool code, not only in the prompt.
2. /add-mission enrich
3. lib/jobs.ts and the POST /api/jobs/run route: checks CRON_SECRET, claims up to 10
   jobs, runs them, retries a failed job once, sets maxDuration. A new lead queues
   Enrich.
4. Use the db-architect agent for the Supabase Cron + pg_net migration that calls the
   route every minute, reading the URL and the secret from Vault.
5. Lead page: a contacts column and a Find Contacts button. Leads list: tick several
   leads and find contacts for all of them.
```

**Done when:** a new lead gets its contacts within a couple of minutes without you pressing anything, and every saved email shows its check result.

## Phase 6 · Assess

```
Phase 6: the Assess mission. Plan first, wait for my "go".

1. Tools with /add-tool: search_jobs, check_site_speed, get_feedback, save_signal,
   save_score. save_signal and save_score refuse anything without an evidence_url.
   Code works out the total and the band.
2. /add-mission assess. The jobs queue chains it: a finished Enrich queues Assess.
3. Lead page: the four checks as bars out of 25 with their reasons, the band, every
   signal with its proof link, and the next best step.
4. Leads list: filter and sort by band and score. A Review page for items that failed
   validation or were marked needs_review.
5. Dashboard: counts of Hot, Warm and Cold leads, leads waiting in the queue, and
   today's spend against the daily cap.

send_alert is not built yet: leave it off the mission's list until Phase 8.
```

**Done when:** a lead shows four scores with reasons, and every proof link opens the page that shows the signal.

## Phase 7 · Demand Watch

```
Phase 7: the Demand Watch mission. Plan first, wait for my "go".

1. lib/fx.ts: the static currency table with rates marked TODO for me to fill.
2. lib/demand/gather.ts: code that searches Freelancer.com and Reddit (through
   Firecrawl) for the user's demand keywords, applies every Demand Watch filter in
   CLAUDE.md, estimates the age of Reddit posts from the post ID as docs/api-tests.md
   explains, and hands the model at most 30 new items.
3. The save_opportunity tool with /add-tool. Code adds up the score and keeps every
   non-match under 40.
4. /add-mission demand_watch, with a Run Now button and a per-user schedule through
   the jobs queue (15, 30 or 60 minutes from Settings).
5. Opportunities page: matches by default, "All finds" for the rest, each with the
   score parts, why it fits, the suggested opening line, red flags, budget in the
   user's currency, bid count and the link.
```

Fill the rates in `lib/fx.ts`.

**Done when:** Run Now shows real build requests ranked by score, and a second run adds no duplicates.

## Phase 8 · Alerts

```
Phase 8: alerts. Plan first, wait for my "go".

1. lib/notify.ts with one sendAlert() that sends to the channels the user switched on:
   Resend email, Telegram, and WhatsApp with the approved template.
2. The send_alert tool with /add-tool. It is a request only: code checks the user's
   threshold, the daily alert cap and duplicates, records the result in alerts, and
   tells the model when it refused. Add it to Demand Watch and Assess.
3. Telegram: a "Connect Telegram" button in Settings that makes a one-time token and
   a link to the bot; the webhook route checks the secret header, links the chat on
   /start <token>, and saves 👍/👎 taps as feedback.
4. WhatsApp: number and consent in Settings; nothing is sent without consent.
5. Leads and Opportunities show the 👍/👎 votes.
```

**Done when:** one Hot lead sends one alert to each channel you connected, and a second run sends none.

## Phase 9 · Test, Fix And Ship

```
Use the e2e-tester agent to run docs/e2e-test.md against <your Vercel link> with this
test account: <email> / <password>. Show me the table of results.
```

Fix every FAIL, one at a time:

```
Step <number> of docs/e2e-test.md failed: <what the tester saw>. Find the cause, show
me the plan, then fix it. Run npm run build.
```

Then `/ship-it` and run the test once more.

**Done when:** all 25 steps pass on the live link.

## Before Real Users Sign Up

- **Domain and email:** verify a sending domain in Resend and set `RESEND_FROM`. The test sender only delivers to your own Resend email. Send Supabase's sign-up emails through Resend too (Supabase > Authentication > SMTP Settings).
- **WhatsApp:** move from the Twilio Sandbox to an approved sender and an approved alert template, then update `TWILIO_WHATSAPP_FROM` and `TWILIO_ALERT_CONTENT_SID`.
- **Freelancer.com:** check their API terms allow this use. Until then `FREELANCER_ENABLED=false` switches the source off.
- **Prices and rates:** check `lib/agent/pricing.ts` and `lib/fx.ts` so the cost caps and budgets are real.
- **API Health page:** show it to the app owner only. It spends credits and sends test messages.
- **Privacy:** Scout stores business contact details. Add a privacy page and honour removal requests with Do Not Contact.

## When Something Goes Wrong

| What you see | What to do |
| --- | --- |
| "Blocked: .env.local holds real keys" | Working as intended. Add the key yourself in your editor. |
| Claude keeps going after it said it was done | The Stop hook found TypeScript errors. Let it fix them. |
| A hook says "permission denied" | Run `chmod +x .claude/hooks/*.sh` again. |
| Claude wants to run SQL or a Supabase command | It is blocked. Remind it: "db-architect writes the migration, I run it." |
| A service fails in `/test-apis` | Compare the failing call with `docs/api-tests.md`, and check the key in `.env.local` and in Vercel. |
| The session got long and Claude forgot a rule | Run `/compact`. The rules are re-stated automatically. Or `/clear` and start the phase's next step. |
| A run stops early | Open the Runs page. It hit its step limit, its cost cap or your daily cap. |
