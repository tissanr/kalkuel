import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openDoc, resultOf } from './helpers';

const bodyBg = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const settings = (o: object) => ({ 'kalkuel:appearance': JSON.stringify(o) });

test('choosing a theme changes the colours and survives a reload', async ({ page }) => {
  await openDoc(page, '1 + 1', settings({ mode: 'light' }));
  const before = await bodyBg(page);
  const textBefore = await page.evaluate(() => getComputedStyle(document.body).color);
  await page.locator('#btn-theme').click();
  await page.locator('[data-theme-id="nord"]').click();
  expect(await bodyBg(page)).not.toBe(before);
  expect(await page.evaluate(() => getComputedStyle(document.body).color)).not.toBe(textBefore);
  await page.locator('[data-mode="dark"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const dark = await bodyBg(page);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await bodyBg(page)).toBe(dark);
  await page.locator('#btn-theme').click();
  await expect(page.locator('[data-theme-id="nord"]')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#appearance')).toHaveCount(0);
});

test('the old kalkuel:theme setting becomes the mode', async ({ page }) => {
  await openDoc(page, '1 + 1', { 'kalkuel:theme': 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const s = await page.evaluate(() => [localStorage.getItem('kalkuel:theme'), localStorage.getItem('kalkuel:appearance')]);
  expect(s[0]).toBeNull();
  expect(JSON.parse(s[1]!).mode).toBe('dark');
});

test('accent changes the result colour, "Theme default" undoes it', async ({ page }) => {
  await openDoc(page, '1 + 1', settings({ mode: 'light' }));
  const color = () => resultOf(page, '1 + 1').evaluate((el) => getComputedStyle(el).color);
  const before = await color();
  await page.locator('#btn-theme').click();
  await page.locator('[data-accent="#2f6fdb"]').click();
  await expect.poll(color).not.toBe(before); // the colour fades (CSS transition)
  await page.waitForTimeout(300);
  const blue = await color();
  await page.reload();
  await expect.poll(color).toBe(blue);
  await page.locator('#btn-theme').click();
  await page.locator('[data-accent=""]').click();
  await expect.poll(color).toBe(before);
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--result'))).toBe('');
});

test('the popover closes on an outside click', async ({ page }) => {
  await openDoc(page, '1 + 1');
  await page.locator('#btn-theme').click();
  await expect(page.locator('#appearance')).toBeVisible();
  await page.locator('#editor').click({ position: { x: 5, y: 300 } });
  await expect(page.locator('#appearance')).toHaveCount(0);
});

// The theme button moves to the left when the toolbar wraps; the popover must stay in the window.
for (const [width, height] of [[1280, 800], [900, 700], [760, 600], [700, 600], [600, 500], [390, 700], [800, 360]]) {
  test(`the popover fits in the window at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openDoc(page, '1 + 1');
    await page.locator('#btn-theme').click();
    const pop = page.locator('#appearance');
    await expect(pop).toBeVisible();
    const b = (await pop.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(width);
    expect(b.y + b.height).toBeLessThanOrEqual(height);
    // everything inside can be reached (the popover scrolls if the window is short)
    const last = pop.locator('button').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
  });
}

test('the popover stays in the window when the Theme button sits on the left', async ({ page }) => {
  await openDoc(page, '1 + 1');
  // where the toolbar wraps depends on fonts and the file name; put the button on the left directly
  await page.addStyleTag({ content: '.bar button.theme { order: -1; }' });
  await page.locator('#btn-theme').click();
  const b = (await page.locator('#appearance').boundingBox())!;
  const btn = (await page.locator('#btn-theme').boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x).toBeLessThanOrEqual(btn.x + 1);
});

// Type: font, size, line spacing
const scroller = (page: Page) =>
  page.locator('.cm-scroller').evaluate((el) => {
    const s = getComputedStyle(el);
    return { font: s.fontFamily, size: s.fontSize, line: s.lineHeight };
  });

test('font, size and spacing change the editor and survive a reload', async ({ page }) => {
  await openDoc(page, '1 + 1', settings({ mode: 'light' }));
  const before = await scroller(page);
  await page.locator('#btn-theme').click();
  await page.locator('[data-font="serif"]').click();
  await page.locator('[data-zoom="1"]').click();
  await page.locator('[data-spacing="relaxed"]').click();
  const after = await scroller(page);
  expect(after.font).not.toBe(before.font);
  expect(after.size).toBe('17px');
  expect(after.line).toBe(`${17 * 1.95}px`);
  await page.reload();
  expect(await scroller(page)).toEqual(after);
  await page.locator('#btn-theme').click();
  await page.locator('[data-font="mono"]').click();
  expect((await scroller(page)).font).toContain('JetBrains Mono');
});

test('size shortcuts change the size and stop at 12 and 24', async ({ page }) => {
  await openDoc(page, '1 + 1');
  const size = async () => (await scroller(page)).size;
  await page.keyboard.press('Control+=');
  expect(await size()).toBe('17px');
  await page.keyboard.press('Control+-');
  await page.keyboard.press('Control+-');
  expect(await size()).toBe('15px');
  for (let i = 0; i < 20; i++) await page.keyboard.press('Control+-');
  expect(await size()).toBe('12px');
  for (let i = 0; i < 20; i++) await page.keyboard.press('Control+=');
  expect(await size()).toBe('24px');
  await page.keyboard.press('Control+0');
  expect(await size()).toBe('16px');
});

for (const font of ['sans', 'mono']) {
  test(`results stay on their line at 24 px, ${font}`, async ({ page }) => {
    await openDoc(page, '1 + 1\n2 + 2\n3 + 3', settings({ font, size: 24, spacing: 'relaxed' }));
    for (const src of ['1 + 1', '2 + 2', '3 + 3']) {
      const line = await page.locator('.cm-line', { hasText: src }).first().boundingBox();
      const res = await resultOf(page, src).boundingBox();
      expect(res!.y).toBeGreaterThanOrEqual(line!.y - 1);
      expect(res!.y + res!.height).toBeLessThanOrEqual(line!.y + line!.height + 1);
    }
  });
}

// the Kalkül themes and every Omarchy theme (a light/dark pair is one theme)
const OMARCHY = JSON.parse(readFileSync(new URL('../src/themes/omarchy.json', import.meta.url), 'utf8')).themes.map(
  (t: { id: string }) => `omarchy-${t.id}`,
);
const IDS = ['kalkuel', 'sepia', 'nord', 'solarized', 'contrast', ...OMARCHY.filter((id: string) => id !== 'omarchy-catppuccin-latte')];
for (const id of IDS) {
  for (const mode of ['light', 'dark']) {
    test(`contrast: ${id}, ${mode}`, async ({ page }) => {
      await openDoc(page, '1 + 1', settings({ mode, theme: id }));
      const ratios = await page.evaluate(() => {
        const px = (color: string) => {
          const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
          c.fillStyle = '#000';
          c.fillRect(0, 0, 1, 1);
          c.fillStyle = color;
          c.fillRect(0, 0, 1, 1);
          return [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
        };
        const lum = (c: string) => {
          const [r, g, b] = px(c);
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ratio = (a: string, b: string) => {
          const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
          return (hi + 0.05) / (lo + 0.05);
        };
        const probe = document.createElement('span');
        probe.style.cssText = 'color:var(--result);background:var(--result-bg)';
        document.body.append(probe);
        const p = getComputedStyle(probe);
        const b = getComputedStyle(document.body);
        return { text: ratio(b.color, b.backgroundColor), result: ratio(p.color, p.backgroundColor) };
      });
      expect(ratios.text).toBeGreaterThanOrEqual(4.5);
      expect(ratios.result).toBeGreaterThanOrEqual(4.5);
    });
  }
}
