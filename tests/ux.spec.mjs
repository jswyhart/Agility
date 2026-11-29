// The small things around the document: tooltips, the find controls, menus,
// dialogs and the hint for the active tool.
import { test, expect } from '@playwright/test';
import { launch, fixture, tool } from './helpers.mjs';

let ctx;
test.beforeEach(async () => {
  ctx = await launch({ files: [fixture('sample.pdf')] });
});
test.afterEach(() => ctx.close());

test('hovering a toolbar button shows a tooltip with its shortcut, and the title comes back', async () => {
  const { page } = ctx;
  const title = await page.getAttribute('[data-action="save"]', 'title');
  await page.hover('[data-action="save"]');
  await expect(page.locator('#tooltip')).toBeVisible();
  await expect(page.locator('#tooltip')).toContainText('Save');
  await expect(page.locator('#tooltip kbd')).toHaveText(/S$/);
  await page.mouse.move(700, 500);
  await expect(page.locator('#tooltip')).toBeHidden();
  expect(await page.getAttribute('[data-action="save"]', 'title')).toBe(title);
});

test('find has previous and next buttons, and says when nothing matches', async () => {
  const { page } = ctx;
  await expect(page.locator('[data-action="find-next"]')).toBeDisabled();
  await page.fill('#find', 'the');
  await expect(page.locator('#find-status')).toHaveText(/^1 of \d+/);
  await page.click('[data-action="find-next"]');
  await expect(page.locator('#find-status')).toHaveText(/^2 of /);
  await page.click('[data-action="find-prev"]');
  await expect(page.locator('#find-status')).toHaveText(/^1 of /);
  await page.fill('#find', 'zzzz');
  await expect(page.locator('#find-status')).toHaveText('No matches');
  await expect(page.locator('#find-status')).toHaveClass(/none/);
  await expect(page.locator('[data-action="find-next"]')).toBeDisabled();
});

test('the active tool shows a hint; Escape closes an open menu before it leaves the tool', async () => {
  const { page } = ctx;
  await expect(page.locator('#tool-hint')).toBeHidden();
  await tool(page, 'rect');
  await expect(page.locator('#tool-hint')).toContainText('Rectangle');
  await page.click('#page-menu-btn');
  await expect(page.locator('#page-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#page-menu')).toBeHidden();
  expect(await page.evaluate(() => window.agility.state.tool)).toBe('rect');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.agility.state.tool)).toBe('select');
  await expect(page.locator('#tool-hint')).toBeHidden();
});

test('a dialog takes the focus, keeps Tab inside it, and Enter confirms', async () => {
  const { page } = ctx;
  await page.click('[data-action="delete-page"]');
  await expect(page.locator('.modal .primary')).toBeFocused();
  for (let n = 0; n < 3; n++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('.modal'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.agility.state.pages.length)).toBe(3);
  await page.click('[data-action="delete-page"]');
  await expect(page.locator('.modal .primary')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.agility.state.pages.length)).toBe(2);
});

test('fit width leaves no horizontal scrollbar', async () => {
  const { page } = ctx;
  expect(await page.evaluate(() => {
    const v = document.querySelector('#viewer');
    return v.scrollWidth - v.clientWidth;
  })).toBe(0);
});
