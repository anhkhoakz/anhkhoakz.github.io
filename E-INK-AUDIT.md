# E-Reader & Viewport Compatibility — Audit, Implementation and Test Report

Scope: Kindle, Kobo, PocketBook, BOOX, reMarkable and legacy e-reader browsers;
viewports 320×240 → 3440×1440.
Site identity, content, front matter and URLs are unchanged.

- **Engine:** Hugo (local 0.171.0, deploy pinned 0.167.0 —
  everything used here exists in both)
- **Test harness:** Playwright/Chromium — see `tests/README.md`
- **Status after this pass:** 1 known content defect remaining (deliberate),
  0 CSS/layout defects

## 1. Phase 1 — Repository Audit

### 1.1 Architecture (Unchanged by This Work)

| Area                       | Finding                                                                                                                                              |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Theme                      | None. Local `layouts/` only (`baseof`, `home`, `list`, `single`, `404`, `_partials`, `_shortcodes`, `_markup`).                                      |
| Config                     | `hugo.toml` + `config/_default/{params,outputs,module}.toml`. Modules: `hugomods/pwa`, `llms-txt`. Outputs: atom/rss/llms/offline/manifest.          |
| CSS                        | Single stylesheet `assets/herman.css`, **inlined** into `<head>`; `assets/syntax.css` loaded conditionally when a page contains a fenced code block. |
| JS                         | `static/js/webmcp.js` (deferred, API-guarded) + inline fingerprinted SW registration. **Navigation is pure HTML links** — no JS required.            |
| Images                     | `figure` shortcode (13 uses), JPEG siblings for every local WebP except one.                                                                         |
| Tables                     | Markdown only (`docs/_index.md`, `electricity-pricing.md`). No raw HTML tables.                                                                      |
| Shortcodes used in content | `figure`, `relref`. `youtube`, `video`, `rawhtml`, `highlight`, `absfigure` are defined but unused.                                                  |

Build verified before and after:
`hugo --gc --minify --enableGitInfo` → 183 pages, ~300 ms.

### 1.2 Issues Found

| #   | Severity | Issue                                                                                                                                                                      |
| --- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | High     | Entire colour system built on `light-dark()` — engines that predate it get _invalid declarations_, not a fallback palette.                                                 |
| 2   | High     | Fluid sizing used bare `clamp()` — engines without it drop the declaration with no fallback.                                                                               |
| 3   | High     | `assets/syntax.css` ships the **Nord dark theme** against a **light** `code` background: token colours measured 1.2:1 – 3.7:1 (WCAG AA needs 4.5:1).                       |
| 4   | Medium   | `scroll-behavior: smooth` applied globally — continuous scroll animation is costly on E Ink panels.                                                                        |
| 5   | Medium   | `img { pointer-events: none }` — blocked long-press/zoom on touch e-readers.                                                                                               |
| 6   | Medium   | Viewport-wide `radial-gradient` body background — forces a full repaint on every page load.                                                                                |
| 7   | Medium   | No table scroll container — wide tables pushed the whole page sideways below ~500px.                                                                                       |
| 8   | Medium   | Duplicate `<h1>`: `content/docs/_index.md` and `content/blog/dictation-apps.md` both started with `# …` while their templates already emit `<h1>`.                         |
| 9   | Medium   | `list.html` jumped `h1 → h3` on tag/taxonomy pages.                                                                                                                        |
| 10  | Medium   | Broken image: `/images/blogs/privacy-digital-life/lulu-01.webp` (+ `.jpeg`) deleted in commit `9d59f43` but still referenced at `content/blog/privacy-digital-life.md:59`. |
| 11  | Low      | Only `:focus-visible` styled — no focus indicator on engines that do not implement it.                                                                                     |
| 12  | Low      | Logical properties (`margin-inline`, `padding-inline-start`, `border-inline-start`, `inline-size`, flex `gap`) with no physical-property fallback for pre-2021 engines.    |
| 13  | Low      | Space-separated `rgb(26 143 227 / 0.22)` syntax.                                                                                                                           |
| 14  | Low      | No table of contents on 1000+ word posts.                                                                                                                                  |
| 15  | Low      | `video` shortcode: `.Get " src"` (leading space) never resolved, tag left unclosed, and hard-coded `autoplay muted loop`.                                                  |
| 16  | Low      | `figure` shortcode offered WebP only — older WebKit e-reader browsers cannot decode WebP.                                                                                  |

### 1.3 What Was Already Good

Skip link, `<main id="main-content">`, labelled `<nav>` landmarks,
semantic header/main/footer, a print stylesheet,
`prefers-reduced-motion` and `prefers-contrast` blocks,
`width`/`height` on every image, `alt` on all 13 figures,
`loading="lazy"` defaults, zero third-party requests,
CSP with `script-src 'self'`,
and `Permissions-Policy: autoplay=()` already set at the CDN.

## 2. Phase 2–4 — Implementation

### 2.1 Colour System: `light-dark()` → `@media (prefers-color-scheme)`

`:root` now declares the resolved tokens
(`--color-text`, `--color-bg`, `--color-surface-r`, `--color-border-r`,
`--color-muted-r`, `--color-primary-r`) directly from the light palette,
with a single `@media (prefers-color-scheme: dark)` block re-pointing them at
the dark palette values.

- Every rest of the file still uses `--color-*` unchanged —
  no behavioural drift.
- Engines with no `prefers-color-scheme` support keep the light palette,
  which is exactly what they would have got from `color-scheme` anyway.
- `prefers-contrast: more` continues to work (it redefines the source tokens).

### 2.2 Fluid Sizing: Static Fallback Before Every `clamp()`

```css
padding: 2rem;
padding: clamp(2rem, 3vw, 4rem);
font-size: 1.8rem;
font-size: clamp(1.7rem, 1.5rem + 0.4vw, 1.9rem);
```

Verified both declarations survive Hugo's CSS minifier.

### 2.3 E Ink Changes

| Change                                                  | Why                                                                                                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Removed global `scroll-behavior: smooth`                | No animated scrolling; `prefers-reduced-motion` still forces `auto`.                                                           |
| Removed viewport-wide `radial-gradient` body background | Flat `--color-bg` only — one less full-viewport paint per navigation.                                                          |
| Removed `img { pointer-events: none }`                  | Restores long-press/zoom/save on touch e-readers.                                                                              |
| No animations or transitions introduced                 | The only animation-related rules are the existing `prefers-reduced-motion` reset.                                              |
| No colour-only cues                                     | Links keep underline + `text-decoration-color`; headings keep weight/size hierarchy; both survive grayscale (see screenshots). |

### 2.4 Legacy Progressive Enhancement

- **Physical-property fallbacks** added before every logical property
  (`margin-inline` → `margin-left/right`,
  `padding-inline-start` → `padding-left`,
  `border-inline-start` → `border-left`, `margin-block-*` → `margin-top/bottom`,
  `inline-size/block-size` → `width/height`).
  Same values, so no visual change on modern engines —
  the physical declaration simply wins or loses harmlessly.
- **Flex `gap` replaced by `margin-right`** in the blog list
  (identical result, works on engines without `gap`),
  and a `margin-right` fallback added for the task-list checkbox.
- **`:focus` fallback** added for every `:focus-visible` rule,
  plus `:focus:not(:focus-visible)` to keep pointer clicks clean on modern
  engines.
- **Space-separated `rgb()` → comma `rgba()`** everywhere.
- **`overflow-wrap: break-word`** added alongside `word-wrap: break-word`.
- Gracefully ignorable (left as-is, documented): `text-wrap: balance/pretty`,
  `scrollbar-gutter`, `accent-color`, `font-variant-numeric`, `user-select`,
  and the `prefers-*` media queries themselves — all degrade to no-ops.
- `@media (max-width: 600px)`
  and a new `@media (max-width: 360px)` step heading sizes down
  so long titles fit a 320px viewport.

### 2.5 Tables (Phase 5)

New `layouts/_markup/render-table.html` rebuilds the GFM table from Hugo's
`THead`/`TBody` context (Hugo does not expose the raw markup) and wraps it in:

```html
<div class="table-scroll" tabindex="0">…</div>
```

`overflow-x: auto` + `tabindex` gives a keyboard-scrollable region with
**no JavaScript**.
`.table-scroll` also has a `:focus` fallback.

### 2.6 Reading Experience (Phase 5)

`layouts/single.html` now renders Hugo's `.TableOfContents` after the byline
for any post over **500 words**,
wrapped in a single labelled `<nav aria-label="Contents">`.
Hugo's own `<nav id="TableOfContents">` wrapper is rewritten to a `<div>`
so the result is one landmark, not two nested ones.
The markup is static HTML — it works with JavaScript disabled.

New i18n keys: `toc` → "Contents" (en) / "Mục lục" (vi).

### 2.7 Images

`layouts/_shortcodes/figure.html` now emits `<picture>`:

```html
<picture>
  <source type="image/webp" srcset="/images/…/foo.webp">
  <img src="/images/…/foo.jpeg" …>
</picture>
```

- Modern engines pick WebP (unchanged payload).
- Legacy WebKit e-readers that cannot decode WebP fall back to the JPEG sibling.
- The fallback is only emitted when `fileExists` confirms the JPEG is present,
  so missing files do not create new 404s.
- External images (absolute URLs) are untouched.

### 2.8 Accessibility Fixes (Phase 6)

- Duplicate `<h1>` removed from `content/docs/_index.md`
  (content headings demoted one level: `#` → `##`, `##` → `###`)
  and from `content/blog/dictation-apps.md`
  (removed the redundant `# Dictation Apps` plus the stray `---` after front
  matter).
  Titles, front matter and URLs unchanged.
- `list.html`: `h3.blog-filter` → `h2.blog-filter`
  (fixes the `h1 → h3` jump on `/tags/*` and `/categories/*`).
- Focus indicators (see 2.4).

### 2.9 Syntax Highlighting (Phases 3 + 6)

`assets/syntax.css` restructured into two palettes driven by `--syn-*` custom
properties:

- `:root` — light-background palette,
  every token verified **≥ 4.5:1** against `#f4f4f1`.
- `@media (prefers-color-scheme: dark)` — the original Nord tokens,
  verified against `#1c1e24`.
- `.chroma .err` no longer paints its own dark `#2e3440` background
  (that was the source of the 3.05:1 failure)
  — it now uses `--syn-error` on the code background in both modes.

### 2.10 Video Shortcode (Phase 8)

`layouts/_shortcodes/video.html` rewritten: `.Get " src"` → `.Get "src"`,
the tag is now closed, `autoplay` is **opt-in** (`autoplay="true"`) instead of
hard-coded, `controls` defaults to on, and `<video>` carries fallback content
with a download link.
Unused in content today, so no output changed.

## 3. File-by-File Changes

### Modified

| File                              | Change                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `assets/herman.css`               | Colour system rewritten (no `light-dark()`); `clamp()` fallbacks; removed smooth-scroll, gradient body, `pointer-events:none`; physical fallbacks for all logical properties; `:focus` fallback; `rgba()` syntax; `picture` block display; `nav.post-toc` styles; `.table-scroll` styles; ≤600px and ≤360px heading scales. **Note: this file already carried uncommitted user formatting changes before this pass; they are preserved.** |
| `assets/syntax.css`               | Split into light/dark palettes via `--syn-*`; all tokens re-checked for 4.5:1; `.err` background removed.                                                                                                                                                                                                                                                                                                                                 |
| `layouts/single.html`             | Added static, i18n'd table of contents for posts > 500 words (single `<nav>` landmark).                                                                                                                                                                                                                                                                                                                                                   |
| `layouts/list.html`               | `h3.blog-filter` → `h2.blog-filter`.                                                                                                                                                                                                                                                                                                                                                                                                      |
| `layouts/_shortcodes/figure.html` | `<picture>` with WebP source + JPEG fallback (only when the JPEG exists).                                                                                                                                                                                                                                                                                                                                                                 |
| `layouts/_shortcodes/video.html`  | Fixed `.Get " src"`, closed the tag, made `autoplay` opt-in, added controls/fallback content.                                                                                                                                                                                                                                                                                                                                             |
| `content/docs/_index.md`          | Headings demoted one level to remove the duplicate `<h1>`.                                                                                                                                                                                                                                                                                                                                                                                |
| `content/blog/dictation-apps.md`  | Removed duplicate `# Dictation Apps` H1 and the stray `---`.                                                                                                                                                                                                                                                                                                                                                                              |
| `i18n/en.toml`                    | Added `toc` = "Contents".                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `i18n/vi.toml`                    | Added `toc` = "Mục lục".                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `.gitignore`                      | Ignore `tests/output/`.                                                                                                                                                                                                                                                                                                                                                                                                                   |

### Added

| File                                 | Purpose                                                                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `layouts/_markup/render-table.html`  | Scrollable, keyboard-focusable table wrapper.                                                                                        |
| `tests/viewport-matrix.cjs`          | The Phase 9 test matrix (viewports, line length, no-JS, keyboard, print, dark mode, no-images, slow network, grayscale screenshots). |
| `tests/README.md`                    | How to run the matrix.                                                                                                               |
| `tests/PHYSICAL-DEVICE-CHECKLIST.md` | Phase 10 physical-device checklist.                                                                                                  |

### Not Touched

`hugo.toml`, `config/**`, `netlify.toml`, `static/_headers`, `justfile`,
`build.sh`, all URLs, all front matter.
**No new runtime dependency, no framework or build-system migration, no
functionality removed.**

### Pre-Existing Uncommitted User Changes (Left Alone)

`content/blog/ai-driven-develop.md` (deleted)
and `content/blog/electricity-pricing.md` (modified) were already dirty in the
working tree when this pass began and were not reverted.

## 4. Phase 9 — Test Results

Full method in `tests/README.md`; raw report in `tests/output/report.md`.

**Result: 1 unique defect — the known `lulu-01.webp` 404 (deliberately left for
you to decide).**
0 layout, contrast, heading, focus or no-JS failures.

| Scenario                                                                                                                                                                            | Result                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Viewport matrix — 13 viewports × 9 pages (117 loads): 320×240, 320×480, 360×640, 375×667, 412×915, 600×800, 768×1024, 1024×768, 1280×800, 1366×768, 1920×1080, 2560×1080, 3440×1440 | **PASS** — zero horizontal page overflow, zero elements escaping the viewport, single `<h1>` everywhere, no heading-level jumps, all `<img>` have `alt`, all tap targets ≥ 24×24 CSS px, skip link present, exactly one `<main>` on every page. |
| Line length                                                                                                                                                                         | **PASS** — 70ch on every page at ≥1024px (target 65–80).                                                                                                                                                                                        |
| No JavaScript (`javaScriptEnabled: false`)                                                                                                                                          | **PASS** — nav is plain links, main content renders, TOC still present as static HTML.                                                                                                                                                          |
| Keyboard (12 Tab stops)                                                                                                                                                             | **PASS** — every stop has a visible focus indicator.                                                                                                                                                                                            |
| Print media emulation                                                                                                                                                               | **PASS** — nav and TOC hidden, white background.                                                                                                                                                                                                |
| Dark mode (`prefers-color-scheme: dark`)                                                                                                                                            | **PASS** — 0 contrast failures, 0 overflow across all 9 pages.                                                                                                                                                                                  |
| Images blocked at 320×480                                                                                                                                                           | **PASS** — layout intact, no overflow.                                                                                                                                                                                                          |
| Slow network (50 kbit/s, 400 ms latency)                                                                                                                                            | **PASS** — 6 requests, **0 third-party**, loaded in 5.4 s.                                                                                                                                                                                      |
| Grayscale screenshots                                                                                                                                                               | 6 captures in `tests/output/screenshots/` (`{long-post,docs-tables,home} × {light,dark}` at 390×844, forced `grayscale(1)`).                                                                                                                    |
| Contrast (light _and_ dark)                                                                                                                                                         | **PASS** after the `syntax.css` rewrite. Previously 3.05:1 on `span.err`.                                                                                                                                                                       |

### What This Does _Not_ Prove

Every result above comes from **headless Chromium**.
It proves the markup and CSS are correct, that nothing depends on JavaScript,
and that colour, focus and overflow behaviour is right in a standards engine.
It does **not** prove a Kindle, Kobo, PocketBook,
BOOX or reMarkable firmware will render the site identically —
those engines are older WebKit/Blink forks with their own reflow,
font and image-decoding behaviour.
Physical verification is `tests/PHYSICAL-DEVICE-CHECKLIST.md`.

## 5. Accessibility Findings (WCAG 2.2 AA)

| Criterion                    | Status                                                                                                                            |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1.1.1 Non-text content       | All 13 `figure` shortcodes carry `alt`; verified on every rendered page.                                                          |
| 1.3.1 Info and relationships | Single `<h1>` per page, no level jumps, `<header>/<main>/<footer>/<nav>` landmarks, `<figure>`/`<figcaption>`, `<time datetime>`. |
| 1.4.3 Contrast (minimum)     | 4.5:1 (3:1 for large text) on every rendered text node, light **and** dark — automated over all 9 pages.                          |
| 1.4.4 Resize text            | Relative units throughout (`rem`, `ch`, `clamp`); no fixed pixel widths on text containers.                                       |
| 1.4.10 Reflow                | No horizontal page scroll at 320px; wide tables scroll in their own region.                                                       |
| 1.4.11 Non-text contrast     | Focus outlines use `--color-primary-r` at ≥ 3:1 in both modes.                                                                    |
| 1.4.12 Text spacing          | No `!important` on spacing properties that would block user overrides.                                                            |
| 2.1.1 Keyboard               | Nav, TOC, table region and `pre` (Hugo emits `tabindex="0"`) all reachable; no keyboard traps.                                    |
| 2.4.1 Bypass blocks          | Skip link first in the tab order, targets `#main-content`.                                                                        |
| 2.4.3 Focus order            | DOM order = visual order.                                                                                                         |
| 2.4.7 Focus visible          | `:focus-visible` plus a `:focus` fallback for older engines.                                                                      |
| 2.5.5 / 2.5.8 Target size    | Nav links ≥ 44px tall (40px at ≤600px), TOC links ≥ 32px — all above the 24×24 AA minimum.                                        |
| 3.1.1 / 3.1.2 Language       | `<html lang>` set from site locale with an `en-US` fallback.                                                                      |
| 4.1.2 Name/role/value        | All landmarks labelled; the TOC region has `aria-label="Contents"`.                                                               |

**Open a11y items (not defects, recorded for completeness):**

1. `content/blog/phone-cooler.md` embeds seven **external AVIF** images from an
   AliExpress CDN.
   AVIF is unsupported on essentially every e-reader browser,
   and the files are not under our control.
   The post is a `draft = true`, so it does not ship today —
   but it will break on e-readers when published.
2. `figcaption` renders its title as `<h4>`;
   if a post ever uses `title=` on a figure placed directly after an `<h2>`
   that would be a level skip.
   No current content uses `title=`, so nothing to fix yet.

## 6. Performance Findings

| Metric                | Value                                                                                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stylesheet            | 9,121 B inlined (no render-blocking request); `syntax.css` 2,068 B loaded **only** on pages containing a fenced code block.                                       |
| JavaScript            | 3 `<script>` tags on the home page: SW registration (inline, fingerprinted, 71 B file) + `webmcp.js` (deferred). No framework, no analytics, no fonts from a CDN. |
| Third-party requests  | **0** on every tested page.                                                                                                                                       |
| Requests at 50 kbit/s | 6, full load in 5.4 s.                                                                                                                                            |
| Images                | `loading="lazy"` + `decoding="async"` by default; `width`/`height` present to prevent layout shift; WebP for modern engines with JPEG fallback.                   |
| `public/` total       | 6.3 MB, dominated by content images (cached `max-age=31536000, immutable`).                                                                                       |
| Build                 | 183 pages in ~300 ms; `--gc --minify` applied.                                                                                                                    |

Nothing was removed to get here — no dependency was dropped,
no feature disabled.

## 7. Known Limitations

1. **`lulu-01.webp` is still missing.**
   `content/blog/privacy-digital-life.md:59` references an image deleted in
   commit `9d59f43`.
   You asked me to leave it;
   the test matrix will keep reporting this 404 until it is restored
   or the reference is removed.
   It has no `.jpeg` sibling either,
   so the `<picture>` fallback correctly declines to invent one.
2. **Chromium emulation only.**
   See §4 — no physical e-reader was tested in this pass.
3. **Legacy-CSS handling is reasoned, not executed.**
   Physical-property fallbacks,
   `:focus` fallbacks and static `clamp()` values are in place
   and the file has been checked for modern-only syntax,
   but no pre-2021 engine was actually run.
   The most likely residual risks are `prefers-color-scheme`-gated colours
   (older engines simply stay light — intentional)
   and `display: flex` on `.chroma .line`
   (falls back to inline, which still lays out correctly because each `.line`
   carries its own newline).
4. **Hugo version.**
   Everything used here (table render hooks, `transform.HighlightCodeBlock`,
   `fileExists`, `replaceRE`, `.TableOfContents`) exists in both the local
   0.171.0 and the deploy-pinned 0.167.0, but only 0.171.0 was executed locally.
5. **`content/blog/phone-cooler.md`** (draft) depends on external AVIF images —
   see §5.
6. **E Ink refresh behaviour**
   (ghosting, full-screen refresh on scroll)
   cannot be observed in emulation at all;
   only the physical checklist covers it.

## 8. Physical-Device Checklist

See **`tests/PHYSICAL-DEVICE-CHECKLIST.md`** — fill it in per device.
It is deliberately separate from the automated results so emulated
and hardware evidence are never mixed.
