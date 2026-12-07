# Physical E-Reader Device Checklist

**This is the half the automated matrix cannot do.**
`viewport-matrix.cjs` runs in headless Chromium;
nothing in it establishes that a Kindle, Kobo, PocketBook,
BOOX or reMarkable renders the site correctly.
Record hardware results here, separately,
and never merge them with the emulated report.

## 0. Preconditions

- [ ] Deploy the current build
      (Netlify deploy preview is easiest — it already sets `$DEPLOY_PRIME_URL`),
      **or** serve the machine's `public/` directory over LAN and reach it
      as `http://<lan-ip>:8099/`.
- [ ] Note the exact build commit + Hugo version used.
- [ ] On each device: enable JavaScript in the reader browser if it is off,
      and note whether the device is in **light / dark / sepia / grayscale**
      mode.
- [ ] Turn **wifi on**, and once for the offline test, turn it **off**.

> Most e-reader browsers refuse `https` on plain-IP addresses,
> so a LAN `http://` test is fine for rendering
> but the PWA/service-worker items need the HTTPS deploy.

## 1. Devices Under Test

| Device | Firmware / browser engine | Wi-Fi | Mode | Tester | Date |
| ------ | ------------------------- | ----- | ---- | ------ | ---- |
|        |                           |       |      |        |      |
|        |                           |       |      |        |      |
|        |                           |       |      |        |      |

Suggested minimum set: **Kindle**
(Amazon experimental browser),
**Kobo** (WebKit), **PocketBook** (WebKit), **BOOX**
(Android/Chromium — this is the "modern" control),
**reMarkable** (very limited browser).

## 2. Per-Device Checks

Copy this block per device.
Every row must be ✅ / ⚠️ / ❌ with a note.

### Loading

- [ ] `https://…/` loads over the reader's browser.
- [ ] First paint is not blank; text is legible before images arrive.
- [ ] No "incompatible page" / reader-redirect notice.

### Layout

- [ ] **No horizontal page scroll** at the device's native width
      (the #1 risk — verify by dragging left/right;
      there should be nothing to drag).
- [ ] Long words and URLs wrap instead of overflowing.
- [ ] Body copy is readable at the default zoom
      (target ≈65–80 characters per line when the viewport is wide enough).
- [ ] Headings scale down on narrow screens; no clipped or cut-off title.
- [ ] Blog list rows keep date + title aligned.

### Navigation (Must Work with JavaScript Disabled)

- [ ] Header links (Home / Blog / About / RSS / Atom) navigate correctly.
- [ ] Tapping a link is easy — no tiny targets, no need for a stylus.
- [ ] Skip link appears on the first tap/Tab and jumps to the content.

### Images

- [ ] **Every figure renders.**
      Specifically confirm `/blog/privacy-digital-life/` —
      `lulu-01` is a _known broken image_ on every device until it is restored;
      note it as "expected" not as a new bug.
- [ ] On an engine **without WebP support**
      (older Kindle/Kobo/PocketBook):
      images still appear (they must be served as `.jpeg` via `<picture>`).
      If they are missing here, the JPEG fallback has failed —
      that is a real regression.
- [ ] Images never push the page sideways; they scale to the text column.
- [ ] Pinch-zoom works on an image
      (regression check for the removed `pointer-events: none`).

### Tables

- [ ] On `/docs/`: the wide table scrolls **inside its own box** —
      the page itself must not scroll sideways.
- [ ] The table region can be focused and scrolled with keyboard/arrow keys
      where the device has a keyboard or remote.

### Code Blocks

- [ ] `/docs/` and `/blog/how-i-configure-firefox/`:
      syntax colours are readable on the light background
      (they were 1.2:1–3.7:1 before this pass).
- [ ] Long lines scroll **inside** the block, not the page.
- [ ] Text is still selectable.

### Table of Contents

- [ ] A post over 500 words (e.g. `/blog/browsers-for-daily-using/`) shows a
      "Contents" box.
- [ ] Each entry jumps to the right heading.
- [ ] On a grayscale/simulated mode the TOC still reads as a distinct box
      (border + fill, not colour alone).

### Colour / E Ink

- [ ] Light mode: no washed-out text, no invisible code.
- [ ] Dark mode (if the device supports `prefers-color-scheme`): palette flips;
      if it does not, the page stays light **by design** — that is not a bug.
- [ ] Grayscale/sepia mode: nothing depends on hue alone — links are underlined,
      headings differ by size/weight.
- [ ] **Refresh behaviour:** scroll a long post and note ghosting/smearing.
      Record whether smooth scrolling was disabled
      (it should be — the global `scroll-behavior: smooth` was removed).
- [ ] No animation or auto-playing media anywhere.
- [ ] Selection highlight and focus ring are visible on the panel.

### Interaction

- [ ] Tab/arrow navigation shows a **visible focus indicator** on links.
- [ ] Tap target for nav links feels comfortable (≥ 44px on touch devices).
- [ ] Text can be selected and copied
      (regression check for `pointer-events: none` removal).

### Offline / PWA

- [ ] After one visit, reload with wifi off —
      the service worker serves the cached page
      (or a deliberate offline page), not a browser error.
- [ ] "Add to home screen" installs and the icon appears.

### Print / Export

- [ ] Send a post to print (or the device's "read later"/export path):
      nav and TOC are hidden, background is white, images and tables survive.

## 3. Results Summary

| Device | Layout | Nav (no-JS) | Images/WebP | Tables | TOC | Refresh/ghosting | Verdict |
| ------ | ------ | ----------- | ----------- | ------ | --- | ---------------- | ------- |
|        |        |             |             |        |     |                  |         |
|        |        |             |             |        |     |                  |         |

**Verdict legend:** ✅ ship · ⚠️ usable with notes · ❌ blocking

## 4. Known Expected Failures (Do Not Re-Report)

| Item                                                   | Where                         | Status                                                                                                   |
| ------------------------------------------------------ | ----------------------------- | -------------------------------------------------------------------------------------------------------- |
| `lulu-01.webp` / `.jpeg` missing                       | `/blog/privacy-digital-life/` | **Known** — deleted in commit `9d59f43`, still referenced. Awaiting your decision.                       |
| Dark palette on engines without `prefers-color-scheme` | any                           | **Expected** — falls back to light, intentionally.                                                       |
| `phone-cooler` post images                             | draft only                    | **Known** — seven external AVIF images, unsupported by e-reader browsers. Not published.                 |
| reMarkable browser                                     | all                           | **Expected** — the browser is intentionally minimal; treat a clean render as a bonus, not a requirement. |

## 5. After Testing

- File anything ❌ against the specific device + firmware, not "e-readers".
- Update the **Known limitations** section of `E-INK-AUDIT.md`.
- Keep this file in version control —
  it is the audit trail that separates hardware evidence from emulation.
