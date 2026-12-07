# E-Reader Compatibility Test Matrix

Automated checks for responsive layout,
E Ink friendliness and progressive enhancement.
**Everything here runs in headless Chromium.**
It is emulation, not physical e-reader evidence —
see `PHYSICAL-DEVICE-CHECKLIST.md` for the hardware half.

## Run It

```sh
# 1. build
hugo --gc --minify --enableGitInfo

# 2. serve the build (any static server works)
python3 -m http.server 8099 --directory public &

# 3. run the matrix
NODE_PATH="$HOME/.npm/_npx/e41f203b7505f1fb/node_modules" \
  node tests/viewport-matrix.cjs
```

- `BASE_URL` overrides `http://127.0.0.1:8099`.
- The exit code is `0` only when there are no unique failures.
- Output: `tests/output/report.md` (gitignored)
  and `tests/output/screenshots/*.png`.

`NODE_PATH` points at a Playwright install.
Any `require('playwright')`-resolvable location works;
the directory above comes from `npx playwright install chromium`.

## What It Checks

| Scenario                  | Coverage                                                                                                                                                                                                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **viewport matrix**       | 13 viewports (320×240 → 3440×1440) × 9 pages: horizontal overflow, elements escaping the viewport, `<h1>` count, heading-level jumps, missing `alt`, tap targets < 24×24, WCAG contrast on every rendered text node, skip link, landmark structure, HTTP status, failed/4xx requests. |
| **line length**           | Body copy measures 60–85 `ch` on every page at ≥1024px (target 65–80).                                                                                                                                                                                                                |
| **no-JS**                 | `javaScriptEnabled: false`: nav is real links, main content renders, TOC is static HTML.                                                                                                                                                                                              |
| **keyboard**              | 12 Tab stops, each must have a visible focus indicator.                                                                                                                                                                                                                               |
| **print**                 | `@media print`: nav + TOC hidden, white background.                                                                                                                                                                                                                                   |
| **dark mode**             | `prefers-color-scheme: dark` re-runs contrast + overflow on all pages.                                                                                                                                                                                                                |
| **no images**             | Images/media blocked at 320×480 — layout must not collapse.                                                                                                                                                                                                                           |
| **slow network**          | CDP throttle to 50 kbit/s / 400 ms; asserts **zero third-party requests**.                                                                                                                                                                                                            |
| **grayscale screenshots** | Forces `html { filter: grayscale(1) }` and captures 3 pages × light/dark at 390×844 for visual review of colour-only cues.                                                                                                                                                            |

## Adding a Page or Viewport

Both are plain arrays at the top of `viewport-matrix.cjs`:

```js
const PAGES = [['my-page', '/my-page/'], …];
const VIEWPORTS = [[w, h], …];
```

## Interpreting Failures

Failures are deduplicated across viewports in the report,
so `[docs-tables @…] contrast …` appears once even though it fired 13 times.
A single `[network] 404 …lulu-01.webp` is the known,
deliberately unfixed content issue documented in `E-INK-AUDIT.md`.
