// With Playwright and its Chromium installed, run: node tests/mobile-controls.cjs
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { join } = require('node:path');
const { chromium } = require('playwright');

const url = pathToFileURL(join(__dirname, '..', 'index.html')).href;
const buttons = '#touch-pad button[data-action]';
const key = action => `${buttons}[data-action="${action}"]`;
const visibleKeys = page => page.locator(buttons + ':visible').count();
const pixels = page => page.locator('#pixels').evaluate(canvas => canvas.toDataURL());

async function checkLayout(page, cdp, width, height, top, bottom, left, right) {
  await page.setViewportSize({ width, height });
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, bottom, left, right } });
  const size = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
  assert.deepEqual(size, [width, height], 'Game must fit without scrolling');
  assert.equal(await visibleKeys(page), 6);
  const lcd = await page.locator('.lcd').boundingBox();
  assert(Math.abs(lcd.width / lcd.height - 107 / 64) < 0.003);
  const boxes = { lcd };
  for (const action of ['up', 'down', 'left', 'right', 'map', 'pause']) {
    const box = await page.locator(key(action)).boundingBox();
    assert(box.width >= 44 && box.height >= 44, `${action} is too small`);
    for (const [name, other] of Object.entries(boxes)) {
      assert(box.x >= other.x + other.width || box.x + box.width <= other.x ||
        box.y >= other.y + other.height || box.y + box.height <= other.y, `${action} overlaps ${name}`);
    }
    boxes[action] = box;
    if (width < height) assert(box.y >= lcd.y + lcd.height);
    else if (['up', 'down', 'map'].includes(action)) assert(box.x + box.width <= lcd.x);
    else assert(box.x >= lcd.x + lcd.width);
  }
  for (const [name, box] of Object.entries(boxes)) {
    assert(box.x >= left - 0.5 && box.y >= top - 0.5 && box.x + box.width <= width - right + 0.5 &&
      box.y + box.height <= height - bottom + 0.5, `${name} exceeds safe area on ${width}×${height}`);
  }
}

async function run(browser) {
  const errors = [];
  const page = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
  const desktop = await browser.newPage();
  for (const p of [page, desktop]) {
    p.on('pageerror', error => errors.push(error.message));
    p.setDefaultTimeout(3000);
  }
  await desktop.goto(url);
  await desktop.keyboard.press('Enter');
  assert.equal(await visibleKeys(desktop), 0);
  await desktop.click('.hit[aria-label="Turn left"]');
  assert.match(await desktop.locator('#status').textContent(), /面向东北偏东/);

  const cdp = await page.context().newCDPSession(page);
  const state = () => page.locator('#screen').getAttribute('aria-label');
  const status = () => page.locator('#status').textContent();
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  async function center(selector) {
    const box = await page.locator(selector).boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto(url);
  assert.equal(await visibleKeys(page), 0);
  await page.tap('.hit[aria-label="Start"]');
  const pad = page.locator('#touch-pad');
  for (const name of ['地图', '暂停', '前进', '后退', '左转', '右转']) {
    assert(await pad.getByRole('button', { name, exact: true }).isVisible(), name);
  }
  const legendVisible = label => pad.locator(`[data-label="${label}"]`).isVisible();
  assert(await legendVisible('Map') && await legendVisible('Pause'));
  assert(!await legendVisible('Back'));
  for (const viewport of [[320,568,20,0,0,0], [390,844,47,34,0,0], [568,320,0,21,24,0], [844,390,0,21,47,47]]) {
    await checkLayout(page, cdp, ...viewport);
  }

  // Advance animation frames and repeat timers deterministically between real touch events.
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  const tick = ms => page.clock.runFor(ms);
  async function press(action, duration = 50, end = 'touchEnd') {
    await touch('touchStart', await center(key(action)));
    await tick(duration);
    await touch(end);
    await tick(360);
  }
  const initial = await pixels(page);
  await press('up');
  const step = await pixels(page);
  assert.notEqual(step, initial);
  await press('down');
  assert.equal(await pixels(page), initial);
  await press('up', 270, 'touchCancel');
  await tick(700);
  assert.equal(await pixels(page), step);
  await press('down');
  // Moving by a full tile, then turning a right angle, must also work at tap speed.
  async function tapFour(action) {
    for (let i = 0; i < 4; i++) {
      await touch('touchStart', await center(key(action)));
      await tick(50);
      await touch('touchEnd');
      await tick(60);
    }
    await tick(1050);
  }
  await tapFour('up');
  await tapFour('right');
  assert.match(await status(), /第 6 列，面向南。/);
  await tapFour('left');
  await tapFour('down');
  assert.equal(await pixels(page), initial);
  await press('up', 3000);
  assert.match(await status(), /前方是墙/);
  await press('right', 1200);
  assert.match(await status(), /面向东南偏东/);
  for (let i = 0; i < 3; i++) await press('right');
  assert.match(await status(), /第 7 列，面向南。/);
  const corner = await pixels(page);
  await press('map');
  assert.match(await state(), /俯视地图/);
  assert.equal(await visibleKeys(page), 1);
  assert(await pad.getByRole('button', { name: '返回' }).isVisible());
  assert(await legendVisible('Back') && !await legendVisible('Map'));
  await press('map');
  assert(await legendVisible('Map'));
  assert.equal(await pixels(page), corner);
  await press('pause');
  assert.equal(await state(), '暂停菜单');
  assert.equal(await visibleKeys(page), 0);
  await page.tap('.hit[aria-label="Resume"]');
  assert.equal(await pixels(page), corner);
  const screen = await center('#screen');
  await touch('touchStart', screen);
  await touch('touchMove', { x: screen.x - 70, y: screen.y });
  await touch('touchEnd');
  await tick(700);
  assert.match(await status(), /面向东南偏南/);
  await touch('touchStart', screen);
  await tick(600);
  await touch('touchEnd');
  assert.equal(await state(), '暂停菜单');

  await page.tap('.hit[aria-label="End game"]');
  assert.equal(await visibleKeys(page), 0);
  await page.tap('.hit[aria-label="Start"]');
  // A thumb resting on the LCD should not trigger pause after another takes over.
  const rest = { ...screen, id: 1 };
  await touch('touchStart', rest);
  await touch('touchStart', rest, { ...await center(key('right')), id: 2 });
  await tick(800);
  await touch('touchEnd');
  assert.equal(await state(), '第一人称迷宫');
  assert.match(await status(), /面向东南偏东/);
  await press('left');
  assert.equal(await pixels(page), initial);
  await touch('touchStart', await center(key('up')));
  await tick(100);
  await page.setViewportSize({ width: 390, height: 844 });
  await tick(900);
  await touch('touchEnd');
  assert.equal(await pixels(page), step, 'Rotation must stop a held key');
  await press('down');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await press('up', 450); // Immediate first step, then one repeat at 350 ms.
  assert.match(await status(), /第 6 列/);
  await press('down', 450);
  assert.equal(await pixels(page), initial);
  const up = { ...await center(key('up')), id: 1 };
  await touch('touchStart', up);
  await touch('touchMove', { ...await center('#screen'), id: 1 });
  await tick(850);
  await touch('touchEnd');
  assert.equal(await pixels(page), step, 'Sliding off the button must cancel repeat');
  await touch('touchStart', up);
  await touch('touchStart', up, { ...await center(key('right')), id: 2 });
  await tick(750);
  await touch('touchEnd');
  assert.match(await status(), /第 6 列，面向东南偏东/, 'The other thumb should take over');

  // Move to the exit with reduced motion, then use a real touch for the
  // winning step. The finger lifts where the results screen is now visible.
  await page.keyboard.press('Escape');
  await page.tap('.hit[aria-label="End game"]');
  await page.tap('.hit[aria-label="Start"]');
  await page.evaluate(() => {
    const tap = action => document.querySelector('#touch-pad [data-action="' + action + '"]').click();
    const route = 'WWWWSSSSSSSSSSSSSSEEEEEENNNNESENNENWNNESEN';
    let facing = 1;
    for (let i = 0; i < route.length; i++) {
      const target = 'NESW'.indexOf(route[i]);
      while (facing !== target) {
        for (let j = 0; j < 4; j++) tap('right');
        facing = (facing + 1) % 4;
      }
      const steps = i === route.length - 1 ? 2 : 4;
      for (let j = 0; j < steps; j++) tap('up');
    }
  });
  await press('up');
  assert.equal(await state(), '通关成绩');
  assert.equal(await visibleKeys(page), 0);
  await page.tap('.hit[aria-label="Return to title"]');
  assert.equal(await state(), 'Wayout 标题画面');
  assert.deepEqual(errors, []);
  console.log('Passed desktop, mobile layout, touch controls, gestures and reduced motion.');
}

(async () => {
  const browser = await chromium.launch();
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
