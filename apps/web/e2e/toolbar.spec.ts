import { expect, test, type Page } from '@playwright/test';
import { openDoc } from './helpers';

test.use({ viewport: { width: 1100, height: 700 } });

const appearance = (o: object) => ({ 'kalkuel:appearance': JSON.stringify({ mode: 'light', ...o }) });
const contents = (page: Page) => page.locator('.bar > .actions');
const box = (page: Page, sel: string) => page.locator(sel).boundingBox();

test('reveal: hidden while typing, a mouse move fades it in, 1.5 s without moving fades it out', async ({ page }) => {
  await openDoc(page, 'a = 1', appearance({ toolbar: 'reveal' }));
  await page.locator('.cm-content').click();
  await page.keyboard.type(' + 2');
  await expect(contents(page)).toBeHidden();
  await page.mouse.move(600, 400);
  await page.mouse.move(610, 410);
  await expect(contents(page)).toBeVisible();
  await expect(contents(page)).toBeHidden({ timeout: 4000 });
});

test('reveal: typing hides it right away', async ({ page }) => {
  await openDoc(page, 'a = 1', appearance({ toolbar: 'reveal' }));
  await page.mouse.move(600, 400);
  await page.mouse.move(610, 410);
  await expect(contents(page)).toBeVisible();
  await page.locator('.cm-content').click();
  await page.keyboard.type('x');
  await expect(contents(page)).toBeHidden({ timeout: 1000 });
});

test('reveal: stays while the pointer is over the toolbar or the Open dropdown is open', async ({ page }) => {
  await openDoc(page, 'a = 1', appearance({ toolbar: 'reveal' }));
  await page.mouse.move(600, 400);
  await page.mouse.move(610, 410);
  await expect(contents(page)).toBeVisible();
  await page.locator('#btn-save').hover();
  await page.waitForTimeout(2200);
  await expect(contents(page)).toBeVisible();
  await page.locator('#btn-recent').click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.mouse.move(600, 500);
  await page.waitForTimeout(2200);
  await expect(contents(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('.cm-content').click();
  await page.mouse.move(620, 520);
  await expect(contents(page)).toBeHidden({ timeout: 4000 });
});

test('reveal: while hidden the toolbar slides away and the tab bar is at the top; shown, it is below the toolbar', async ({ page }) => {
  await openDoc(page, 'a = 1', appearance({ toolbar: 'reveal' }));
  const barHeight = (await box(page, '.bar'))!.height;
  await expect.poll(async () => (await box(page, '.tabbar'))!.y).toBe(0);
  const editorTop = (await box(page, '.cm-editor'))!.y;
  await page.mouse.move(600, 400);
  await page.mouse.move(610, 410);
  await expect(contents(page)).toBeVisible();
  await expect.poll(async () => (await box(page, '.bar'))!.y).toBe(0);
  await expect.poll(async () => (await box(page, '.tabbar'))!.y).toBeCloseTo(barHeight, 0);
  expect((await box(page, '.cm-editor'))!.y).toBeCloseTo(editorTop + barHeight, 0);
  // and back up after typing
  await page.mouse.click(610, 410);
  await page.keyboard.type('x');
  await expect.poll(async () => (await box(page, '.tabbar'))!.y).toBe(0);
});

test('reveal: it slides (animated), unless the system asks for reduced motion', async ({ page }) => {
  await openDoc(page, 'a = 1', appearance({ toolbar: 'reveal' }));
  await expect(page.locator('body')).toHaveClass(/tb-anim/);
  expect(await page.locator('.bar').evaluate((el) => getComputedStyle(el).transitionProperty)).toContain('margin-top');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await page.locator('.bar').evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('none');
});

test('off: no toolbar, the tab bar is at the top, ⌘⇧B shows it, ⌘K and ⌘, still work', async ({ page }) => {
  await openDoc(page, 'a = 1', appearance({ toolbar: 'off' }));
  await expect(page.locator('.bar')).toBeHidden();
  expect((await box(page, '.tabbar'))!.y).toBe(0);
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+Shift+B');
  await expect(page.locator('.bar')).toBeVisible();
  await page.keyboard.press('Control+Shift+B');
  await expect(page.locator('.bar')).toBeHidden();
  await page.keyboard.press('Control+,');
  await expect(page.locator('#settings')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#settings')).toHaveCount(0);
});

test('always: ⌘⇧B only says so in the status bar', async ({ page }) => {
  await openDoc(page, 'a = 1');
  await page.keyboard.press('Control+Shift+B');
  await expect(page.locator('#status-msg')).toHaveText('Toolbar is always shown');
  await expect(page.locator('#status-msg')).toBeHidden({ timeout: 4000 });
  await expect(page.locator('.bar')).toBeVisible();
});

test('the mode is set on the settings page and survives a reload; tabs, status bar and minimap keep their settings', async ({ page }) => {
  await openDoc(page, 'a = 1');
  await page.keyboard.press('Control+,');
  await page.locator('#st-toolbar').selectOption('off');
  await page.keyboard.press('Escape');
  await expect(page.locator('.bar')).toBeHidden();
  await page.reload();
  await expect(page.locator('.bar')).toBeHidden();
  for (const mode of ['always', 'reveal', 'off']) {
    await page.keyboard.press('Control+,');
    await page.locator('#st-toolbar').selectOption(mode);
    await page.keyboard.press('Escape');
    await expect(page.locator('.tabbar')).toBeVisible();
    await expect(page.locator('.status')).toBeVisible();
    await expect(page.locator('#minimap')).toBeVisible();
  }
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('kalkuel:appearance')!).toolbar)).toBe('off');
  await page.keyboard.press('Control+,');
  await page.locator('#settings [data-cmd="minimap"]').uncheck();
  await page.keyboard.press('Escape');
  await expect(page.locator('#minimap')).toBeHidden();
  await expect(page.locator('.tabbar')).toBeVisible();
});

// WebKit (the Linux app) sends mousemove when the page scrolls or changes under a still pointer,
// and Hyprland when it hides the cursor while you type: those must not bring the toolbar back.
test('reveal: a mousemove without a real move does not show it', async ({ page }) => {
  await openDoc(page, 'a = 1', appearance({ toolbar: 'reveal' }));
  const shown = () => page.evaluate(() => document.body.classList.contains('tb-shown'));
  await page.mouse.click(610, 410); // into the editor; the pointer stays here
  await page.keyboard.press('End');
  await page.keyboard.type(' + 2');
  await expect.poll(shown).toBe(false);
  // what WebKit sends after typing: the pointer's unchanged position again
  await page.evaluate(() => {
    for (let i = 0; i < 3; i++) document.dispatchEvent(new MouseEvent('mousemove', { clientX: 610, clientY: 410, bubbles: true }));
  });
  await page.waitForTimeout(300);
  expect(await shown()).toBe(false);
  // a real move still shows it
  await page.mouse.move(620, 420);
  await expect.poll(shown).toBe(true);
});
