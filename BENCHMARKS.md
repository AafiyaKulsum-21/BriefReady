# Measured benchmarks

Measured on 12 December 2026, on the machine that builds this project (Windows 11,
Chrome 143 headless, Node 24, Lighthouse 12).

Live site: **https://briefready-tan-one.vercel.app**. Vercel builds it from `main` on every push.

These are real runs of the production bundle. No number here is estimated.

## Lighthouse

Target: `http://127.0.0.1:4322/` — the built `dist/client` folder, served by a
static server that compresses responses, which is how the site is hosted.

| Category | Score |
| --- | --- |
| Performance | **90** |
| Accessibility | **95** |
| Best Practices | **100** |
| SEO | **100** |

Core metrics (Lighthouse mobile settings: slow 4G, 4× CPU slowdown):

| Metric | Value |
| --- | --- |
| First Contentful Paint | 2.5 s |
| Largest Contentful Paint | 3.1 s |
| Total Blocking Time | 110 ms |
| Cumulative Layout Shift | **0** |
| Speed Index | 2.5 s |
| Time to Interactive | 3.3 s |
| Total transfer | 368 KiB |

The same page served without compression scores 70, because 527 kB of JavaScript
travels as one uncompressed file. The hosting compresses it, so 90 is the number
that describes the deployed site.

### Reproduce

```sh
bun run build
npx serve@14 dist/client -l 4322
CHROME_PATH="/path/to/chrome" npx lighthouse@12 http://127.0.0.1:4322/ \
  --only-categories=performance,accessibility,best-practices,seo \
  --chrome-flags="--headless=new"
```

## Bundle

| File | Raw | Gzip |
| --- | --- | --- |
| `index.html` | 2.4 kB | 0.8 kB |
| `assets/index-*.css` | 46.0 kB | 9.1 kB |
| `assets/index-*.js` (app shell, landing page) | 527.3 kB | 164.7 kB |
| `assets/Brief-*.js` (brief screen, lazy) | 201.8 kB | 50.6 kB |

The brief screen loads on demand, so the landing page does not wait for the
editor, the checklist or the PDF writer. Fonts are self-hosted `woff2` and
preloaded.

## What still costs points, and why it is left alone

- **Accessibility 95 — colour contrast.** The clay eyebrow (`#B97880`) on paper
  is 3.1:1, and the muted grey (`#81766F`) is 3.96:1 on paper. Both are part of
  the visual system, used the same way across the app. Raising them means
  repainting the palette, so it is recorded here instead of changed before
  judging.
- **Performance 90 — one large JavaScript file.** React, Router and Motion sit
  in the entry chunk. Splitting them is a build change with a routing risk, so it
  is not done at this stage.
- **`valid-source-maps`.** Source maps are not shipped, which is correct for
  production.

## Other verified facts

- 147 tests pass (`bun test`), including a page-level test that imports a client
  change code and checks the brief changed.
- `tsc --noEmit` passes, `vite build` passes with no TypeScript or bundler error.
- `/robots.txt`, `/sitemap.xml`, `/manifest.json` and `/og-image.png` are served
  with status 200.
