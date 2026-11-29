// The small things around the document: tooltips, the find controls, menus,
// dialogs and the hint for the active tool.
import { test, expect } from '@playwright/test';
import { launch, fixture, tool, drag, showPage, pageBox, annotations } from './helpers.mjs';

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

const shown = (page) => page.evaluate(() => Object.fromEntries(
  [['color', '.props .swatch'], ['width', '#prop-width'], ['font', '#prop-font']].map(([k, s]) => [k, !document.querySelector(s).hidden])));

test('only the options that apply to the tool or selection are shown', async () => {
  const { page } = ctx;
  expect(await shown(page)).toEqual({ color: false, width: false, font: false });
  await tool(page, 'rect');
  expect(await shown(page)).toEqual({ color: true, width: true, font: false });
  await tool(page, 'text');
  expect(await shown(page)).toEqual({ color: true, width: false, font: true });
  await tool(page, 'highlight');
  expect(await shown(page)).toEqual({ color: true, width: false, font: false });
});

test('a shape tool draws one shape and selects it; a double-click keeps the tool on', async () => {
  const { page } = ctx;
  await showPage(page);
  const b = await pageBox(page);
  const state = () => page.evaluate(() => ({ tool: window.agility.state.tool, selected: !!window.agility.state.selected }));
  await tool(page, 'rect');
  await drag(page, { x: b.x + 330, y: b.y + 560 }, { x: b.x + 480, y: b.y + 640 });
  expect(await state()).toEqual({ tool: 'select', selected: true });
  expect(await shown(page)).toEqual({ color: true, width: true, font: false }); // the new shape's options
  await page.dblclick('button[data-tool="ellipse"]');
  await expect(page.locator('button[data-tool="ellipse"]')).toHaveClass(/locked/);
  await drag(page, { x: b.x + 100, y: b.y + 660 }, { x: b.x + 200, y: b.y + 720 });
  await drag(page, { x: b.x + 240, y: b.y + 660 }, { x: b.x + 340, y: b.y + 720 });
  expect((await state()).tool).toBe('ellipse');
  expect((await annotations(page)).map((a) => a.type)).toEqual(['rect', 'ellipse', 'ellipse']);
});

test('right-clicking an annotation offers a menu; Duplicate and Delete work', async () => {
  const { page } = ctx;
  await showPage(page);
  const b = await pageBox(page);
  await tool(page, 'rect');
  await drag(page, { x: b.x + 330, y: b.y + 560 }, { x: b.x + 480, y: b.y + 640 });
  await page.mouse.click(b.x + 331, b.y + 600, { button: 'right' });
  await expect(page.locator('#ctx-menu')).toBeVisible();
  await page.locator('#ctx-menu button', { hasText: 'Duplicate' }).click();
  await expect(page.locator('#ctx-menu')).toBeHidden();
  expect(await annotations(page)).toHaveLength(2);
  await page.mouse.click(b.x + 331, b.y + 600, { button: 'right' });
  await page.locator('#ctx-menu button', { hasText: 'Delete' }).click();
  expect(await annotations(page)).toHaveLength(1);
});

test('Ctrl-click selects several pages, and page commands apply to all of them', async () => {
  const { page } = ctx;
  const rotations = () => page.evaluate(() => window.agility.state.pages.map((p) => p.rotate));
  const before = await rotations();
  await page.click('.thumb >> nth=0');
  await page.click('.thumb >> nth=1', { modifiers: ['ControlOrMeta'] });
  await expect(page.locator('#page-sel-count')).toHaveText('2');
  await expect(page.locator('.thumb.selected')).toHaveCount(2);
  await page.click('[data-action="rotate-cw"]');
  await expect.poll(rotations).toEqual([(before[0] + 90) % 360, (before[1] + 90) % 360, before[2]]);
  await expect(page.locator('.thumb.selected')).toHaveCount(2); // still selected after the rebuild
  // The thumbnail menu deletes both.
  await page.click('.thumb >> nth=1', { button: 'right' });
  await page.locator('#ctx-menu button', { hasText: 'Delete 2 pages' }).click();
  await page.locator('.modal button', { hasText: 'Delete' }).click();
  await expect.poll(() => page.evaluate(() => window.agility.state.pages.length)).toBe(1);
});

test('the Document menu holds the document commands, and ? lists the shortcuts', async () => {
  const { page } = ctx;
  await page.click('#doc-menu-btn');
  await expect(page.locator('#doc-menu [data-action="export-word"]')).toBeVisible();
  await expect(page.locator('#page-menu [data-action="export-word"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+?');
  await expect(page.locator('.modal .keys')).toContainText('Rectangle');
  await expect(page.locator('.modal .keys')).toContainText('Keep a shape tool on');
});

test('fit width stops at 150% in a wide window; dragging the sidebar edge resizes the thumbnails', async () => {
  const { page } = ctx;
  expect(await page.evaluate(() => window.agility.state.scale)).toBeLessThanOrEqual(1.5);
  const width = () => page.evaluate(() => [document.querySelector('#sidebar').offsetWidth, document.querySelector('.thumb canvas').offsetWidth]);
  const [w0, t0] = await width();
  const r = await page.locator('#side-resize').boundingBox();
  await drag(page, { x: r.x + 2, y: 400 }, { x: r.x + 102, y: 400 });
  await expect.poll(async () => (await width())[0]).toBeGreaterThan(w0 + 80);
  expect((await width())[1]).toBeGreaterThan(t0 + 60);
});

test('with nothing open, only Open and the start page show', async () => {
  const empty = await launch();
  await expect(empty.page.locator('.toolbar [data-action="open"]')).toBeVisible();
  for (const hidden of ['.toolbar .tools', '#sidebar', '#find', '[data-action="save"]']) await expect(empty.page.locator(hidden)).toBeHidden();
  await expect(empty.page.locator('#welcome')).toBeVisible();
  await empty.close();
});
