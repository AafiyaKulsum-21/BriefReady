# BriefReady

Live at **https://briefready-tan-one.vercel.app** — every push to `main` deploys it.

Turn vague client requests into clear, editable project briefs — without guessing.

Paste a client email, WhatsApp message, DM or meeting note. BriefReady separates
what the client explicitly confirmed from what is unclear or missing, quotes the
exact sentence behind every claim, writes a fifteen-section brief and a
deliverables checklist, and generates prioritised questions you can copy and
send.

No sign-up, no integrations and no API key: the analysis engine is
deterministic, runs locally, and never invents a page count, deadline, budget or
feature that the request does not state.

## Run it

```sh
bun install
bun run dev        # http://localhost:5345 (Vite + the Worker in workerd)
bun run typecheck
bun test           # engine, conflict and assumption-guard tests
bun run build      # dist/client + dist/briefready/index.js
```

The build also writes a pre-bundled Worker to `dist/briefready/index.js`, and
`deploy.json` points hosting at `dist/client` plus that file. A plain
`wrangler deploy --dry-run` (or `wrangler deploy`) therefore works from the root
once `bun run build` has run.

Do not start a Worker preview from `dist/briefready/wrangler.json` while a build
is running: Wrangler keeps its dev state in `dist/briefready/.wrangler`, and the
build cannot clear that folder while the preview holds it.

## How the analysis works

`src/lib/analyze.ts` is shared by the browser and the Worker:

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
per caller. On Cloudflare the count lives in the `ANALYZE_LIMITER` rate-limit
binding (`ratelimits` in `wrangler.jsonc`), so it survives cold starts. Local
dev, Vercel and the tests have no binding and use the in-memory fallback in
`src/worker/rateLimit.ts`.

## Tests

```sh
bun test          # engine, codec, component and API route tests (src/)
bun run test:e2e  # Playwright: paste → brief → client link, in Chrome
```

The route tests call the Hono app directly, so they cover the real status codes,
the `no-store` header and the 429 path without a network.

## No integrations, no key

There is no API key, no account, no database and no third-party service in this
project. `POST /api/analyze` runs the same deterministic engine the browser
bundles, so the assumptions check runs on the server as well as on the device,
and the results header always reads **Rules engine**.

The request text is not sent anywhere else: the Worker does not store or log it,
no external endpoint is called, and drafts live in `localStorage`.

## Where things live

- `src/lib/analyze.ts` — detection rules, negation/conditional handling, quote
  extraction, ambiguity detection, missing-decision templates, and
  brief/checklist/question generation.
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
- `src/styles.css` — paper/indigo palette and the three status colours.
- `src/worker/index.ts` — `GET /api/health`, `POST /api/analyze`, assets.

Requests and drafts are saved only in the browser. The Worker does not store or
log client text.
