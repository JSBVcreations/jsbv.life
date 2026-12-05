/* Accessibility audit (dev-only; the site itself stays library-free). Runs axe-core on every page and every #route in
   assets/site.js DEST, plus Now scales, then tabs through each page for focus rings and lists clickable-but-not-focusable
   elements and small targets.
   Setup, OUTSIDE the repo:  mkdir ~/a11y && cd ~/a11y && npm i axe-core playwright && npx playwright install chromium
   Run:  (repo root) python3 -m http.server 8000   then   NODE_PATH=~/a11y/node_modules node scripts/dev/a11y_audit.mjs out.json 390
   Output: per-route violations + a total per rule on stdout. See docs/A11Y.md. */
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
const require = createRequire(path.join(process.env.NODE_PATH || '.', 'x.js'));
const { chromium } = require('playwright');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const out = process.argv[2], W = +(process.argv[3] || 1280);
const BASE = 'http://localhost:8000/';
const site = fs.readFileSync(new URL('../../assets/site.js', import.meta.url), 'utf8');
const dest = [...site.matchAll(/\['[^']*', '[a-z]+', '([^']*)'/g)].map((m) => m[1]);
const pages = ['404.html','account/','astro/','body/','data/','experiments/','fitness/','games/','highlights/','','meta-log/','months/','pct-training/','phone/','photo-library/','sky/','status/','step-song/','timelines/','trail/','writing/'];
const extra = ['#now/day/2026-11-20','#now/week/2026-11-15','#now/month/2026-11-01','#now/quarter/2026-10-01','#now/year/2026-01-01','#projects','#experiments/links','#movies/map','#movies/propaganda'];
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const urls = only || [...new Set([...pages, ...dest, ...extra])];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const res = {};
for (const u of urls) {
  const ctx = await browser.newContext({ viewport: { width: W, height: 900 }, reducedMotion: 'no-preference' });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  try {
    await p.goto(BASE + u, { waitUntil: 'networkidle', timeout: 30000 });
    await p.waitForTimeout(1200);
    await p.addScriptTag({ content: AXE });
    const r = await p.evaluate(async () => {
      const x = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice'] }, resultTypes: ['violations'] });
      return x.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, n: v.nodes.length, nodes: v.nodes.slice(0, 6).map((n) => ({ t: n.target.join(' '), s: n.failureSummary.slice(0, 300), h: n.html.slice(0, 160) })) }));
    });
    // keyboard: count focusable things, ones with no visible focus style, and interactive-looking elements not focusable
    const kb = await p.evaluate(() => {
      const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden'; };
      const clicky = [...document.querySelectorAll('[onclick], rect, td, div, span, g, circle, path, li, button, a')].filter((e) => vis(e) && (e.onclick || getComputedStyle(e).cursor === 'pointer') && e.tabIndex < 0 && !e.closest('a,button,[tabindex]'));
      const small = [...document.querySelectorAll('a,button,input,select,[tabindex]:not([tabindex="-1"]),summary')].filter((e) => { if (!vis(e)) return false; const r = e.getBoundingClientRect(); return r.width < 24 || r.height < 24; }).filter((e) => !(e.tagName === 'A' && e.closest('p,li,td')));
      const svgs = [...document.querySelectorAll('svg')].filter((s) => vis(s) && s.getBoundingClientRect().width > 120 && !s.closest('[aria-hidden="true"]') && s.getAttribute('aria-hidden') !== 'true' && !s.getAttribute('aria-label') && !s.getAttribute('aria-labelledby') && !s.querySelector(':scope > title'));
      const desc = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : (e.className?.baseVal ? '.' + e.className.baseVal.split(' ')[0] : ''));
      return { clickyNoKb: clicky.length, clickyEx: [...new Set(clicky.map(desc))].slice(0, 8), smallTargets: small.length, smallEx: [...new Set(small.map(desc))].slice(0, 8), unlabelledSvg: svgs.length, svgEx: [...new Set(svgs.map((s) => desc(s.parentElement)))].slice(0, 6) };
    });
    // focus visibility: tab through first 40 stops
    const fv = [];
    for (let i = 0; i < 40; i++) {
      await p.keyboard.press('Tab');
      const f = await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const s = getComputedStyle(e); const ring = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== 'none'); return { tag: e.tagName, txt: (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 30), ring }; });
      if (!f) break; if (!f.ring) fv.push(f.tag + ':' + f.txt);
    }
    res[u] = { violations: r, kb, noFocusRing: [...new Set(fv)].slice(0, 10), errors: errs };
  } catch (e) { res[u] = { fail: String(e).slice(0, 200), errors: errs }; }
  await ctx.close();
  process.stderr.write('.');
}
await browser.close();
fs.writeFileSync(out, JSON.stringify(res, null, 1));
const tot = {}; let n = 0;
for (const [u, r] of Object.entries(res)) for (const v of r.violations || []) { tot[v.id] = (tot[v.id] || 0) + v.n; n += v.n; }
console.log('\nroutes', Object.keys(res).length, 'axe nodes', n); console.log(tot);
