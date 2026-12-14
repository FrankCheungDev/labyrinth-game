const assert = require('node:assert/strict');
const { copyFileSync, mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { MAZES } = require('../mazes.js');
const { assertLine } = require('./lcd.cjs');

const names = ['经典', '花园', '十字路口', '回廊', '螺旋', '深渊'];
const state = page => page.locator('#screen').getAttribute('aria-label');
const status = page => page.locator('#status').textContent();
const button = (page, name) => page.getByRole('button', { name, exact: true });

// Find the routes independently of the game's validator. Keep equal-length
// arrivals so the two paths through Loops both reach the exit.
function shortestRoutes({ start, exit, walls }) {
  const queue = [{ x: Math.floor(start.x), y: Math.floor(start.y), route: '' }];
  const distances = walls.map(row => Array(row.length).fill(Infinity));
  distances[queue[0].y][queue[0].x] = 0;
  const routes = [];
  for (const { x, y, route } of queue) {
    if (x === exit.x && y === exit.y) routes.push(route);
    const mask = parseInt(walls[y][x], 16);
    for (const [side, dx, dy] of [[0,0,-1], [1,1,0], [2,0,1], [3,-1,0]]) {
      if (mask & (1 << side) || distances[y + dy][x + dx] < route.length + 1) continue;
      distances[y + dy][x + dx] = route.length + 1;
      queue.push({ x: x + dx, y: y + dy, route: route + 'NESW'[side] });
    }
  }
  return routes;
}

// Use the LCD buttons for each turn and quarter-step. Check the announced
// position throughout, stopping one whole cell south of the door.
async function walkToDoor(page, maze, route = shortestRoutes(maze)[0]) {
  assert.equal(route.at(-1), 'N');
  await page.evaluate(({ start, route }) => {
    const tap = name => document.querySelector(`#controls [aria-label="${name}"]`).click();
    const status = document.querySelector('#status');
    let { x, y, dir } = start;
    let facing = (dir / 4 + 1) % 4;
    for (let i = 0; i < route.length; i++) {
      const target = 'NESW'.indexOf(route[i]);
      while (facing !== target) {
        const left = (facing + 3) % 4 === target;
        for (let j = 0; j < 4; j++) tap(left ? 'Turn left' : 'Turn right');
        facing = (facing + (left ? 3 : 1)) % 4;
      }
      if (i === route.length - 1) break;
      for (let j = 0; j < 4; j++) {
        tap('Forward');
        x += [0, 1, 0, -1][target] / 4;
        y += [-1, 0, 1, 0][target] / 4;
        const expected = `第 ${Math.floor(y) + 1} 行，第 ${Math.floor(x) + 1} 列，面向${'北东南西'[target]}。`;
        if (status.textContent !== expected) throw new Error(`Expected ${expected} got ${status.textContent}`);
      }
    }
  }, { start: maze.start, route });
}

async function enterDoor(page) {
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  assert.equal(await state(page), '第一人称迷宫');
  await page.keyboard.press('ArrowUp');
  assert.equal(await state(page), '通关成绩');
}

async function finish(page, maze) {
  await walkToDoor(page, maze);
  await enterDoor(page);
}

async function checkDoor(page, { exit }) {
  const dots = points => page.locator('#pixels').evaluate((canvas, points) => {
    const ctx = canvas.getContext('2d');
    return points.map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3] > 0);
  }, points);
  // Dark lintel, clear opening and a solid panel on either side.
  assert.deepEqual(await dots([[50,18], [50,27], [38,27], [62,27]]), [true,false,true,true]);
  await page.keyboard.press('m');
  const edge = Array.from({length: 7}, (_, i) => [14 + exit.x * 6 + i, 3 + exit.y * 3]);
  assert.deepEqual(await dots(edge), [true,true,false,false,false,true,true]);
  await page.keyboard.press('m');
}

async function holdToFinish(page, cdp) {
  const box = await page.locator('#touch-pad [data-action="up"]').boundingBox();
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await page.clock.runFor(500);
  assert.equal(await state(page), '第一人称迷宫');
  await page.clock.runFor(500);
  assert.equal(await state(page), '通关成绩');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.equal(await state(page), '通关成绩');
  const screen = await page.locator('#screen').boundingBox();
  await page.touchscreen.tap(screen.x + screen.width / 2, screen.y + screen.height / 2);
  assert.equal(await state(page), '通关成绩', 'Blank result space must be inert');
}

// T05, T09. Start every route from the chooser, including both Loops paths.
async function playRoutes(page, mobile) {
  const cdp = await page.context().newCDPSession(page);
  const activate = name => mobile ? button(page, name).tap() : button(page, name).click();
  let last = 0;
  for (const [index, maze] of MAZES.entries()) {
    const routes = shortestRoutes(maze);
    assert.equal(routes.length, maze.id === 'loops' ? 2 : 1);
    for (const route of routes) {
      await activate('Options');
      await activate('Select maze');
      if (index !== last) await activate('Next maze');
      await assertLine(page, 23, maze.name);
      await activate('Start');
      assert((await status(page)).includes(names[index]));
      last = index;
      await walkToDoor(page, maze, route);
      await checkDoor(page, maze);
      if (mobile) await holdToFinish(page, cdp);
      else await enterDoor(page);
      await assertLine(page, 1, 'Wayout!');
      await assertLine(page, 12, maze.name);
      await assertLine(page, 23, '1 sec');
      assert.match(await status(page), maze.id === 'abyss' ? /Menu.*Select/ : /Menu.*Next/);
      if (maze.id === 'garden') {
        await activate('Next');
        await page.clock.runFor(800); // A stale held key must not move the next player.
        last = index + 1;
        assert.equal(await state(page), '第一人称迷宫');
        assert((await status(page)).includes(names[last]));
        await page.keyboard.press('Escape');
        await activate('End game');
      } else if (maze.id === 'abyss') {
        await activate('Select');
        assert.equal(await state(page), '选择迷宫');
        await assertLine(page, 23, 'Abyss');
        await activate('Back');
        await activate('Back');
      } else if (!mobile && maze.id === 'classic') {
        await page.keyboard.press('Tab');
        assert(await button(page, 'Menu').evaluate(el => el === document.activeElement));
        await page.keyboard.press('Enter');
      } else await activate('Menu');
      assert.equal(await state(page), 'Wayout 标题画面');
    }
  }
}

async function checkResult(page, seconds, isBest) {
  assert((await status(page)).includes(`用时 ${seconds} 秒`));
  assert.equal((await status(page)).includes('新纪录'), isBest);
  await assertLine(page, 23, `${seconds} sec`);
  await assertLine(page, 34, isBest ? 'New best!' : '');
}

// T06. Only the explicit clock steps below contribute time.
async function checkClock(page) {
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('wayout.bestSeconds.v1.garden', '1');
  });
  await page.reload();
  const press = key => page.keyboard.press(key);
  await press('Enter');
  await page.clock.runFor(2000);
  await press('m');
  await page.clock.runFor(3000);
  await press('m');
  await press('Escape');
  await page.clock.runFor(8000);
  await press('Enter');
  await page.clock.runFor(1800);
  await finish(page, MAZES[0]);
  await checkResult(page, 6, true);
  await page.clock.runFor(30000);
  await press('Enter');
  await page.clock.runFor(2400);
  await finish(page, MAZES[1]);
  await checkResult(page, 2, false);
  await press('Space');
  assert((await status(page)).includes('十字路口'));
  await press('m');
  // Playwright keeps tabs visible in headless Chromium. Deliver the browser
  // visibility events without invoking the game's pause handler directly.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await state(page), '暂停菜单');
}

// T02, T07. Exercise Classic's original collision and save, then play Garden
// four times, including a tie and a slower result.
async function checkRecords(page) {
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('wayout.bestSeconds.v1', '86');
  });
  await page.reload();
  const press = key => page.keyboard.press(key);
  const click = name => button(page, name).click();
  await click('Options');
  await click('Select maze');
  await click('Next maze');
  await assertLine(page, 34, 'No record yet');
  await click('Back');
  await click('Back');
  await press('Enter');
  assert((await status(page)).includes('经典'));
  for (let i = 0; i < 9; i++) {
    await press('ArrowUp');
    assert.match(await status(page), /面向东。/);
  }
  await press('ArrowUp');
  assert.match(await status(page), /前方是墙/);
  for (let i = 0; i < 4; i++) await press('ArrowRight');
  assert.match(await status(page), /第 7 列，面向南。/);
  await press('Escape');
  await click('End game');
  await click('Options');
  await click('Select maze');
  await click('Next maze');
  for (const [seconds, best, isBest] of [[68,68,true], [68,68,false], [67,67,true], [90,67,false]]) {
    await click('Start');
    assert((await status(page)).includes('花园'));
    await page.clock.runFor(seconds * 1000);
    await finish(page, MAZES[1]);
    await checkResult(page, seconds, isBest);
    const scores = await page.evaluate(() => ['wayout.bestSeconds.v1', 'wayout.bestSeconds.v1.garden']
      .map(key => localStorage.getItem(key)));
    assert.deepEqual(scores, ['86', String(best)]);
    await click('Menu');
    await click('Options');
    await click('Best time');
    await assertLine(page, 34, `Best ${best} sec`);
    await press('ArrowLeft');
    await assertLine(page, 34, 'Best 86 sec');
    await press('Escape');
    await press('Escape');
  }
}

// T12. Isolate exactly the five release files, disallow unexpected requests,
// and repeat the playthroughs offline on touch and over HTTP on desktop.
const files = ['index.html', 'style.css', 'lcd.js', 'mazes.js', 'game.js'];
async function run(browser, url, offline) {
  const page = await browser.newPage({
    offline, reducedMotion: 'reduce', isMobile: offline, hasTouch: offline,
    viewport: offline ? { width: 390, height: 844 } : { width: 1280, height: 720 }
  });
  page.setDefaultTimeout(3000);
  const errors = [], requests = new Set();
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => requests.add(request.url()));
  page.on('requestfailed', request => errors.push(request.url()));
  page.on('response', response => { if (!response.ok()) errors.push(response.url()); });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto(url);
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  await playRoutes(page, offline);
  if (!offline) {
    await checkRecords(page);
    await checkClock(page);
  }
  assert.deepEqual(requests, new Set(files.map(file => new URL(file, url).href)));
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`Passed 7 routes on ${offline ? 'offline file (touch)' : 'static HTTP (desktop), timing and records'}.`);
}

async function main() {
  const browser = await chromium.launch();
  const root = mkdtempSync(join(tmpdir(), 'wayout-'));
  const server = createServer((req, res) => {
    const file = req.url.slice(1);
    if (!files.includes(file)) return res.writeHead(404).end();
    const mime = { html: 'text/html', css: 'text/css', js: 'text/javascript' };
    res.setHeader('Content-Type', mime[file.split('.').pop()] + '; charset=utf-8');
    res.end(readFileSync(join(root, file)));
  });
  try {
    for (const file of files) copyFileSync(join(__dirname, '..', file), join(root, file));
    await run(browser, pathToFileURL(join(root, 'index.html')).href, true);
    await new Promise((resolve, reject) => server.on('error', reject).listen(0, '127.0.0.1', resolve));
    await run(browser, `http://127.0.0.1:${server.address().port}/index.html`, false);
  } finally {
    server.close();
    await browser.close();
    rmSync(root, { recursive: true, force: true });
  }
}

module.exports = { finish, walkToDoor };
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
