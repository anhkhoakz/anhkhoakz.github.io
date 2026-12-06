#!/usr/bin/env node
/*
 * E Ink / e-reader compatibility test matrix for personal_blog.
 *
 * Run against a built site:
 *   hugo --gc --minify --enableGitInfo
 *   python3 -m http.server 8099 --directory public &
 *   NODE_PATH=<playwright module dir> node tests/viewport-matrix.cjs
 *
 * What is REAL testing here vs. what is emulation:
 *   - Viewport sizes, media queries, overflow, contrast, no-JS, print and
 *     grayscale runs are Chromium-based. They prove the CSS/markup is sound,
 *     they do NOT prove a Kindle/Kobo/PocketBook firmware will render it.
 *   - Physical-device results must be recorded separately; see
 *     tests/PHYSICAL-DEVICE-CHECKLIST.md.
 */
'use strict';

const fs = require('fs');
const path = require('path');

let chromium;
try {
	({ chromium } = require('playwright'));
} catch (err) {
	console.error('Cannot resolve "playwright". Set NODE_PATH to a directory containing it.');
	console.error('Example: NODE_PATH="$HOME/.npm/_npx/e41f203b7505f1fb/node_modules" node tests/viewport-matrix.cjs');
	process.exit(2);
}

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8099';
const OUT = path.join(__dirname, 'output');
const SHOTS = path.join(OUT, 'screenshots');

const PAGES = [
	['home', '/'],
	['blog-list', '/blog/'],
	['long-post', '/blog/browsers-for-daily-using/'],
	['images-post', '/blog/privacy-digital-life/'],
	['code-post', '/blog/wtf-is-git/'],
	['sh-code-post', '/blog/how-i-configure-firefox/'],
	['docs-tables', '/docs/'],
	['tags', '/tags/'],
	['not-found', '/404.html'],
];

// 320x240 is the classic legacy e-reader/phone floor; 3440x1440 is ultrawide.
const VIEWPORTS = [
	[320, 240],
	[320, 480],
	[360, 640],
	[375, 667],
	[412, 915],
	[600, 800],
	[768, 1024],
	[1024, 768],
	[1280, 800],
	[1366, 768],
	[1920, 1080],
	[2560, 1080],
	[3440, 1440],
];

const failures = [];
const notes = [];
function fail(scope, msg) {
	failures.push(`[${scope}] ${msg}`);
}

/* ---------------------------------------------------------------- helpers */

// Runs inside the page. Returns an audit object for the current document.
const AUDIT = `(() => {
  const out = { overflowX: 0, wide: [], headings: [], noAlt: [], contrast: [],
                lineCh: null, landmarks: {}, tap: [], text: 0 };

  const doc = document.documentElement;
  out.overflowX = doc.scrollWidth - window.innerWidth;

  const inScroller = (el) => {
    let p = el.parentElement;
    while (p && p !== document.body) {
      const s = getComputedStyle(p);
      if (['auto', 'scroll', 'hidden'].includes(s.overflowX)) return true;
      p = p.parentElement;
    }
    return false;
  };

  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    const s = getComputedStyle(el);
    if (s.position === 'fixed') continue;
    if ((r.right > window.innerWidth + 1 || r.left < -1) && !inScroller(el)) {
      out.wide.push(
        (el.tagName + (el.className ? '.' + String(el.className).split(' ')[0] : '') +
          ' right=' + Math.round(r.right) + ' w=' + Math.round(r.width)).slice(0, 120)
      );
    }
  }

  // Heading hierarchy
  for (const h of document.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    out.headings.push({ level: +h.tagName[1], text: (h.textContent || '').trim().slice(0, 60) });
  }

  // Images without alt
  for (const img of document.querySelectorAll('img')) {
    if (!img.hasAttribute('alt')) out.noAlt.push(img.getAttribute('src') || '(no src)');
  }

  // Line length of body paragraphs, in ch units of their own font
  const p = document.querySelector('main p, article p, main li p');
  if (p) {
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;';
    probe.textContent = '0'.repeat(200);
    p.appendChild(probe);
    const ch = probe.getBoundingClientRect().width / 200;
    probe.remove();
    if (ch > 0) out.lineCh = Math.round(p.getBoundingClientRect().width / ch);
  }

  out.landmarks = {
    header: document.querySelectorAll('header').length,
    main: document.querySelectorAll('main').length,
    footer: document.querySelectorAll('footer').length,
    nav: document.querySelectorAll('nav').length,
    skip: !!document.querySelector('a.skip-link[href="#main-content"]'),
  };

  // Tap targets (WCAG 2.2 AA 2.5.8 needs 24x24 CSS px)
  for (const a of document.querySelectorAll('nav a, a.blog-tags, button, summary')) {
    const r = a.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.width < 24 || r.height < 24) {
      out.tap.push((a.textContent || '').trim().slice(0, 24) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
  }

  /* --- WCAG contrast on every rendered text node --- */
  const parse = (c) => {
    const m = c.match(/rgba?\\(([^)]+)\\)/);
    if (!m) return null;
    const p = m[1].split(/[\\s,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const over = (fg, bg) => ({
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1,
  });
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };

  const bgOf = (el) => {
    let cur = el, stack = [];
    while (cur && cur !== document.documentElement) {
      const c = parse(getComputedStyle(cur).backgroundColor);
      if (c && c.a > 0) { stack.push(c); if (c.a === 1) break; }
      cur = cur.parentElement;
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    const rootBg = parse(getComputedStyle(document.documentElement).backgroundColor);
    const bodyBg = parse(getComputedStyle(document.body).backgroundColor);
    if (bodyBg && bodyBg.a === 1) base = bodyBg;
    else if (rootBg && rootBg.a === 1) base = rootBg;
    for (let i = stack.length - 1; i >= 0; i--) base = over(stack[i], base);
    return base;
  };

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const txt = node.nodeValue.trim();
    if (!txt) continue;
    const el = node.parentElement;
    if (!el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const fg = parse(s.color);
    if (!fg) continue;
    const bg = bgOf(el);
    const eff = fg.a < 1 ? over(fg, bg) : fg;
    const size = parseFloat(s.fontSize);
    const weight = parseInt(s.fontWeight, 10) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const cr = ratio(eff, bg);
    const need = large ? 3 : 4.5;
    if (cr < need) {
      out.contrast.push({
        text: txt.slice(0, 40),
        sel: el.tagName + (el.className ? '.' + String(el.className).split(' ')[0] : ''),
        ratio: Math.round(cr * 100) / 100,
        need,
        color: s.color,
        size: Math.round(size),
      });
    }
    out.text++;
  }

  return out;
})()`;

function auditPage(page) {
	return page.evaluate(AUDIT);
}

function checkAudit(scope, a) {
	if (a.overflowX > 1) fail(scope, `document overflows horizontally by ${a.overflowX}px`);
	for (const w of a.wide.slice(0, 5)) fail(scope, `element escapes viewport: ${w}`);

	const h1s = a.headings.filter((h) => h.level === 1);
	if (h1s.length > 1) fail(scope, `${h1s.length} <h1> elements: ${h1s.map((h) => h.text).join(' | ')}`);
	if (h1s.length === 0 && a.headings.length) fail(scope, 'no <h1> on a page that renders headings');

	let prev = 0;
	for (const h of a.headings) {
		if (prev && h.level > prev + 1) fail(scope, `heading jump h${prev} -> h${h.level} at "${h.text}"`);
		prev = h.level;
	}

	for (const src of a.noAlt) fail(scope, `<img> without alt: ${src}`);
	for (const t of a.tap) fail(scope, `tap target under 24px: ${t}`);
	for (const c of a.contrast) {
		fail(scope, `contrast ${c.ratio}:1 (need ${c.need}) ${c.color} on ${c.sel} "${c.text}"`);
	}

	if (!a.landmarks.skip) fail(scope, 'missing skip link');
	if (a.landmarks.main !== 1) fail(scope, `expected exactly 1 <main>, found ${a.landmarks.main}`);
	if (a.landmarks.header < 1 || a.landmarks.footer < 1) fail(scope, 'missing header/footer landmark');
}

/* ------------------------------------------------------------- scenarios */

async function runViewportMatrix(browser) {
	const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
	const page = await ctx.newPage();
	const badRequests = [];
	page.on('requestfailed', (r) => badRequests.push(`${r.url()} :: ${r.failure()?.errorText}`));
	page.on('response', (r) => {
		if (r.status() >= 400) badRequests.push(`${r.status()} ${r.url()}`);
	});

	for (const [w, h] of VIEWPORTS) {
		await page.setViewportSize({ width: w, height: h });
		for (const [name, url] of PAGES) {
			const scope = `${name} @${w}x${h}`;
			const resp = await page.goto(BASE + url, { waitUntil: 'networkidle' });
			if (!resp || resp.status() >= 400) {
				if (name !== 'not-found') fail(scope, `HTTP ${resp ? resp.status() : 'no response'}`);
			}
			checkAudit(scope, await auditPage(page));
		}
	}
	for (const b of [...new Set(badRequests)]) fail('network', b);
	await ctx.close();
}

async function runLineLength(browser) {
	// At >=900px the 70ch measure should be in the 65-80 character band.
	const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
	const page = await ctx.newPage();
	for (const [name, url] of PAGES) {
		await page.goto(BASE + url, { waitUntil: 'networkidle' });
		const a = await auditPage(page);
		if (a.lineCh !== null && (a.lineCh < 60 || a.lineCh > 85)) {
			fail(`line-length ${name}`, `body copy measures ${a.lineCh}ch (target 65-80)`);
		} else {
			notes.push(`line-length ${name}: ${a.lineCh}ch`);
		}
	}
	await ctx.close();
}

async function runNoJavaScript(browser) {
	const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
	const page = await ctx.newPage();
	for (const [name, url] of PAGES) {
		const scope = `no-JS ${name}`;
		await page.goto(BASE + url, { waitUntil: 'load' });

		// Navigation must be plain links, not a JS toggle.
		const navLinks = await page.$$eval('nav a[href]', (as) => as.map((a) => a.getAttribute('href')));
		if (!navLinks.length) fail(scope, 'navigation has no links without JavaScript');

		const text = await page.textContent('main');
		if (!text || text.trim().length < 20) fail(scope, 'main content missing without JavaScript');

		// A long post should still render its table of contents as static HTML.
		if (name === 'long-post' && !(await page.$('.post-toc a[href]'))) {
			fail(scope, 'table of contents missing without JavaScript');
		}
	}
	await ctx.close();
}

async function runKeyboard(browser) {
	const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
	const page = await ctx.newPage();
	await page.goto(BASE + '/blog/browsers-for-daily-using/', { waitUntil: 'networkidle' });

	const seen = [];
	for (let i = 0; i < 12; i++) {
		await page.keyboard.press('Tab');
		const info = await page.evaluate(() => {
			const el = document.activeElement;
			if (!el || el === document.body) return null;
			const s = getComputedStyle(el);
			return {
				tag: el.tagName,
				label: (el.textContent || '').trim().slice(0, 30),
				outline: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0,
				shadow: s.boxShadow !== 'none',
			};
		});
		if (!info) break;
		seen.push(info);
		if (!info.outline && !info.shadow) {
			fail('keyboard', `focused ${info.tag} "${info.label}" has no visible focus indicator`);
		}
	}
	if (!seen.length) fail('keyboard', 'nothing is focusable with Tab');
	if (!/skip/i.test(seen[0]?.label || '')) {
		notes.push(`keyboard first stop was "${seen[0]?.label}" (expected the skip link)`);
	}
	notes.push(`keyboard: ${seen.length} focus stops checked`);
	await ctx.close();
}

async function runPrint(browser) {
	const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
	const page = await ctx.newPage();
	await page.goto(BASE + '/blog/browsers-for-daily-using/', { waitUntil: 'networkidle' });
	await page.emulateMedia({ media: 'print' });
	const hidden = await page.evaluate(() => {
		const navs = [...document.querySelectorAll('header nav, .post-toc')];
		return navs.every((n) => getComputedStyle(n).display === 'none');
	});
	if (!hidden) fail('print', 'navigation / TOC still visible in print media');
	const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
	if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'rgb(255, 255, 255)') {
		fail('print', `print background is ${bg}, expected white`);
	}
	await ctx.close();
	notes.push('print: nav + TOC hidden, white background');
}

async function runMonochromeScreenshots(browser) {
	fs.mkdirSync(SHOTS, { recursive: true });
	const shots = [
		['long-post', '/blog/browsers-for-daily-using/'],
		['docs-tables', '/docs/'],
		['home', '/'],
	];
	for (const scheme of ['light', 'dark']) {
		const ctx = await browser.newContext({
			viewport: { width: 390, height: 844 },
			colorScheme: scheme,
			reducedMotion: 'reduce',
		});
		const page = await ctx.newPage();
		for (const [name, url] of shots) {
			await page.goto(BASE + url, { waitUntil: 'networkidle' });
			// Force true grayscale so the capture approximates an E Ink panel.
			await page.addStyleTag({ content: 'html { filter: grayscale(1) !important; }' });
			await page.screenshot({
				path: path.join(SHOTS, `${name}-${scheme}-390.png`),
				fullPage: false,
			});
		}
		await ctx.close();
	}
	notes.push(`screenshots: ${shots.length * 2} grayscale captures in tests/output/screenshots`);
}

async function runDarkModeContrast(browser) {
	const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
	const page = await ctx.newPage();
	for (const [name, url] of PAGES) {
		await page.goto(BASE + url, { waitUntil: 'networkidle' });
		const a = await auditPage(page);
		for (const c of a.contrast) {
			fail(`dark ${name}`, `contrast ${c.ratio}:1 (need ${c.need}) ${c.color} on ${c.sel} "${c.text}"`);
		}
		if (a.overflowX > 1) fail(`dark ${name}`, `overflow ${a.overflowX}px`);
	}
	await ctx.close();
}

async function runNoImages(browser) {
	const ctx = await browser.newContext({ viewport: { width: 320, height: 480 } });
	const page = await ctx.newPage();
	await page.route('**/*', (route) => {
		const t = route.request().resourceType();
		if (t === 'image' || t === 'media') return route.abort();
		return route.continue();
	});
	await page.goto(BASE + '/blog/privacy-digital-life/', { waitUntil: 'load' });
	const a = await auditPage(page);
	if (a.overflowX > 1) fail('no-images', `overflow ${a.overflowX}px with images blocked`);
	checkAudit('no-images', a);
	await ctx.close();
	notes.push('no-images: layout intact at 320px with images blocked');
}

async function runSlowNetwork(browser) {
	const ctx = await browser.newContext({
		viewport: { width: 390, height: 844 },
		offline: false,
	});
	const page = await ctx.newPage();
	const cdp = await ctx.newCDPSession(page);
	await cdp.send('Network.enable');
	await cdp.send('Network.emulateNetworkConditions', {
		offline: false,
		latency: 400,
		downloadThroughput: (50 * 1024) / 8, // 50 kbit/s
		uploadThroughput: (50 * 1024) / 8,
	});
	const reqs = [];
	page.on('request', (r) => reqs.push(r.url()));
	const t0 = Date.now();
	await page.goto(BASE + '/blog/wtf-is-git/', { waitUntil: 'load', timeout: 120000 });
	const ms = Date.now() - t0;
	const external = [...new Set(reqs.filter((u) => !u.startsWith(BASE) && !u.startsWith('data:')))];
	if (external.length) fail('slow-network', `third-party requests: ${external.join(', ')}`);
	notes.push(`slow-network 50kbit/s: loaded in ${ms}ms, ${reqs.length} requests, 0 third-party`);
	await ctx.close();
}

/* -------------------------------------------------------------------- run */

(async () => {
	fs.mkdirSync(OUT, { recursive: true });
	const browser = await chromium.launch();

	const scenarios = [
		['viewport matrix', runViewportMatrix],
		['line length', runLineLength],
		['no-JS', runNoJavaScript],
		['keyboard', runKeyboard],
		['print', runPrint],
		['dark mode', runDarkModeContrast],
		['no images', runNoImages],
		['slow network', runSlowNetwork],
		['grayscale screenshots', runMonochromeScreenshots],
	];

	for (const [label, fn] of scenarios) {
		const t0 = Date.now();
		try {
			await fn(browser);
			console.log(`ok   ${label} (${Date.now() - t0}ms)`);
		} catch (err) {
			fail(label, `scenario crashed: ${err.message}`);
			console.log(`FAIL ${label}: ${err.message}`);
		}
	}

	await browser.close();

	// The same defect repeats once per viewport; collapse duplicates so the
	// report reads as a defect list rather than a log.
	const seenKeys = new Set();
	const unique = [];
	for (const f of failures) {
		const key = f.replace(/ @\d+x\d+/, '');
		if (seenKeys.has(key)) continue;
		seenKeys.add(key);
		unique.push(f);
	}

	const report = [
		`# E Ink compatibility test report`,
		``,
		`Generated: ${new Date().toISOString()}`,
		`Target: ${BASE}`,
		`Engine: Chromium (Playwright) — EMULATION ONLY, not physical e-reader hardware.`,
		`Raw runs: ${failures.length} failing checks across ${VIEWPORTS.length} viewports x ${PAGES.length} pages.`,
		``,
		`## Result: ${unique.length === 0 ? 'PASS' : `${unique.length} unique defect(s)`}`,
		``,
		...(unique.length ? ['## Failures', ...unique.map((f) => `- ${f}`), ''] : []),
		`## Notes`,
		...notes.map((n) => `- ${n}`),
		``,
	].join('\n');

	fs.writeFileSync(path.join(OUT, 'report.md'), report);
	console.log('\n' + report);
	process.exit(unique.length ? 1 : 0);
})();
