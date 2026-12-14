const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { MAZES } = require('../mazes.js');
const { finish } = require('./maze-routes.cjs');
const { assertLine } = require('./lcd.cjs');

const root = join(__dirname, '..');
const url = pathToFileURL(join(root, 'index.html')).href;
const lastKey = 'wayout.lastMazeId.v1';
const bestKey = 'wayout.bestSeconds.v1';
const names = ['经典', '花园', '十字路口', '回廊', '螺旋', '深渊'];
const status = page => page.locator('#status').textContent();
const screen = page => page.locator('#screen').getAttribute('aria-label');
const pixels = page => page.locator('#pixels').evaluate(canvas => canvas.toDataURL());
const button = (page, name) => page.getByRole('button', { name, exact: true });
const get = (page, key) => page.evaluate(key => localStorage.getItem(key), key);
const set = (page, key, value) => page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, value]);

async function preview(page, index, selecting = true) {
  const { name, difficulty } = MAZES[index];
  assert.equal(await screen(page), selecting ? '选择迷宫' : '最佳用时');
  assert.equal(await button(page, 'Start').count(), selecting ? 1 : 0);
  assert(await page.locator('#touch-pad').isHidden());
  await assertLine(page, 1, selecting ? 'Select maze' : 'Best time');
  await assertLine(page, 12, `0${index + 1}/06 Lv ${difficulty}`, 25);
  await assertLine(page, 23, name);
  assert.match(await status(page), new RegExp(`${names[index]}.*第 ${index + 1} 张.*共 6 张.*难度 ${difficulty}.*(暂无纪录|最佳用时)`));
}

// T03, T04 and T10. Navigation never commits a preview. Check the actual
// first-person image as well as the saved ID after abandoning and reloading.
async function keyboard(page) {
  const press = key => page.keyboard.press(key);
  const active = () => page.evaluate(() => document.activeElement.getAttribute('aria-label'));
  await page.goto(url);
  await press('ArrowDown');
  assert.deepEqual(await page.locator('#controls button').evaluateAll(keys => keys.map(key => key.title)),
    ['Select maze', 'Controls', 'Best time', 'Back', 'Select']);
  await press('Enter');
  await preview(page, 0);
  await page.keyboard.down('ArrowLeft');
  await page.keyboard.down('ArrowLeft');
  await page.keyboard.up('ArrowLeft');
  await preview(page, 5);
  assert.equal(await active(), '选择迷宫');
  await press('ArrowRight');
  await preview(page, 0);
  await press('Tab');
  for (const [key, label, index] of [['Enter', 'Previous maze', 5], ['Space', 'Previous maze', 4],
    ['Enter', 'Next maze', 5], ['Space', 'Next maze', 0]]) {
    if (await active() !== label) await press('Tab');
    await press(key);
    await preview(page, index);
    assert.equal(await active(), label);
    assert(await button(page, label).evaluate(el => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'));
  }
  await press('d');
  await press('6');
  await preview(page, 2);
  await press('Backspace');
  await press('ArrowUp');
  await press('Space');
  await preview(page, 0, false);
  await press('4');
  await press('a');
  await preview(page, 4, false);
  await press('Enter');
  assert.equal(await screen(page), '游戏选项');
  await press('Escape');
  assert.equal(await get(page, lastKey), null);
  await press('Enter');
  assert.match(await status(page), /经典/);
  const classic = await pixels(page);
  const abandon = async () => {
    await press('Escape');
    await press('ArrowUp');
    await press('Enter');
    assert.equal(await screen(page), 'Wayout 标题画面');
  };
  await abandon();
  await press('o');
  await press('Enter');
  await press('d');
  await page.keyboard.down('d');
  await press('Space');
  const crossroads = await pixels(page);
  await page.keyboard.down('d');
  await page.keyboard.up('d');
  assert.equal(await pixels(page), crossroads, 'A held browse key must not turn the player');
  assert.notEqual(crossroads, classic);
  assert.equal(await get(page, lastKey), 'crossroads');
  for (const reload of [false, true]) {
    await press('ArrowUp');
    assert.notEqual(await pixels(page), crossroads);
    if (reload) await page.reload();
    else await abandon();
    assert.equal(await screen(page), 'Wayout 标题画面');
    await press('Enter');
    assert.match(await status(page), /十字路口/);
    assert.equal(await pixels(page), crossroads);
  }
  assert.equal(await get(page, bestKey + '.crossroads'), null);
  await set(page, lastKey, 'unknown');
  await page.reload();
  await press('Enter');
  assert.equal(await pixels(page), classic);
}

// T10. The same hotspots work with real mouse and touch events.
async function pointer(page, mobile) {
  const activate = name => mobile ? button(page, name).tap() : button(page, name).click();
  await page.goto(url);
  await activate('Options');
  await activate('Select maze');
  const zones = await page.locator('#screen').evaluate(screen => {
    const lcd = screen.getBoundingClientRect();
    return [...screen.querySelectorAll('button')].map(key => {
      const { x, y, width, height } = key.getBoundingClientRect();
      return [key.title, Math.round((x - lcd.x) * 101 / lcd.width), Math.round((y - lcd.y) * 54 / lcd.height),
        Math.round(width * 101 / lcd.width), Math.round(height * 54 / lcd.height)];
    });
  });
  assert.deepEqual(zones.slice(0, 2), [['Previous maze', 0, 10, 24, 33], ['Next maze', 77, 10, 24, 33]]);
  assert(zones.slice(2).every(([, , y, , h]) => y === 43 && h === 11));
  await activate('Previous maze');
  await preview(page, 5);
  await activate('Next maze');
  await activate('Next maze');
  await preview(page, 1);
  await activate('Start');
  assert.match(await status(page), /花园/);
  await page.keyboard.press('Escape');
  await activate('End game');
  await activate('Options');
  await activate('Best time');
  await preview(page, 1, false);
  await activate('Next maze');
  await preview(page, 2, false);
  await activate('Back');
  await activate('Back');
  await activate('Start');
  assert.match(await status(page), /花园/);
}

// T08. A denied read must not prevent a write. A denied write must not
// discard the choice or best time until the page is reloaded.
async function deniedStorage(page, mode) {
  await page.addInitScript(mode => {
    const deny = () => { throw new DOMException('Storage unavailable', 'SecurityError'); };
    if (mode === 'disabled') Object.defineProperty(window, 'localStorage', { get: deny });
    else Storage.prototype[mode] = deny;
  }, mode);
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto(url);
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  const press = key => page.keyboard.press(key);
  for (const key of ['o', 'Enter', 'ArrowRight', 'Enter']) await press(key);
  await page.clock.runFor(4350);
  await finish(page, MAZES[1]);
  await assertLine(page, 23, '4 sec');
  await assertLine(page, 34, 'New best!');
  assert.match(await status(page), /花园.*用时 4 秒.*新纪录.*Menu.*Next/);
  if (mode !== 'disabled') {
    assert.equal(await page.evaluate(key => localStorage[key], bestKey + '.garden'), mode === 'getItem' ? '4' : undefined);
  }
  for (const key of ['Backspace', 'o', 'ArrowUp', 'Enter']) await press(key);
  await preview(page, 1, false);
  await assertLine(page, 34, 'Best 4 sec');
  for (const key of ['Escape', 'Escape', 'Enter']) await press(key);
  assert.match(await status(page), /花园/);
  await page.reload();
  await press('o');
  await press('Enter');
  await preview(page, 0);
  await press('d');
  await assertLine(page, 34, 'No record yet');
}

async function scoreText(page) {
  await page.goto(url);
  for (const raw of ['', '0', '-1', '2.5', '1.0', '4s', ' 42', '2e3', '0x30', '9007199254740992',
    '86', '23456789023', String(Number.MAX_SAFE_INTEGER)]) {
    await set(page, bestKey, raw);
    await page.reload();
    for (const key of ['o', 'ArrowUp', 'Enter']) await page.keyboard.press(key);
    const expected = raw === '86' ? 'Best 86 sec' : raw === '23456789023' ? raw + ' sec'
      : raw === String(Number.MAX_SAFE_INTEGER) ? raw : 'No record yet';
    await assertLine(page, 34, expected, 2);
    if (expected === 'No record yet') assert.match(await status(page), /暂无纪录/);
    else assert((await status(page)).includes(raw));
    assert.equal(await get(page, bestKey), raw);
  }
}

// T01. Supply a corrupted release file, without changing the real catalog.
async function badMap(page) {
  const source = readFileSync(join(root, 'mazes.js'), 'utf8');
  const damaged = source.replace(MAZES[1].walls[0], '8' + MAZES[1].walls[0].slice(1));
  assert.notEqual(damaged, source);
  await page.route('https://wayout.test/**', route => {
    const file = new URL(route.request().url()).pathname.slice(1);
    if (file === 'mazes.js') return route.fulfill({ contentType: 'text/javascript', body: damaged });
    if (['index.html', 'style.css', 'lcd.js', 'game.js'].includes(file)) return route.fulfill({ path: join(root, file) });
    return route.abort();
  });
  await page.goto('https://wayout.test/index.html');
  await set(page, lastKey, 'garden');
  await page.reload();
  await page.keyboard.press('Enter');
  assert.equal(await screen(page), '选择迷宫');
  await assertLine(page, 23, 'Map error');
  assert.match(await status(page), /花园.*地图错误/);
  assert(await button(page, 'Start').isDisabled());
  await page.keyboard.press('Space');
  assert.equal(await screen(page), '选择迷宫');
  await page.keyboard.press('ArrowRight');
  await preview(page, 2);
  await page.keyboard.press('Enter');
  assert.match(await status(page), /十字路口/);
}

(async () => {
  const browser = await chromium.launch();
  async function check(test, mobile = false) {
    const page = await browser.newPage({ isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce',
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(3000);
    await test(page, mobile);
    assert.deepEqual(errors, []);
    await page.close();
  }
  try {
    await check(badMap);
    await check(keyboard);
    await check(pointer);
    await check(pointer, true);
    await check(scoreText);
    for (const mode of ['getItem', 'setItem', 'disabled']) await check(page => deniedStorage(page, mode));
    console.log('Passed map error recovery, browsing, focus, restart, LCD and storage checks.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
