# Scout · Tested API Calls

Every command marked "tested" below was run successfully with curl on 3 Dec 2026 (Reddit findings: 8 Dec 2026). Build clients from these: copy endpoints, parameters and response fields exactly. Anything marked "not tested" must be tested and added here before code is built on it.

Keys are environment variable names. Real values live only in `.env.local`. People's names and emails from the tests are replaced with placeholders (`Jane Doe`, `example-studio.com`); use a real business you know when you re-run a call.

The test inputs are from India (VFX studios in Pune and Mumbai) because that is where the tests were run. The calls work the same for any country: change the query, the `location` and the ISO-2 `country` code.

| Service | Used for | Mission |
| --- | --- | --- |
| SerpAPI | Google Maps businesses, Google Jobs posts | Prospect, Assess |
| Firecrawl | Web search, Reddit search, reading and mapping sites | All four |
| Freelancer.com | Open projects | Demand Watch |
| Hunter | Decision makers and their emails | Enrich |
| ZeroBounce | Checking an email is real | Enrich |
| Google PageSpeed | Mobile site speed | Assess |
| Resend, Telegram, Twilio WhatsApp | Alerts to the user | Demand Watch, Assess |
| Anthropic | The agent loop | All four |

---

## SerpAPI (tested)

```bash
# Google Maps: businesses for a niche in a city
curl -sG "https://serpapi.com/search.json" \
  --data-urlencode "engine=google_maps" --data-urlencode "type=search" \
  --data-urlencode "q=VFX studio in Pune" --data-urlencode "api_key=$SERPAPI_API_KEY"
# .local_results[] -> { title, type, phone, website, rating, reviews, address, place_id, reviews_link }

# Google Jobs: open job posts
curl -sG "https://serpapi.com/search.json" \
  --data-urlencode "engine=google_jobs" --data-urlencode "q=VFX production coordinator Mumbai" \
  --data-urlencode "api_key=$SERPAPI_API_KEY"
# .jobs_results[] -> { company_name, title, location, via }
```

Notes from the build:

- SerpAPI can answer 200 with `{ "error": "..." }` (bad key, no credits). Treat that as a failure, not as "0 results".
- Some Maps results have no `website`, `phone` or `rating`. Every field except `title` is optional. Keep only businesses with a website.
- Put the city in `q` ("dental clinics in Dubai"). That is the form that was tested.

**Account info** (health check. From the SerpApi docs, which say it is free and does not count toward the monthly quota. Tested 20 Dec 2026 through `npm run test:apis`: it works. `total_searches_left` and `plan_name` are present.)

```bash
curl -sG "https://serpapi.com/account.json" --data-urlencode "api_key=$SERPAPI_API_KEY"
# Response (flat): { account_email, account_status, plan_name, searches_per_month, plan_searches_left,
#   total_searches_left, this_month_usage, ... }. The body also repeats api_key: never log the body.
```

Not tested yet (test with curl and add the result here before building on it):

- The reviews endpoint (`get_reviews`). Not built in version 1.
- A link field for each job in `.jobs_results[]`. `search_jobs` needs a link to use as the evidence_url, so check which field holds it.
- What a search with no results returns. SerpAPI may put a "no results" message in `error`. If it does, treat only that message as an empty list.
- Country parameters (`gl`, `hl`, `ll`) for Maps and Jobs.

---

## Firecrawl (tested)

**Search** (web results; add `includeDomains` to stay on one site; `tbs` filters by time: `qdr:d`, `qdr:w`, `qdr:m`)

```bash
curl -s -X POST "https://api.firecrawl.dev/v2/search" \
  -H "Authorization: Bearer $FIRECRAWL_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"query":"VFX studio Pune","limit":20,"location":"Pune,Maharashtra,India","country":"IN"}'
# Response: .data.web[] -> { title, url, description }
```

```bash
# Only one site, e.g. LinkedIn founders or JustDial listings
-d '{"query":"founder VFX studio Pune","limit":20,"includeDomains":["linkedin.com"]}'
-d '{"query":"VFX animation studio Mumbai","limit":20,"country":"IN","includeDomains":["justdial.com","clutch.co"]}'
# Recent posts or jobs
-d '{"query":"VFX production coordinator job Mumbai","limit":20,"country":"IN","sources":[{"type":"web","tbs":"qdr:w"}]}'
# Search and read pages in one call (more credits)
-d '{"query":"VFX studio Pune contact","limit":10,"country":"IN","scrapeOptions":{"formats":[{"type":"markdown"}]}}'
# Response: .data.web[].markdown
```

Notes from the test: results mix company sites, list articles, Reddit, directories and training institutes, so every result must be labelled before saving. JustDial returns the same business several times (/services, /photos, /reviews); merge on the business code in the URL. LinkedIn results include people from other cities; filter on location in the snippet.

**Map a site** (find the contact or about page)

```bash
curl -s -X POST "https://api.firecrawl.dev/v2/map" \
  -H "Authorization: Bearer $FIRECRAWL_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://www.toolbox-studio.com","search":"contact"}'
# Response: .links[] (each either a string or an object with .url)
```

**Scrape a page as text**

```bash
curl -s -X POST "https://api.firecrawl.dev/v2/scrape" \
  -H "Authorization: Bearer $FIRECRAWL_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://www.toolbox-studio.com/","formats":["markdown","links"]}'
# Response: .data.markdown, .data.links[]
```

**Scrape a page as JSON** (worked; returned `.data.json`)

```bash
curl -s -X POST "https://api.firecrawl.dev/v2/scrape" \
  -H "Authorization: Bearer $FIRECRAWL_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://www.toolbox-studio.com/",
    "formats": [{
      "type": "json",
      "prompt": "Extract lead details for this company. Only return a founder name if a real person'\''s name appears on the page; otherwise leave it empty.",
      "schema": {
        "type": "object",
        "properties": {
          "company_name": {"type": "string"},
          "emails": {"type": "array", "items": {"type": "string"}},
          "phones": {"type": "array", "items": {"type": "string"}},
          "founder_or_owner": {"type": "string"},
          "city": {"type": "string"},
          "services": {"type": "array", "items": {"type": "string"}},
          "instagram": {"type": "string"},
          "linkedin": {"type": "string"},
          "has_whatsapp_button": {"type": "boolean"},
          "has_contact_form": {"type": "boolean"}
        }
      }
    }]
  }'
# Response: .data.json
```

Note from the test: on the homepage the JSON had no emails or phones and a made-up founder ("Art"). Always map the site and extract from the contact or about page, and keep the "real name only" rule.

Errors: `{ "success": false, "code": "...", "error": "..." }` (e.g. insufficient_credits 402, SCRAPE_TIMEOUT 408); 429 returns only `error`.

**Credit balance** (health check. From the Firecrawl docs. Tested 20 Dec 2026 through `npm run test:apis`: it works. `data.remainingCredits` is present.)

```bash
curl -s "https://api.firecrawl.dev/v2/team/credit-usage" -H "Authorization: Bearer $FIRECRAWL_API_KEY"
# Response: { success, data: { remainingCredits, planCredits, billingPeriodStart, billingPeriodEnd } }
```

---

## Reddit, through Firecrawl search (tested 8 Dec 2026)

Reddit has no key in this project. Posts come from the Firecrawl search above, limited to reddit.com. This is the call the app makes (the query is an example; use the user's demand keywords):

```bash
curl -s -X POST "https://api.firecrawl.dev/v2/search" \
  -H "Authorization: Bearer $FIRECRAWL_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"query":"looking for someone to build n8n automation","limit":10,"includeDomains":["reddit.com"],"sources":[{"type":"web","tbs":"qdr:w"}]}'
# Response: .data.web[] -> { title, url, description }
# A post URL looks like https://www.reddit.com/r/<subreddit>/comments/<post id>/<slug>/
```

Notes from the test:

- Results carry no post date, and the time filter (`tbs`) is not honoured for Reddit: old posts come back.
- Reddit's own JSON refuses requests without a registered API app, so it cannot be used to get dates.
- Post IDs are one base-36 counter that only goes up, so the ID gives a rough age. On 8 Dec 2026 the newest ID seen was `1xlc6sq`, and IDs grew by about 1.35 million a day. This is an estimate. Lean towards "newer" so a post is kept rather than wrongly dropped, and re-anchor on the newest post seen in the last 14 days.
- Drop: posts estimated older than 7 days, results that are not post URLs (subreddit pages, user pages), deleted or removed posts ("[deleted]", "[removed]", "removed by moderators"), and titles with "[For Hire]".
- Useful subreddits in the test: forhire, smallbusiness, automation, n8n, entrepreneur.

---

## Freelancer.com (public, no key, tested)

```bash
curl -s "https://www.freelancer.com/api/projects/0.1/projects/active/?query=n8n%20automation&limit=20&full_description=true"
# Response: .result.projects[] -> { id, title, type, description, budget: {minimum, maximum},
#   currency: {code}, bid_stats: {bid_count}, time_submitted (unix seconds), seo_url }
# Project link: https://www.freelancer.com/projects/<seo_url>
```

Notes from the test: keyword search is loose (CPA, sales partner, PLC jobs came back). Budgets mix INR, USD, AUD, GBP and hourly rates (`type`). Good projects had 22-23 bids; crowded ones 122-248. Posts can be in other languages (e.g. Indonesian).

Rules added during the build: drop projects older than 72 hours (`time_submitted`), and keep the source behind `FREELANCER_ENABLED`. Check Freelancer's API terms before a public launch.

**One project by ID** (public, no key, tested 20 Dec 2026)

```bash
curl -s "https://www.freelancer.com/api/projects/0.1/projects/40875026/?full_description=true"
# Response: { status: "success", result: { id, title, type, status, description, budget: {minimum, maximum},
#   currency: {code}, bid_stats: {bid_count}, time_submitted (unix seconds), seo_url, ... } }
# The project sits directly under .result (the search puts a list under .result.projects).
# Error: HTTP 4xx with { status: "error", message, error_code }.
```

Health check: the tested search above with `limit=1`. It is free and needs no key. Run through `npm run test:apis` on 20 Dec 2026: it passed, and the search body also carries `status: "success"`.

---

## Hunter (tested)

```bash
# Find one person's email (founder name known)
curl -s "https://api.hunter.io/v2/email-finder?domain=example-studio.com&first_name=Jane&last_name=Doe&api_key=$HUNTER_API_KEY"
# Response: .data -> { email, score }   (test: correct email, score 96)

# All known people at a company
curl -s "https://api.hunter.io/v2/domain-search?domain=example-studio.com&api_key=$HUNTER_API_KEY"
# Response: .data.emails[] -> { value, type, position, confidence }
```

Note from the test: domain search returned 10 people (Managing Director, Studio Heads, PR, animators, sysadmin). Keep the top 2 decision makers only.

From the Hunter docs on 20 Dec 2026 (the header and the domain search fields are now tested; the extra email finder fields are not):

- The key can go in an `X-API-KEY: <key>` header instead of the URL. Hunter's docs say to keep keys out of URLs, so the app uses the header.
- Domain search items also carry `first_name`, `last_name`, `seniority`, `department` and `linkedin` (confirmed by a real call on 20 Dec 2026). Each one can be null: in the test 7 of 10 items had a name and position, and generic addresses had none. Keep every one optional.
- Email finder `.data` also lists `first_name`, `last_name`, `position` and `linkedin_url`. When no email is found, no credit is charged.
- A domain search counts as one query when it returns at least one result.

**Account info** (health check. The Hunter docs say "This call is free". Tested 20 Dec 2026 through `npm run test:apis`: it works. The `X-API-KEY` header is accepted; `plan_name` and `requests.searches.{used, available}` are present.)

```bash
curl -s "https://api.hunter.io/v2/account" -H "X-API-KEY: $HUNTER_API_KEY"
# Response: .data -> { email, plan_name, reset_date,
#   requests: { searches: {used, available}, verifications: {used, available}, credits: {used, available} } }
```

---

## ZeroBounce (tested)

```bash
curl -s "https://api.zerobounce.net/v2/validate?api_key=$ZEROBOUNCE_API_KEY&email=jane@example-studio.com&ip_address="
# Response: { address, status, sub_status, free_email, did_you_mean }
# status: valid | invalid | catch-all | unknown | spamtrap | abuse | do_not_mail
# (test: a real founder email -> valid)

curl -s "https://api.zerobounce.net/v2/getcredits?api_key=$ZEROBOUNCE_API_KEY"
```

Health check: `getcredits` (free). Tested 20 Dec 2026 through `npm run test:apis`: it works. The balance is in a `Credits` field.

---

## Google PageSpeed Insights (tested)

```bash
curl -s "https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=https://www.toolbox-studio.com&strategy=mobile&key=$PAGESPEED_API_KEY"
# Mobile score 0-100: .lighthouseResult.categories.performance.score * 100
```

Health check: this same call (it is free) on `https://example.com`. Tested 20 Dec 2026 through `npm run test:apis`: it works. It took about 7 seconds; a real site takes 10 to 30, so the check keeps a long timeout.

---

## Resend (email alerts)

```bash
curl -s -X POST "https://api.resend.com/emails" \
  -H "Authorization: Bearer $RESEND_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"from":"Scout <onboarding@resend.dev>","to":["'"$TEST_EMAIL_TO"'"],"subject":"New Lead Found","html":"<p><b>Score 85</b></p>"}'
# Response: { id }
```

Note: `onboarding@resend.dev` only delivers to the Resend account's own email. Use RESEND_FROM on a verified domain for real users.

**List domains** (health check: sends nothing. From the Resend docs on 20 Dec 2026. Not tested yet.)

```bash
curl -s "https://api.resend.com/domains?limit=1" -H "Authorization: Bearer $RESEND_API_KEY"
# Response: { object: "list", has_more, data: [ { id, name, status, created_at, region } ] }
```

From the Resend errors page: a key that may only send emails answers this call with HTTP 401 and the error name `restricted_api_key` ("This API key is restricted to only send emails."). That key is real and can send, so the health check counts it as working. A wrong key is `validation_error` ("API key is invalid"); a missing one is `missing_api_key`. The docs do not show the error body's field names: record them here after the first real failure.

---

## Telegram (alerts + feedback buttons)

```bash
# Find a chat ID after the user sends the bot a message (returns [] until they do)
curl -s "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getUpdates"
# .result[].message.chat.id

# Send an alert with buttons
curl -s -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/sendMessage" \
  -H "Content-Type: application/json" \
  -d '{"chat_id":"'"$TEST_TELEGRAM_CHAT_ID"'","text":"New lead (score 85)","parse_mode":"HTML",
       "reply_markup":{"inline_keyboard":[[{"text":"👍 Good lead","callback_data":"good:<id>"},{"text":"👎 Not for me","callback_data":"bad:<id>"}],[{"text":"Open","url":"https://example.com"}]]}}'
# Taps arrive as callback_query (.callback_query.data). Once a webhook is set, getUpdates stops working.
```

**getMe** (health check: sends nothing. From the Telegram Bot API docs on 20 Dec 2026. Not tested yet.)

```bash
curl -s "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getMe"
# Response: { ok: true, result: { id, is_bot, first_name, username } }
# Every Telegram error: { ok: false, error_code, description }
# The token is part of the URL: never log or show the URL.
```

Rules added during the build: link a user with `/start <one-time token>` (the token arrives as the text of the message). Set the webhook with a `secret_token`; Telegram then sends it in the `X-Telegram-Bot-Api-Secret-Token` header on every call, and the app checks it against `TELEGRAM_WEBHOOK_SECRET`. The `setWebhook` call itself was not part of the curl tests: test it and add it here.

---

## Twilio WhatsApp (alerts)

```bash
curl -s -X POST "https://api.twilio.com/2010-04-01/Accounts/$TWILIO_ACCOUNT_SID/Messages.json" \
  -u "$TWILIO_ACCOUNT_SID:$TWILIO_AUTH_TOKEN" \
  --data-urlencode "From=$TWILIO_WHATSAPP_FROM" \
  --data-urlencode "To=whatsapp:$TEST_WHATSAPP_TO" \
  --data-urlencode "ContentSid=$TWILIO_ALERT_CONTENT_SID" \
  --data-urlencode 'ContentVariables={"1":"value1","2":"value2"}'
# Response: { sid (MM...), status: "queued", error_code, error_message }
# Error format: { code, message, more_info, status }
```

Notes from the test: the Sandbox sender was whatsapp:+17372212163 (not the standard number), so it must come from env. Free-form `Body` failed with 21654 "ContentSid Required"; templates worked. 21604 = empty To. 63015 = phone not joined to the Sandbox. 63016 = outside the 24-hour window.

**Fetch the account** (health check: sends nothing. From the Twilio docs on 20 Dec 2026. Not tested yet.)

```bash
curl -s "https://api.twilio.com/2010-04-01/Accounts/$TWILIO_ACCOUNT_SID.json" -u "$TWILIO_ACCOUNT_SID:$TWILIO_AUTH_TOKEN"
# Response: { sid, friendly_name, status, type, ... }
```

---

## Anthropic (tool use, the agent loop)

```bash
curl -s https://api.anthropic.com/v1/messages \
  -H "x-api-key: $ANTHROPIC_API_KEY" \
  -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{
    "model": "claude-haiku-5-5",
    "max_tokens": 1024,
    "tools": [{
      "name": "verify_email",
      "description": "Check if an email can receive mail. Call before saving any email as usable.",
      "input_schema": {"type":"object","properties":{"email":{"type":"string"}},"required":["email"]}
    }],
    "messages": [{"role":"user","content":"Is jane@example-studio.com safe to use?"}]
  }'
# When the model wants a tool: stop_reason "tool_use", and .content[] has {type:"tool_use", id, name, input}.
# Run the tool, then send a new user message with {type:"tool_result", tool_use_id, content}. Repeat until stop_reason "end_turn".
```

Rules from the Anthropic docs for `claude-haiku-5-5` (not from the curl test; check the docs of the installed `@anthropic-ai/sdk` before writing the loop):

- Use the official SDK (`@anthropic-ai/sdk`) in the app, not raw fetch. The curl above only shows the shape.
- Always check `stop_reason` before reading `content`: `tool_use`, `end_turn`, `max_tokens`, `refusal`.
- One reply can hold several `tool_use` blocks. Run them, then send ALL the `tool_result` blocks back in ONE user message. A failed tool returns a `tool_result` with `is_error: true`; never drop it.
- Append the whole `response.content` to the messages, not only its text.
- Do not send `temperature`, `top_p` or `top_k`, and do not pre-fill the assistant's reply. Both are rejected.
- Thinking is on by default. Depth is set with `output_config: { effort: "low" | "medium" | "high" }`; the default is `medium`.
- `strict: true` on a tool (with `additionalProperties: false` and `required` in its schema) guarantees the tool input matches the schema. Still validate with zod.
- Cost comes from `response.usage` (input and output tokens) times the prices in `lib/agent/pricing.ts`.

**List models** (health check: free, runs no model. Tested 20 Dec 2026 through `npm run test:apis`: it works.) Through the SDK: `client.models.list({ limit: 1 })`, which calls `GET /v1/models`. Each item has an `id`.
