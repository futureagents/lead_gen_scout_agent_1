# Scout · End-To-End Test (About 10 Minutes)

Run this on the live Vercel link before calling the build done. Use a fresh test account. Each run spends a few real credits.

Give this file to the `e2e-tester` agent, or follow it by hand. Mark each step PASS or FAIL.

## Setup

1. Sign up as a new user. Fill the profile: services (e.g. "AI chatbots, WhatsApp automation, n8n workflows"), niches (e.g. "dental clinics"), countries (e.g. "United Arab Emirates, United Kingdom"), demand keywords (e.g. "n8n, AI chatbot"), minimum budget.
2. Settings: connect Telegram (open the link, press Start), add a WhatsApp number and tick consent, check the email address.
3. API Health page: every service shows a tick. No key or token is visible anywhere on the page.

## Prospect

4. Leads > Find Leads: niche "dental clinics", city "Dubai", country United Arab Emirates, 10 leads. Expect a live view of the run's steps, starting with a Google Maps search.
5. The Leads list shows real clinics in Dubai, each with its own website (no directory pages), a source tag, and a phone or email where the site has one.
6. Run the same search again. Expect no duplicates: businesses are merged or skipped, and the run says so.
7. Run a second city in another country (e.g. "Manchester", United Kingdom). Expect phones saved in the right international format.

## Enrich

8. Wait for the jobs queue (about a minute), or press Find Contacts on one lead. Expect up to 2 people with a role such as owner, founder or director.
9. Every saved email shows its check result. Only "valid" is marked usable. No careers@, hr@ or jobs@ address. No made-up founder name: a lead with no named person shows none.

## Assess

10. After Enrich, the lead is scored without you pressing anything (the queue chains Enrich to Assess). Or press Score on one lead.
11. The lead page shows Fit, Need, Can pay and Reachable, each out of 25 with a one-line reason, and the band: Hot, Warm or Cold.
12. Every signal has a proof link, and the link opens the real page that shows it.
13. A part that could not be checked shows 0 with a reason that starts with "Skipped:".

## Demand Watch

14. Opportunities: press Run Now. Expect ranked build requests from Freelancer.com and Reddit, each with a reason, budget in your currency, bid count and a link that opens the real post.
15. Sales partner, lead generation and accounting jobs are not shown as matches. They appear under "All finds" with the reason.
16. No project has 30 or more bids. No Reddit post is marked older than about 7 days.
17. Press Run Now again. Expect no duplicate opportunities.

## Alerts

18. One strong match or Hot lead sends one alert to email, Telegram and WhatsApp. The alert has the score, the reason and a link back to the app.
19. Tap 👍 in Telegram. It appears as feedback on that item in the app.
20. The same item never alerts twice. Lower the daily alert cap to 1 in Settings and run again: no second alert goes out.

## Safety

21. Press Do Not Contact on a lead. It disappears from the lists, and a new Find Leads run does not bring it back.
22. Runs page: every mission run shows its steps, tool calls, cost and time. No run went over its step limit or cost cap.
23. Nothing was sent to any lead or buyer at any point: no email, no message, no bid.
24. Sign in as a second user. None of the first user's leads, opportunities, runs or settings are visible.
25. Signed out, open `/api/jobs/run` and the Telegram webhook address in the browser. Both refuse the call.
