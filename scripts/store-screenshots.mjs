// Recreates the Microsoft Store screenshots in store/screenshots: builds two sample
// documents, opens them in Agility, stages each scene with real mouse and keyboard
// input, and captures the window at 2732×1536 (1366×768 at 2×).
// Run with: npm run screenshots
import { _electron as electron } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { settle, drag } from '../tests/helpers.mjs';

const require = createRequire(import.meta.url);
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'store', 'screenshots'));
const WIDTH = 1366;
const HEIGHT = 768;

// ---- Sample documents ------------------------------------------------------------------

const INK = rgb(0.11, 0.13, 0.17);
const GREY = rgb(0.36, 0.4, 0.45);
const TEAL = rgb(0.09, 0.38, 0.42);
const PALE = rgb(0.56, 0.72, 0.74);
const LEFT = 72;
const RIGHT = 540;

function wrap(text, font, size, width) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(next, size) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// A page with the letterhead, and a cursor that writes down the page.
function sheet(doc, fonts, running) {
  const page = doc.addPage([612, 792]);
  let y = 792 - 52;
  const text = (s, x, size, { font = fonts.regular, color = INK, right = false } = {}) =>
    page.drawText(s, { x: right ? x - font.widthOfTextAtSize(s, size) : x, y, size, font, color });
  text('HARBOR & PINE DESIGN CO.', LEFT, 8, { font: fonts.bold, color: TEAL });
  if (running) text(running, RIGHT, 8, { color: GREY, right: true });
  page.drawLine({ start: { x: LEFT, y: y - 9 }, end: { x: RIGHT, y: y - 9 }, thickness: 0.5, color: rgb(0.82, 0.84, 0.86) });
  const w = {
    page,
    text,
    get y() { return y; },
    down(n) { y -= n; return w; },
    heading(s) { y -= 30; text(s, LEFT, 13, { font: fonts.bold }); y -= 4; return w; },
    para(s, { size = 10.5, lead = 15.5, color = INK, width = RIGHT - LEFT } = {}) {
      for (const line of wrap(s, fonts.regular, size, width)) { y -= lead; text(line, LEFT, size, { color }); }
      y -= 10;
      return w;
    },
  };
  return w;
}

async function proposal(file) {
  const doc = await PDFDocument.create();
  doc.setTitle('Riverside Library Renovation');
  const fonts = { regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
  const running = (n) => `Riverside Library Renovation  ·  ${n} of 3`;

  let p = sheet(doc, fonts, running(1)).down(48);
  p.text('Riverside Library Renovation', LEFT, 25, { font: fonts.bold });
  p.down(24).text('Design proposal for the City of Riverside  ·  March 2027', LEFT, 11.5, { color: GREY });
  p.down(8).heading('1. Project overview')
    .para('The Riverside Public Library has served the east side of the city since 1962. This proposal sets out a renovation that keeps the original reading room and its tall north windows, opens the ground floor into one bright public space, and adds a children’s wing, a maker studio and quiet study rooms that can be booked online.')
    .para('Construction is planned in two phases so that the library can stay open throughout. The first phase rebuilds the east wing while the main hall stays in use; the second phase moves services into the finished wing and renovates the main hall.')
    .heading('2. Goals')
    .para('Raise monthly visits from about 18,000 to 30,000 within two years of reopening. Cut energy use by 40 percent with a new roof, heat pumps and daylighting. Make every floor step-free and add a second accessible entrance on Mill Street.')
    .heading('3. Visits per month');
  // Bar chart
  const top = p.y - 28;
  const base = top - 110;
  for (const [k, label] of [[0, '0k'], [1, '10k'], [2, '20k'], [3, '30k']]) {
    const y = base + (k * (top - base)) / 3;
    p.page.drawLine({ start: { x: LEFT + 34, y }, end: { x: RIGHT - 120, y }, thickness: 0.4, color: rgb(0.86, 0.87, 0.89) });
    p.page.drawText(label, { x: LEFT + 12, y: y - 3, size: 8, font: fonts.regular, color: GREY });
  }
  [['2022', 16.2], ['2023', 17.1], ['2024', 17.9], ['2025', 18.4], ['2029*', 30]].forEach(([year, v], n) => {
    const x = LEFT + 60 + n * 58;
    const h = (v / 30) * (top - base);
    const label = `${v}k`;
    p.page.drawRectangle({ x, y: base, width: 31, height: h, color: n === 4 ? TEAL : PALE });
    p.page.drawText(label, { x: x + 15.5 - fonts.bold.widthOfTextAtSize(label, 8.5) / 2, y: base + h + 4, size: 8.5, font: fonts.bold, color: INK });
    p.page.drawText(year, { x: x + 15.5 - fonts.regular.widthOfTextAtSize(year, 8.5) / 2, y: base - 13, size: 8.5, font: fonts.regular, color: GREY });
  });
  p.page.drawText('* Target two years after reopening.', { x: LEFT, y: base - 34, size: 8, font: fonts.regular, color: GREY });

  p = sheet(doc, fonts, running(2));
  p.heading('4. Design')
    .para('The new ground floor removes the partition walls added in the 1980s and returns the hall to its original proportions. A long service desk faces both entrances, and the shelving is set on casters so the space can be cleared for talks, exhibitions and community meetings in the evening.')
    .para('The children’s wing sits on the garden side, with its own story room and a direct, fenced path to the reading garden. The maker studio has a separate entrance so it can open later than the rest of the library.')
    .heading('5. Budget summary').down(22);
  p.page.drawRectangle({ x: LEFT, y: p.y - 6, width: RIGHT - LEFT, height: 20, color: rgb(0.89, 0.94, 0.94) });
  p.text('Item', LEFT + 10, 9.5, { font: fonts.bold, color: TEAL });
  p.text('Cost', RIGHT - 10, 9.5, { font: fonts.bold, color: TEAL, right: true });
  const rows = [['Phase 1: east wing', '$2,840,000'], ['Phase 2: main hall', '$3,410,000'], ['Roof, heat pumps and daylighting', '$1,265,000'],
    ['Furniture, shelving and technology', '$720,000'], ['Design and contingency (12%)', '$988,000'], ['Total', '$9,223,000']];
  for (const [item, cost] of rows) {
    const font = item === 'Total' ? fonts.bold : fonts.regular;
    p.down(24);
    p.text(item, LEFT + 10, 9.5, { font });
    p.text(cost, RIGHT - 10, 9.5, { font, right: true });
    if (item !== 'Total') p.page.drawLine({ start: { x: LEFT, y: p.y - 9 }, end: { x: RIGHT, y: p.y - 9 }, thickness: 0.4, color: rgb(0.86, 0.87, 0.89) });
  }
  p.down(8).heading('6. Timeline')
    .para('Design development runs from April to September 2027, with public consultation in June. Phase 1 construction starts in January 2028 and finishes in December 2028. Phase 2 follows from February to November 2029, with a full reopening planned for December 2029.');

  p = sheet(doc, fonts, running(3));
  p.heading('7. Community consultation')
    .para('Between October and December 2026 we met with 340 residents at six open sessions, two school visits and an online survey. The most requested changes were longer opening hours, more seating near power outlets, a quiet floor for study and a safer drop-off area for families.')
    .para('Each of these is part of the proposal. The quiet study rooms on the upper floor can be booked online, and the Mill Street entrance adds a covered drop-off area away from traffic.')
    .heading('8. Next steps')
    .para('We ask the council to approve the design brief and the Phase 1 budget at its April meeting. On approval, we will begin design development and schedule the first public consultation for June 2027.');
  fs.writeFileSync(file, await doc.save());
}

async function agreement(file) {
  const doc = await PDFDocument.create();
  doc.setTitle('Client Services Agreement');
  const fonts = { regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
  const p = sheet(doc, fonts, '').down(44);
  const form = doc.getForm();
  p.text('Client Services Agreement', LEFT, 20, { font: fonts.bold });
  p.down(8).para('This agreement covers design services for the Riverside Library Renovation. Please complete the details below, choose the services you need, and sign at the bottom of the page.', { size: 9.5, lead: 14, color: GREY, width: 430 });
  const box = { borderWidth: 0.6, borderColor: rgb(0.72, 0.76, 0.8), backgroundColor: rgb(0.97, 0.98, 0.99) };
  const field = (label, name, x, width) => {
    p.text(label, x, 7.5, { font: fonts.bold, color: GREY });
    form.createTextField(name).addToPage(p.page, { x, y: p.y - 27, width, height: 21, font: fonts.regular, ...box });
  };
  p.down(16);
  field('CLIENT NAME', 'Client name', LEFT, 225);
  field('TITLE', 'Title', LEFT + 243, 225);
  p.down(58);
  field('ORGANIZATION', 'Organization', LEFT, 468);
  p.down(58);
  field('EMAIL', 'Email', LEFT, 225);
  field('PHONE', 'Phone', LEFT + 243, 225);
  p.down(58);
  field('PROJECT START DATE', 'Project start date', LEFT, 225);
  p.down(76).text('SERVICES', LEFT, 7.5, { font: fonts.bold, color: GREY });
  p.down(8);
  for (const service of ['Concept and schematic design', 'Construction documents', 'Site visits during construction', 'Furniture and signage package']) {
    p.down(22);
    form.createCheckBox(service).addToPage(p.page, { x: LEFT, y: p.y - 3, width: 12, height: 12, borderWidth: 0.8, borderColor: rgb(0.45, 0.5, 0.55) });
    p.text(service, LEFT + 22, 10.5);
  }
  p.down(24).para('Fees are billed monthly against the agreed schedule. Either party may end this agreement with 30 days’ written notice; work completed up to that date will be invoiced.', { size: 9.5, lead: 14, color: GREY, width: 410 });
  p.down(84);
  p.page.drawLine({ start: { x: LEFT, y: p.y }, end: { x: LEFT + 260, y: p.y }, thickness: 0.7, color: INK });
  p.page.drawLine({ start: { x: LEFT + 300, y: p.y }, end: { x: RIGHT, y: p.y }, thickness: 0.7, color: INK });
  p.down(13);
  p.text('Client signature', LEFT, 8.5, { color: GREY });
  p.text('Date', LEFT + 300, 8.5, { color: GREY });
  fs.writeFileSync(file, await doc.save());
}

// ---- Driving the app -------------------------------------------------------------------------

async function open(files, { theme = 'light', zoom = '1.25' } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agility-shots-'));
  const app = await electron.launch({
    args: [ROOT, `--user-data-dir=${path.join(tmp, 'profile')}`, ...files],
    colorScheme: null, // let the app's own theme setting decide
    env: { ...process.env, AGILITY_TEST_DIR: tmp, AGILITY_TEST_OPEN: '', AGILITY_RESTORE: 'discard' },
  });
  const pages = () => app.context().pages();
  let page;
  let strip;
  for (let n = 0; n < 80; n++) {
    strip = pages().find((p) => p.url().includes('tabs.html'));
    // The active tab is the last file opened.
    const docs = [];
    for (const p of pages().filter((x) => x.url().includes('index.html'))) {
      if (await p.evaluate(() => !!window.agility?.state.pdf).catch(() => false)) docs.push(p);
    }
    if (docs.length === files.length) {
      for (const p of docs) if (await p.evaluate((name) => window.agility.state.fileName === name, path.basename(files[files.length - 1]))) page = p;
      break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!page || !strip) throw new Error('Agility did not open the sample documents');
  await page.evaluate(({ theme }) => window.api.setPrefs({ theme, authorName: 'Maya Chen' }), { theme });
  await app.evaluate(({ BaseWindow }, [w, h]) => BaseWindow.getAllWindows()[0].setContentSize(w, h), [WIDTH + 12, HEIGHT + 12]);
  // The window only has to be at least this big; the capture size is set below.
  await page.waitForTimeout(600);
  const actual = await page.evaluate(() => [innerWidth, innerHeight]);
  if (actual[0] < WIDTH || actual[1] < HEIGHT - 40) throw new Error(`The window is ${actual.join('×')}; it needs ${WIDTH}×${HEIGHT}. Use a larger display.`);
  // Render at exactly this size and 2×, whatever the display's own size and scale are.
  const stripHeight = Math.round(await strip.evaluate(() => innerHeight));
  const sessions = [];
  for (const p of [strip, page]) {
    const size = { width: WIDTH, height: p === strip ? stripHeight : HEIGHT - stripHeight };
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 2, mobile: false });
    sessions.push(cdp);
  }
  await page.evaluate((zoom) => {
    const z = document.querySelector('#zoom');
    z.value = zoom;
    z.dispatchEvent(new Event('change'));
  }, zoom);
  await settle(page);
  const capture = async (name) => {
    await page.waitForFunction(() => !document.querySelector('#toast').classList.contains('show'), null, { timeout: 15000 });
    await page.mouse.move(WIDTH - 40, 420); // off every control: no hover states or tooltips
    await settle(page);
    await page.waitForTimeout(500);
    const shots = [];
    for (const cdp of sessions) shots.push((await cdp.send('Page.captureScreenshot', { format: 'png' })).data);
    const png = await app.evaluate(({ nativeImage }, [a, b]) => {
      const A = nativeImage.createFromBuffer(Buffer.from(a, 'base64'));
      const B = nativeImage.createFromBuffer(Buffer.from(b, 'base64'));
      const sa = A.getSize();
      const sb = B.getSize();
      if (sa.width !== sb.width) throw new Error(`widths differ: ${sa.width} and ${sb.width}`);
      const out = Buffer.alloc(sa.width * (sa.height + sb.height) * 4);
      A.toBitmap().copy(out, 0);
      B.toBitmap().copy(out, sa.width * sa.height * 4);
      return nativeImage.createFromBitmap(out, { width: sa.width, height: sa.height + sb.height }).toPNG().toString('base64');
    }, shots);
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, name), Buffer.from(png, 'base64'));
    console.log(`Wrote ${path.join(OUT, name)}`);
  };
  return { app, page, capture, close: () => app.close().catch(() => {}) };
}

// Screen box of a phrase in the page's text layer.
const phraseBox = (page, phrase) => page.evaluate((phrase) => {
  for (const span of document.querySelectorAll('.textLayer span')) {
    const at = span.textContent.indexOf(phrase);
    if (at < 0 || !span.firstChild) continue;
    const range = document.createRange();
    range.setStart(span.firstChild, at);
    range.setEnd(span.firstChild, at + phrase.length);
    const r = range.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  }
  throw new Error(`"${phrase}" is not on screen`);
}, phrase);

const scrollTo = async (page, phrase, offset) => {
  const box = await phraseBox(page, phrase);
  await page.evaluate((dy) => (document.querySelector('#viewer').scrollTop += dy), box.y - offset);
  await settle(page);
};

// ---- Scenes -------------------------------------------------------------------------------

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agility-samples-'));
const PROPOSAL = path.join(dir, 'Riverside Library Proposal.pdf');
const AGREEMENT = path.join(dir, 'Services Agreement.pdf');
await proposal(PROPOSAL);
await agreement(AGREEMENT);

// 1. Editing a paragraph of the document's own text.
{
  const s = await open([AGREEMENT, PROPOSAL]);
  const { page } = s;
  await page.click('button[data-tool="edittext"]');
  const end = await phraseBox(page, 'booked online.');
  await page.mouse.click(end.x + end.width - 2, end.y + end.height / 2);
  await page.waitForFunction(() => document.activeElement?.isContentEditable);
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' Every reading table will get natural light.');
  await s.capture('1 Edit text.png');
  await s.close();
}

// 2. A highlight with a threaded comment, and a sticky note.
{
  const s = await open([AGREEMENT, PROPOSAL]);
  const { page } = s;
  await page.click('[data-action="toggle-comments"]');
  await settle(page);
  await scrollTo(page, '2. Goals', 250);
  const mark = await phraseBox(page, 'a new roof, heat pumps and daylighting');
  await drag(page, { x: mark.x + 1, y: mark.y + mark.height / 2 }, { x: mark.x + mark.width - 1, y: mark.y + mark.height / 2 });
  await page.click('#sel-popup [data-sel="comment"]');
  const first = page.locator('#comment-list .comment').first();
  await first.locator('textarea').fill('Can we confirm this with the energy consultant?');
  await page.evaluate(() => (window.agility.state.userName = 'Daniel Ortiz'));
  await first.locator('.reply-input').fill('Yes, it’s from their March energy model. I’ll attach it.');
  await first.locator('.reply-input').press('Enter');
  await page.evaluate(() => (window.agility.state.userName = 'Maya Chen'));
  await page.click('button[data-tool="note"]');
  const heading = await phraseBox(page, '3. Visits per month');
  await page.mouse.click(heading.x + heading.width + 28, heading.y + heading.height / 2);
  await page.locator('#comment-list .comment textarea').last().fill('Add the 2026 figure once the annual report is out.');
  await page.locator('#comment-list .comment textarea').last().blur();
  await page.keyboard.press('Escape');
  await scrollTo(page, '2. Goals', 205);
  await s.capture('2 Comments.png');
  await s.close();
}

// 3. A filled form with a typed signature and a date.
{
  const s = await open([PROPOSAL, AGREEMENT]);
  const { page } = s;
  const values = { 'Client name': 'Daniel Ortiz', Title: 'Facilities Director', Organization: 'City of Riverside, Public Works', Email: 'd.ortiz@riverside.example', Phone: '(555) 014-2290', 'Project start date': 'April 5, 2027' };
  for (const [name, value] of Object.entries(values)) await page.locator(`.forms [data-field="${name}"]`).fill(value);
  for (const name of ['Concept and schematic design', 'Construction documents', 'Site visits during construction']) await page.locator(`.forms [data-field="${name}"]`).check();
  await scrollTo(page, 'EMAIL', 150);
  await page.click('button[data-tool="signature"]');
  await page.click('.modal .tab[data-tab="type"]');
  await page.fill('.modal .sig-name', 'Daniel Ortiz');
  await page.evaluate(() => [...document.querySelectorAll('.modal .sig-font')].find((b) => /Great Vibes/.test(b.style.fontFamily))?.click());
  await page.uncheck('.modal .sig-remember input');
  await page.locator('.modal button', { hasText: 'Use signature' }).click();
  const sign = await phraseBox(page, 'Client signature');
  await page.mouse.click(sign.x + 135, sign.y - 42);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.agility.actions['insert-date']());
  const date = await phraseBox(page, 'Date');
  await page.mouse.click(date.x + 12, date.y - 44);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await scrollTo(page, 'EMAIL', 172);
  await s.capture('3 Fill and sign.png');
  await s.close();
}

// 4. Dark mode.
{
  const s = await open([AGREEMENT, PROPOSAL], { theme: 'dark', zoom: '1' });
  const { page } = s;
  await page.evaluate(() => {
    const n = document.querySelector('#page-num');
    n.value = '2';
    n.dispatchEvent(new Event('change'));
  });
  await s.capture('4 Dark mode.png');
  await s.close();
}
