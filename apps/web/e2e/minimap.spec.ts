import { expect, test, type Page } from '@playwright/test';
import { openDoc } from './helpers';

const lines = (n: number) => Array.from({ length: n }, (_, i) => (i % 20 === 0 ? `# Section ${i / 20}` : `item${i} = ${i} + 1`)).join('\n');
const scrollTop = (page: Page) => page.evaluate(() => document.querySelector('.cm-scroller')!.scrollTop);
const boxTop = (page: Page) => page.locator('#minimap .mm-box').evaluate((el) => parseFloat((el as HTMLElement).style.top));

test.use({ viewport: { width: 1100, height: 700 } });

test('the minimap is on by default, hides with the toggle and stays off after a reload', async ({ page }) => {
  await openDoc(page, lines(200));
  await expect(page.locator('#minimap')).toBeVisible();
  await expect(page.locator('#tg-minimap')).toBeChecked();
  await page.locator('#tg-minimap').uncheck();
  await expect(page.locator('#minimap')).toBeHidden();
  await page.reload();
  await expect(page.locator('#minimap')).toBeHidden();
  await expect(page.locator('#tg-minimap')).not.toBeChecked();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('kalkuel:appearance')!).minimap)).toBe(false);
});

test('a click in the lower half scrolls the editor down; the box follows the editor', async ({ page }) => {
  await openDoc(page, lines(400));
  const mm = page.locator('#minimap');
  const b = (await mm.boundingBox())!;
  expect(await scrollTop(page)).toBe(0);
  const top0 = await boxTop(page);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.75);
  await expect.poll(() => scrollTop(page)).toBeGreaterThan(500);
  await expect.poll(() => boxTop(page)).toBeGreaterThan(top0);
  const mid = await boxTop(page);
  await page.evaluate(() => (document.querySelector('.cm-scroller')!.scrollTop += 2000));
  await expect.poll(() => boxTop(page)).toBeGreaterThan(mid);
});

test('dragging scrolls', async ({ page }) => {
  await openDoc(page, lines(400));
  const b = (await page.locator('#minimap').boundingBox())!;
  await page.mouse.move(b.x + 40, b.y + 10);
  await page.mouse.down();
  await page.mouse.move(b.x + 40, b.y + b.height * 0.9, { steps: 5 });
  await page.mouse.up();
  expect(await scrollTop(page)).toBeGreaterThan(500);
});

test('hidden below 760 px', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 700 });
  await openDoc(page, lines(50));
  await expect(page.locator('#minimap')).toBeHidden();
});

test('5,000 lines scroll without long tasks', async ({ page }) => {
  await openDoc(page, lines(5000));
  await page.evaluate(() => {
    (window as any).__long = 0;
    new PerformanceObserver((l) => l.getEntries().forEach((e) => ((window as any).__long = Math.max((window as any).__long, e.duration)))).observe({ entryTypes: ['longtask'] });
  });
  for (let i = 1; i <= 20; i++) {
    await page.evaluate((y) => (document.querySelector('.cm-scroller')!.scrollTop = y), i * 3000);
    await page.waitForTimeout(30);
  }
  expect(await page.evaluate(() => (window as any).__long)).toBeLessThan(200);
});
