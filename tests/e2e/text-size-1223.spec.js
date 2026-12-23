// David 2026-12-23 (Fold7, phone text size raised): a word on the stat cards or the bottom menu must
// never break onto two lines or be cut. Phone widths, browser text at 100 / 130 / 150 %. STAGING, read only.
import { test, expect } from '@playwright/test';
import { ownerState, gotoApp } from './helpers.js';

test.use({ storageState: ownerState });
test.describe.configure({ timeout: 120_000 });

const SHOTS = process.env.SHOT_DIR;
for (const width of [320, 375, 412]) {
  for (const pct of [100, 130, 150]) {
    test(`dashboard ${width}px, text ${pct}%`, async ({ page }) => {
      await page.setViewportSize({ width, height: 860 });
      await gotoApp(page, '/');
      await expect(page.getByText('Missed Calls').first()).toBeVisible({ timeout: 30_000 });
      await page.evaluate((p) => { document.documentElement.style.fontSize = `${p}%`; }, pct);
      await page.waitForTimeout(500);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/web_${width}_${pct}.png` });
      // Every visible leaf text on the page: a single word must stay on one line and must not be cut.
      const bad = await page.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll('body *')) {
          if (el.children.length || !el.textContent.trim()) continue;
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          if ((el.textContent.match(/[A-Za-z]/g) || []).length < 2) continue;   // badges, icons
          const cs = getComputedStyle(el);
          if (cs.visibility === 'hidden' || cs.display === 'none') continue;
          const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
          const words = el.textContent.trim().split(/\s+/);
          const lines = Math.round(r.height / lh);
          const cut = el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== 'ellipsis';   // text wider than its box, hidden or spilling
          // Spilling: the text runs past the card (or box) it sits in, or off the screen.
          const box = el.closest('.bg-card') || document.body;
          const br = box.getBoundingClientRect();
          const spill = r.right > Math.min(br.right, window.innerWidth) + 1 || r.left < Math.max(br.left, 0) - 1;
          if ((lines > words.length) || cut || spill) out.push(`${el.tagName} "${el.textContent.trim().slice(0, 40)}" lines=${lines} cut=${cut} spill=${spill}`);
        }
        return out;
      });
      expect(bad, bad.join('\n')).toEqual([]);
      // Nothing may push the page wider than the phone (a too-wide card did that before the fix).
      const pageWidth = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth));
      expect(pageWidth, 'page wider than the screen').toBeLessThanOrEqual(width);
    });
  }
}
