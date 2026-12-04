import { expect, test, type Page } from '@playwright/test';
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

const IDS = ['kalkuel', 'sepia', 'nord', 'solarized', 'contrast'];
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
