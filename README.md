# BriefReady

**Live: https://briefready-tan-one.vercel.app** — every push to `main` deploys it.

Turn a vague client message into a clear, editable project brief — without guessing.

Paste a client email, WhatsApp message, DM or meeting note. BriefReady separates
what the client confirmed from what is unclear or missing, quotes the sentence
behind every claim, writes a fifteen-section brief and a deliverables checklist,
and generates the questions you can copy and send.

![BriefReady demo: paste a client message, get a brief, send a client link](docs/demo.gif)

*Placeholder: record the 20-second flow and save it as `docs/demo.gif`. Steps are
in [docs/README.md](docs/README.md).*

## What you get

| Paste a request | Read the brief | Ask the client |
| --- | --- | --- |
| ![Home page with the paste box and examples](docs/screenshots/home.png) | ![Brief page with the readiness meter and tabs](docs/screenshots/brief.png) | ![Client answer page with priority questions](docs/screenshots/client.png) |
| One box, six examples, and a sample brief. | Readiness score, Analysis / Brief / Checklist / Questions tabs, and the original text beside the result. | A shareable link with the open questions, so the client can fill the gaps. |

*Placeholders: save `home.png`, `brief.png` and `client.png` in
`docs/screenshots/`. Steps are in [docs/README.md](docs/README.md).*

No sign-up, no integrations and no API key. The analysis engine is
deterministic, runs locally, and never invents a page count, deadline, budget or
feature that the request does not state.

## Usage counts and error reports

The app keeps five anonymous counts: `page_view`, `brief_created`,
`share_link_created`, `client_answer_saved`, and `error`. That is the whole
list. Each record holds the event name, a known route name and the time. No
cookie, no user id, no fingerprint, no IP address, and never the pasted text or
the draft.

- The browser sends a batch to `POST /api/events` every five seconds or when
the tab closes.
- The Cloudflare Worker cleans the batch (`src/lib/telemetrySchema.ts`) and
  writes one line to its log. It stores nothing.
- The live Vercel site uses `api/events.js`, which follows the same rules and
  writes to the Vercel runtime logs.
- To read the counts, open **Vercel → your project → Logs** and search for
  `briefready.event`. On Cloudflare, run `wrangler tail` in the Worker project.
  There is no dashboard and no database, on purpose: the numbers are a short
  trend line, not a profile. Hosting logs expire on their own schedule.
- Do Not Track, Global Privacy Control, `?no-track` and the footer switch all
  stop the counts. The switch is remembered in `localStorage`.
- Error reports carry the error name and message only. Emails, URLs, file paths
  and long numbers are replaced before sending, and each error is sent once per
  visit.

The landing page states the three claims (`src/components/TrustStrip.tsx`) and
`/privacy` explains the counts in plain language.

## Accessibility

The app targets WCAG 2.2 AA and the checks run in CI-able Playwright tests:

- `e2e/a11y.spec.ts` runs axe-core on the home page, the brief page and the
  client answer page. All three pass with zero WCAG A/AA violations.
- The same file checks the 360 px layout: no sideways scroll, and every button,
  tab, summary and form control is at least 44 × 44 px. Inline links inside a
  sentence stay inline (WCAG 2.5.8 exemption).
- Keyboard: the share dialog closes with `Escape` and returns focus to the
  button that opened it. Tabs use arrow keys and expose `aria-selected`.
- Colour: body text is at least 4.5:1 on paper, white and mist; the large
  section numbers are at least 3:1. Focus rings use a 2 px clay outline with a
  3 px offset.
- Motion: `prefers-reduced-motion` turns off the toast and progress animations.

```sh
bun run test:e2e   # flow test plus the axe and 360 px checks
```

## Run it

```sh
bun install
bun run dev        # http://localhost:5345 (Vite + the Worker in workerd)
bun run typecheck
bun test           # engine, conflict, guard, codec and API route tests
bun run build      # dist/client + dist/briefready/index.js
bun run build:api  # api/analyze.js, the bundled Vercel function
```

The build also writes a pre-bundled Worker to `dist/briefready/index.js`, and
`deploy.json` points hosting at `dist/client` plus that file. A plain
`wrangler deploy --dry-run` (or `wrangler deploy`) therefore works from the root
once `bun run build` has run.

Do not start a Worker preview from `dist/briefready/wrangler.json` while a build
is running: Wrangler keeps its dev state in `dist/briefready/.wrangler`, and the
build cannot clear that folder while the preview holds it.

On Vercel, `vercel.json` rewrites the five known routes to `index.html` and
leaves every other path to the static host, so a wrong link returns a real 404
with `public/404.html`.

## How the analysis works

`src/lib/analyze.ts` orchestrates the rules in `src/lib/rules/`:

- `detection.ts` — project type, page counts, negations and hedges.
- `ambiguity.ts` — subjective words and why they matter.
- `missingDecisions.ts` — the decisions the request never addresses, by project
  type.
- `draft.ts` — the fifteen-section brief and the deliverables checklist.

The three states:

- **Confirmed** — the request states it. Every item keeps the exact supporting
  sentence and its character offsets, which powers click-to-highlight in the
  original-request panel.
- **Unclear** — the client mentioned something subjective or ambiguous
  (“modern”, “ASAP”, “premium”, “help people order”). Each item carries why it
  matters and a client-ready question.
- **Missing** — an important decision the request never addresses. The checklist
  of missing decisions changes with the detected project type (website, landing
  page, store, portfolio, branding, social, video, copy, deck, campaign).

Negations and hedges are read from the wording: “no login needed” becomes a
confirmed constraint, while “maybe add a blog” stays Unclear instead of becoming
agreed scope. Stated page counts become confirmed points. Contradictions (for
example “simple” with six features, or “premium” with “not too expensive”) are
surfaced as high-priority Unclear points in `src/lib/conflicts.ts`.

The brief generator places “To be confirmed” wherever a fact is unconfirmed.
No dates, budgets, pages, features or responsibilities are invented.

### Brief readiness

`src/lib/readiness.ts` holds the one scoring method used by both the first
analysis and every later edit (`recount` in `src/lib/draft.ts`):

- every requirement weighs by priority — high 3, medium 2, low 1;
- Confirmed earns its full weight, Unclear earns one third (raised, not settled),
  Missing earns nothing;
- readiness = round(earned / possible × 100), with the existing
  Low (<45) / Medium (45–74) / High (≥75) labels.

A missing budget or deadline therefore costs more than a missing low-priority
nicety. The percentage describes how settled the brief is; it is not a
prediction of project success.

### Dates and reminders

`src/lib/deadline.ts` reads each date together with its clause and sentence, so
“meet on 3 December”, “review on 10 December” and “completed before 20 December”
become a meeting, a review and a deadline. A date with no usable context is
marked as needing confirmation and is never turned into a definite deadline.
Every dated brief creates one reminder per date and type in the existing bell,
with duplicates suppressed by date, brief and type.

`src/lib/guard.ts` checks the generated brief before it is returned: every quote
must still match the request, open lines must be marked “To be confirmed”, and
confirmed lines cannot introduce numbers the client never wrote. The Worker
returns the result as `guard: { passed, checked, violations }` alongside the
draft (the UI ignores the extra field).

The client calls `POST /api/analyze`; if that request fails, the same engine runs
locally in the browser, so the core flow always works. The endpoint validates
input length, sends `Cache-Control: no-store`, and allows 40 requests a minute
per caller. Two files serve it: `src/worker/index.ts` on Cloudflare (with the
`ANALYZE_LIMITER` binding from `wrangler.jsonc`) and `api/analyze.ts` on Vercel.
Both run the same `analyzeRequest` and the same guard; neither stores the text.
`api/health.js` answers the same health check on Vercel.

## Tests

```sh
bun test          # engine, codec, component and API route tests (src/)
bun run test:e2e  # Playwright: flow, axe accessibility and 360 px layout checks
```

The route tests call the Hono app directly, so they cover the real status codes,
the `no-store` header and the 429 path without a network. `src/worker/vercelApi.test.ts`
calls the Vercel handler the same way. The Playwright tests use the installed
Chrome and start the dev server on port 5345.

## No integrations, no key

There is no API key, no account, no database and no third-party service in this
project. `POST /api/analyze` runs the same deterministic engine the browser
bundles, so the assumptions check runs on the server as well as on the device,
and the results header always reads **Rules engine**.

The request text goes to this project's own function on the same origin, and to
nowhere else. That function does not store or log it. No third-party endpoint is
called, and drafts live in `localStorage`.

## Where things live

- `src/lib/analyze.ts` — orchestrator; exports the same `analyzeRequest`.
- `src/lib/rules/detection.ts` — project type, page counts, negation and hedge
  handling, quote extraction.
- `src/lib/rules/ambiguity.ts` — subjective wording and its questions.
- `src/lib/rules/missingDecisions.ts` — decision templates per project type.
- `src/lib/rules/draft.ts` — brief and checklist builders.
- `src/lib/conflicts.ts` — contradiction rules with both quoted sides.
- `src/lib/guard.ts` — traceability and “To be confirmed” checks for the draft.
- `src/lib/analyze.test.ts` — backend tests (`bun test`).
- `src/lib/types.ts` — the data model.
- `src/lib/session.tsx` — the request, draft and every edit, persisted to
  `localStorage` under `briefready:v1`, plus the saved-brief history under
  `briefready:history:v1`.
- `src/lib/format.ts` — clean Markdown and plain-text copies for the brief,
  checklist and client message.
- `src/pages/Home.tsx` — landing page, paste form and examples.
- `src/pages/Brief.tsx` — loading sequence, readiness meter, tabs and export
  actions.
- `src/components/results/` — original request with highlighting, analysis
  cards, brief editor, checklist, questions.
- `src/styles.css` — paper/indigo palette, three status colours, focus rings and
  the mobile 44 px touch-target rules.
- `src/worker/index.ts` — `GET /api/health`, `POST /api/analyze`, assets.
- `e2e/brief.spec.ts` — end-to-end flow.
- `e2e/a11y.spec.ts` — axe, 360 px and keyboard checks.
- `src/lib/telemetry.ts` — the five counts, the opt-out and the error listeners.
- `src/lib/telemetrySchema.ts` — the allowlist and the cleaning rules shared by
  the browser and the Worker.
- `src/worker/vercelAnalyze.ts` — the Vercel analysis handler; edit this file.
- `api/analyze.js` — generated from that file by `bun run build:api` and
  committed, so Vercel runs plain JavaScript with the engine bundled in.
- `api/health.js`, `api/events.js` — the other Vercel functions.
- `vercel.json` — known routes rewrite to `index.html`; an unknown path gets
  `public/404.html` with a real 404 status.
- `src/pages/Privacy.tsx` — the plain-language privacy page and its switch.
- `docs/accounts-and-teams.md` — the accounts and teams proposal (no code yet).
- `docs/README.md` — how to record the demo and screenshots.

Requests and drafts are saved only in the browser. The Worker does not store or
log client text.
