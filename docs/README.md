# Screenshots and demo

The README links four images. `docs/demo.gif` and the three screenshots were
captured from the live site. Replace them when the design changes, and keep the
same names and paths.

- `docs/demo.gif` — the 20-second flow.
- `docs/screenshots/home.png`
- `docs/screenshots/brief.png`
- `docs/screenshots/client.png`

## Setup

```sh
bun run dev
```

Open http://localhost:5345 in Chrome. Set the window to 1440 × 900. Use the
sample text “Build a modern website quickly for my bakery. It should look nice
and help people order cakes.”

## The three screenshots

1. **home.png** — the landing page with the paste box and the examples in view.
   Scroll so the heading, the box and the buttons are visible.
2. **brief.png** — paste the sample, click **Build the brief**, wait for the
   loading sequence to end. Keep the **Analysis** tab open. Capture the title,
   the readiness meter and the tab bar.
3. **client.png** — open the **Questions** tab, click **Create client answer
   link**, then open that link in a new tab. Capture the top of the page with the
   first two questions.

Save each capture as PNG in `docs/screenshots/`.

## The demo GIF

Record the same flow at 1440 × 900:

1. Paste the sample in the box.
2. Click **Build the brief**.
3. Show the readiness meter and the **Analysis** tab.
4. Switch to **Brief**, then to **Questions**.
5. Click **Create client answer link** and show the link in the dialog.

Keep it under 20 seconds and under 5 MB. On Windows, use the Xbox Game Bar
(`Win` + `G`) or ScreenToGif. Then convert the recording to GIF:

```sh
ffmpeg -i demo.mp4 -vf "fps=12,scale=1200:-1:flags=lanczos" -loop 0 docs/demo.gif
```

Check the result in the README preview on GitHub before you push.

## Before you push

- No real client text in any image. Use the sample only.
- Crop out the browser bookmarks bar and any other tabs.
- Run `git status` and confirm all four files are new.
