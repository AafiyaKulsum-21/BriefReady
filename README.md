# BriefReady

Turn a vague client message into a clear, editable project brief — without guessing.

**Live app:** https://briefready-tan-one.vercel.app

Paste a client email, WhatsApp message, DM or meeting note. BriefReady separates
what the client confirmed from what is unclear or missing, quotes the exact
sentence behind every claim, writes a fifteen-section brief and a deliverables
checklist, and generates the questions you can copy and send to the client.

No sign-up, no API key and no third-party service. The analysis engine is
deterministic, it does not invent a page count, deadline, budget or feature, and
drafts stay in your browser.

![BriefReady demo: paste a client message, get a brief, send a client link](docs/demo.gif)

---

## Contents

- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [Clone and run](#clone-and-run)
- [Scripts](#scripts)
- [Build and preview](#build-and-preview)
- [Deploy](#deploy)
- [How the analysis works](#how-the-analysis-works)
- [API endpoints](#api-endpoints)
- [Project structure](#project-structure)
- [Tests](#tests)
- [Accessibility and speed](#accessibility-and-speed)
- [Privacy](#privacy)
- [Troubleshooting](#troubleshooting)
- [Known limits](#known-limits)

---

## What it does

- **Paste any request.** Six ready-made examples, or your own text. Any length
  from 10 characters to 20,000.
- **Three states.** Every point is **Confirmed**, **Unclear** or **Missing**.
  Each Confirmed and Unclear point keeps the client’s exact sentence and its
  position, so a click highlights it in the original text.
- **Editable brief.** Fifteen sections, a deliverables checklist and a readiness
  score that changes as you edit.
- **Client round trip.** Send an answer link, the client fills the gaps in their
  browser, and you paste the reply code back. No account and no upload.
- **Exports.** Markdown, PDF (A4, styled) and print.
- **Saved work.** Drafts and up to 30 saved briefs stay in this browser.

## Screenshots

| Home | Brief | Client answers |
| --- | --- | --- |
| ![Home page with the paste box and examples](docs/screenshots/home.png) | ![Brief page with the readiness meter and tabs](docs/screenshots/brief.png) | ![Client answer page with priority questions](docs/screenshots/client.png) |

To record a new demo or new screenshots, follow [docs/README.md](docs/README.md).

## Clone and run

### 1. Requirements

| Tool | Version | Why |
| --- | --- | --- |
| [Bun](https://bun.sh) | 1.2 or newer (tested with 1.4) | installs, runs the dev server and runs the tests |
| [Node.js](https://nodejs.org) | 20 or newer | optional; Vercel builds the `api/` functions with it |
| [Google Chrome](https://www.google.com/chrome/) | current | the Playwright tests use your installed Chrome |

Git and a terminal are all you need. No database, no account and no `.env` file.

### 2. Clone

```sh
git clone https://github.com/AafiyaKulsum-21/BriefReady.git
cd BriefReady
```

### 3. Install and start

```sh
bun install
bun run dev
```

Open **http://localhost:5345**.

The dev server runs Vite and the Cloudflare Worker together, so `/api/analyze`,
`/api/health` and `/api/events` work exactly as they do in production.

### 4. First run, in 20 seconds

1. Click **Bakery website** under the paste box.
2. Click **Build the brief**.
3. Read the **Analysis** tab, then open **Questions**.
4. Click **Create client answer link** and open the link in a new tab.
5. Answer two questions and click **Generate my reply** to see the reply code.

The app has no login. Clearing site data removes your drafts.

## Scripts

| Command | What it does |
| --- | --- |
| `bun run dev` | Vite + Worker on http://127.0.0.1:5345 |
| `bun run build` | writes `dist/client` and the pre-bundled Worker in `dist/briefready` |
| `bun run build:api` | rebuilds `api/analyze.js` from `src/worker/vercelAnalyze.ts` |
| `bun run preview` | serves the built client with Vite preview |
| `bun run typecheck` | `tsc --noEmit` over `src` |
| `bun test` | unit and API route tests (Bun, happy-dom) |
| `bun run test:e2e` | Playwright: flow, accessibility, 360 px, PDF download, client reply |

Run the client-reply test against the deployed site:

```sh
LIVE_URL=https://briefready-tan-one.vercel.app npx playwright test e2e/client-reply.spec.ts
```

## Build and preview

```sh
bun run build
bun run preview
```

`bun run build` writes the static site to `dist/client` and a pre-bundled Worker
to `dist/briefready/index.js`. `deploy.json` points hosting at both, so a plain
`wrangler deploy` works from the repository root after a build.

Do not start a Worker preview from `dist/briefready/wrangler.json` while a build
is running: Wrangler keeps state in `dist/briefready/.wrangler`, and the build
cannot clear that folder while the preview holds it.

## Deploy

### Vercel (the live site)

1. Push the repository to GitHub.
2. In Vercel, **Add New → Project** and import the repository.
3. Keep the detected settings. `vercel.json` already sets:
   - framework `vite`
   - install command `bun install`
   - build command `bun run build`
   - output directory `dist/client`
   - security headers and the five known route rewrites
4. Click **Deploy**. No environment variables are needed.

Vercel also deploys the files in `api/`: `analyze.js` (the rules engine),
`health.js` and `events.js` (the anonymous usage counts). Each is a plain
function with no storage.

Any push to `main` deploys again. A wrong path returns a real 404 with
`public/404.html`.

### Cloudflare Workers (optional)

```sh
bun run build
npx wrangler deploy
```

`wrangler.jsonc` serves `dist/client` and the Worker, and adds the
`ANALYZE_LIMITER` rate-limit binding (40 requests a minute per caller). On
Vercel the limit is per server instance, so treat it as best effort there.

## How the analysis works

`src/lib/analyze.ts` orchestrates the rules in `src/lib/rules/`:

- `detection.ts` — project type, page counts, negations and hedges.
- `ambiguity.ts` — subjective words and why they matter.
- `missingDecisions.ts` — decisions the request never addresses, by project type.
- `draft.ts` — the fifteen-section brief and the deliverables checklist.

Negations and hedges are read from the wording: “no login needed” becomes a
confirmed constraint, while “maybe add a blog” stays Unclear. Contradictions
(“simple” with six features, “premium” with “not too expensive”) become
high-priority Unclear points in `src/lib/conflicts.ts`.

`src/lib/readiness.ts` scores the brief: high priority weighs 3, medium 2, low 1.
Confirmed earns full weight, Unclear one third, Missing nothing.

`src/lib/guard.ts` checks the result: every quote must still match the request,
open lines must say “To be confirmed”, and confirmed lines cannot introduce
numbers the client never wrote. The server returns
`guard: { passed, checked, violations }` next to the draft.

`src/lib/deadline.ts` reads dates with their sentence, so a meeting, a review and
a deadline stay apart. A date without context is marked as needing confirmation.

## API endpoints

All responses use `Cache-Control: no-store`.

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| `GET` | `/api/health` | — | `{ ok: true, engine: "rules" }` |
| `POST` | `/api/analyze` | `{ request, customRules? }` | `{ draft, guard, customIgnored? }` |
| `POST` | `/api/events` | `{ events: [...] }` | `204`, one log line per event |

`/api/analyze` returns `422` for a request shorter than 10 characters, `413`
above 20,000 characters, `400` for bad JSON and `429` after 40 requests a minute
per caller. The browser falls back to the bundled engine if the request fails, so
the core flow works offline.

The same files exist twice on purpose: `src/worker/index.ts` (Cloudflare) and
`api/*.js` (Vercel). Both call the same engine.

## Project structure

```
api/                    Vercel functions (analyze, health, events)
docs/                   screenshots, demo GIF, capture guide, accounts proposal
e2e/                    Playwright tests (flow, a11y, 360 px, reply, download)
public/                 favicon, manifest, og image, 404 page
scripts/                postbuild and API bundle scripts
src/
  components/           shared UI: header, footer, toast, trust strip, results
  lib/
    analyze.ts          engine entry point
    rules/              detection, ambiguity, missing decisions, draft
    answerCodec.ts      client link and reply codes (URL-safe, compressed)
    session.tsx         drafts and history in localStorage
    format.ts           Markdown and plain-text copies
    telemetry.ts        the five anonymous counts and the opt-out
    pdf/                the A4 PDF writer and its layout
  pages/                Home, Brief, BriefAnswer, BriefEdit, BriefView, Privacy
  worker/               Hono app, rate limit, Vercel handler
  styles.css            palette, focus rings, mobile touch targets
index.html              document shell and social metadata
vercel.json             Vercel build, headers and route rewrites
wrangler.jsonc          Cloudflare Worker config and rate-limit binding
```

## Tests

```sh
bun run typecheck
bun test
bun run test:e2e
```

- 167 unit and route tests: engine output, conflicts, guard, codecs, session,
  templates, JSON round trips, API status codes, event cleaning and the PDF.
- 12 browser tests, all in Chrome against the real app: paste → brief →
  client link → client answers → reply code, axe on four pages, 360 px layout
  and touch targets, PDF and Markdown download, the share menu, the cold-open
  redirect, and Escape on the share dialog.

Playwright uses the installed Chrome (`channel: "chrome"`), so no browser
download is needed. The config starts the dev server on port 5345.

## Accessibility and speed

- WCAG 2.2 AA target. axe-core reports **0 violations** on the home, brief,
  privacy and client answer pages.
- Every control is at least 44 × 44 px at 360 px wide; inline links in a sentence
  keep the WCAG 2.5.8 exemption.
- Keyboard: tabs use arrow keys, the share dialog closes with `Escape` and
  returns focus, focus rings are visible.
- Motion is off under `prefers-reduced-motion`.
- Lighthouse on the live site: **98 performance, 100 accessibility,
  100 best practices, 100 SEO**. LCP 2.1 s, TBT 20 ms, CLS 0.

## Privacy

- The request goes to this site’s own function, which runs the rules and stores
  nothing. Drafts and history stay in `localStorage`.
- Five anonymous counts: `page_view`, `brief_created`, `share_link_created`,
  `client_answer_saved`, `error`. Each holds a name, a route and the time. No
  cookie, no user id, no IP, and never the text.
- Do Not Track, Global Privacy Control, `?no-track` and the footer switch turn
  the counts off. Error reports are scrubbed of emails, links, paths and long
  numbers.
- Full text on `/privacy`. To read the counts, search `briefready.event` in the
  Vercel logs, or run `wrangler tail`.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Port 5345 is busy | Vite moves to the next free port; read the URL in the terminal |
| `bun: command not found` | install Bun from https://bun.sh, then run `bun install` |
| Playwright cannot find Chrome | install Google Chrome, or change `channel` in `playwright.config.ts` |
| `bun test` picks up browser tests | keep `root = "src"` in `bunfig.toml` |
| The API returns 404 locally | start the app with `bun run dev`, not `vite` alone |
| A route returns 404 after deploy | the five rewrites live in `vercel.json`; check the path |
| The PDF looks old after editing its source | run `bun run build:api` only for the API; the PDF is client code, so rebuild with `bun run build` |

## Known limits

- No accounts or teams yet. The proposal is in
  [docs/accounts-and-teams.md](docs/accounts-and-teams.md).
- A client link is a compressed URL, so a long brief makes a long link. The app
  warns above 2,000 characters and offers a short code instead.
- The server rate limit is exact on Cloudflare and best effort on Vercel.
- English only. Dates follow the browser locale.

## License

No license file is included. Treat the code as the author’s work. Ask before you
reuse it.
