(() => {
  'use strict';
  // One hex digit per cell. Bits 0..3 are its north, east, south and west walls.
  // The wall runs are traced from the overhead view in the recording.
  const maze = [
    '951155395153', 'a96c53ac783e', 'aa9552a93ac3', 'aac53eeaaaba',
    'aed54112c02a', 'abd17aeebeea', '8294543b83be', 'ae817b82ac6b',
    'abac7c2ac3d2', 'aac53bee943a', 'a857ea93abea', '8697baac6a96',
    '87c3aaabbaab', 'a9546a846c2a', '845110011102', 'c57eeeeeeeee'
  ].map(row => [...row].map(mask => parseInt(mask, 16)));
  // Clockwise from east. Keep an integer heading so four turns line up exactly.
  const bearings = [
    '东', '东南偏东', '东南', '东南偏南', '南', '西南偏南', '西南', '西南偏西',
    '西', '西北偏西', '西北', '西北偏北', '北', '东北偏北', '东北', '东北偏东'
  ];
  const turnAngle = 2 * Math.PI / bearings.length;
  const stepSize = 0.25;
  const turnMs = 300;
  const walkMs = 240;
  const exit = {x: 10, y: 6, side: 0};
  const screen = document.querySelector('#screen');
  const controls = document.querySelector('#controls');
  const touchPad = document.querySelector('#touch-pad');
  const mapLabel = touchPad.querySelector('[data-action="map"] span');
  const status = document.querySelector('#status');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const touchFirst = window.matchMedia('(pointer: coarse)').matches;
  const storageKey = 'wayout.bestSeconds.v1';
  let state = 'title';
  let menuIndex = 0;
  let helpPage = 0;
  let player;
  let view;
  let animation = null;
  let raf = 0;
  let mapTimer = 0;
  let markerVisible = true;
  let elapsed = 0;
  let runningSince = null;
  let result = 0;
  let gesture = null;
  let longPress = 0;
  let heldKey = null;
  let consumedClick = false;
  let best = null;
  try {
    const saved = Number(localStorage.getItem(storageKey));
    if (Number.isSafeInteger(saved) && saved > 0) best = saved;
  } catch { /* The game also works with browser storage disabled. */ }

  function announce(message) { status.textContent = message; }

  function clockSeconds() {
    return Math.max(1, Math.floor((elapsed + (runningSince === null ? 0 : performance.now() - runningSince)) / 1000));
  }

  function setState(next) {
    if ((state === 'play' || state === 'map') && next !== 'play' && next !== 'map' && runningSince !== null) {
      elapsed += performance.now() - runningSince;
      runningSince = null;
    }
    if ((next === 'play' || next === 'map') && runningSince === null) runningSince = performance.now();
    state = next;
    menuIndex = 0;
    clearInterval(mapTimer);
    markerVisible = true;
    clearTimeout(longPress);
    gesture = null;
    releaseKey();
    finishMotion();
    touchPad.parentElement.classList.toggle('with-pad', state === 'play' || state === 'map');
    touchPad.classList.toggle('map-open', state === 'map');
    mapLabel.textContent = state === 'map' ? '返回' : '地图';
    screen.focus({preventScroll: true});
    render();
    if (state === 'map' && !reducedMotion.matches) {
      mapTimer = setInterval(() => {
        markerVisible = !markerVisible;
        drawMap();
      }, 650);
    }
  }

  function snapCamera() {
    const angle = player.dir * turnAngle;
    view = {x: player.x - Math.sin(angle) * 0.025, y: player.y + Math.cos(angle) * 0.025, angle};
  }

  function finishMotion() {
    cancelAnimationFrame(raf);
    animation = null;
    if (player) snapCamera();
  }

  function start() {
    player = {x: 4.5, y: 0.5, dir: 0};
    elapsed = 0;
    runningSince = null;
    setState('play');
    announce(touchFirst
      ? '迷宫开始。按住前进或后退连续移动，点按转向。也可以滑动画面，轻点中央查看地图，长按画面暂停。'
      : '迷宫开始。方向键移动，M 查看地图，Esc 暂停。');
  }

  function win() {
    result = clockSeconds();
    if (best === null || result < best) {
      best = result;
      try { localStorage.setItem(storageKey, String(best)); } catch { /* Optional persistence. */ }
    }
    setState('result');
    announce('找到出口！用时 ' + result + ' 秒。按回车返回标题。');
  }

  function animate(from, angleChange) {
    snapCamera();
    if (reducedMotion.matches) { drawMaze(); return; }
    const target = view;
    const begin = performance.now();
    animation = {queue: []};
    const duration = angleChange ? turnMs : walkMs;
    function frame(now) {
      const t = Math.max(0, Math.min(1, (now - begin) / duration));
      const f = t * t * (3 - 2 * t);
      view = t === 1 ? target : {
        x: from.x + (target.x - from.x) * f,
        y: from.y + (target.y - from.y) * f,
        angle: from.angle + angleChange * f
      };
      drawMaze();
      if (t < 1) raf = requestAnimationFrame(frame);
      else {
        const queue = animation.queue;
        animation = null;
        if (queue.length) {
          move(queue.shift());
          if (animation) animation.queue = queue;
        }
      }
    }
    raf = requestAnimationFrame(frame);
  }

  // The player's footprint is wider than one step, so it can't skip a wall.
  // Check both ends of any grid edge it straddles, including at corners.
  function canStand(x, y) {
    const radius = 0.2;
    const left = Math.floor(x - radius), right = Math.floor(x + radius);
    const top = Math.floor(y - radius), bottom = Math.floor(y + radius);
    if (left < 0 || top < 0 || right >= maze[0].length || bottom >= maze.length) return false;
    if (left !== right && ((maze[top][left] | maze[bottom][left]) & 2)) return false;
    if (top !== bottom && ((maze[top][left] | maze[top][right]) & 4)) return false;
    return true;
  }

  function walk(distance) {
    const {x, y} = player;
    // Drop floating-point drift so reversing a diagonal step restores the same view.
    const nextX = Math.round((x + distance * Math.cos(view.angle)) * 1e9) / 1e9;
    const nextY = Math.round((y + distance * Math.sin(view.angle)) * 1e9) / 1e9;
    // Resolve each axis separately to allow sliding along walls.
    if (canStand(nextX, y)) player.x = nextX;
    if (canStand(player.x, nextY)) player.y = nextY;
    return player.x !== x || player.y !== y;
  }

  function move(action, padTap = false) {
    if (state !== 'play') return false;
    // Four deliberate taps can cover one tile or a right angle. Switching
    // direction replaces pending taps, and keyboard / swipes keep one slot.
    if (animation) {
      const queue = animation.queue;
      if (!padTap || queue[0] !== action) queue.length = 0;
      if (queue.length < 3) queue.push(action);
      return true;
    }
    const from = view;
    if (action === 'left' || action === 'right') {
      const turn = action === 'right' ? 1 : -1;
      player.dir = (player.dir + turn + bearings.length) % bearings.length;
      animate(from, turn * turnAngle);
    } else {
      if (!walk(action === 'up' ? stepSize : -stepSize)) {
        announce(action === 'up' ? '前方是墙。' : '后方是墙。');
        return false;
      }
      if (Math.floor(player.x) === exit.x && Math.floor(player.y) === exit.y) { win(); return false; }
      animate(from, 0);
    }
    announce('第 ' + (Math.floor(player.y) + 1) + ' 行，第 ' + (Math.floor(player.x) + 1) + ' 列，面向' + bearings[player.dir] + '。');
    return true;
  }

  // Cast one ray per LCD column and stop at the first closed cell edge.
  function trace(rx, ry) {
    let x = Math.floor(view.x), y = Math.floor(view.y);
    const sx = rx < 0 ? -1 : 1, sy = ry < 0 ? -1 : 1;
    const stepX = rx === 0 ? Infinity : Math.abs(1 / rx);
    const stepY = ry === 0 ? Infinity : Math.abs(1 / ry);
    let nextX = (rx < 0 ? view.x - x : x + 1 - view.x) * stepX;
    let nextY = (ry < 0 ? view.y - y : y + 1 - view.y) * stepY;
    for (;;) {
      const crossX = nextX < nextY;
      const side = crossX ? (sx > 0 ? 1 : 3) : (sy > 0 ? 2 : 0);
      const depth = crossX ? nextX : nextY;
      if (maze[y][x] & (1 << side)) {
        const along = crossX ? view.y + depth * ry - y : view.x + depth * rx - x;
        return {depth, face: (y * maze[0].length + x) * 4 + side, along, goal: x === exit.x && y === exit.y && side === exit.side};
      }
      if (crossX) { x += sx; nextX += stepX; }
      else { y += sy; nextY += stepY; }
    }
  }

  function drawMaze() {
    lcd.clear();
    const dx = Math.cos(view.angle), dy = Math.sin(view.angle);
    let previous = null;
    for (let x = 0; x < 101; x++) {
      const lateral = (x - 50) / 50;
      const hit = trace(dx - dy * lateral, dy + dx * lateral);
      // Leave a visible ceiling and floor even when standing close to a wall.
      const depth = hit.depth < 0.75 ? (hit.depth + 0.75) / 2 : hit.depth;
      const half = Math.min(26, Math.round(13 / depth));
      // A one-dot gap separates adjoining wall panels.
      if (previous !== null && previous !== hit.face) {
        previous = hit.face;
        continue;
      }
      previous = hit.face;
      const top = 27 - half, bottom = 27 + half;
      if (hit.goal && hit.along > 0.22 && hit.along < 0.78) {
        lcd.rect(x, top, 1, Math.max(1, Math.round((bottom - top) * 0.15)));
      } else {
        lcd.rect(x, top, 1, bottom - top);
      }
    }
  }

  // Four hand-pixelled arrows per quadrant, starting at east.
  const markers = [
    ['..#..','..##.','#####','..##.','..#..'],
    ['...#.','##.#.','.####','..###','..#..'],
    ['#....','.#..#','..###','..###','.####'],
    ['.#...','.##..','..###','####.','..##.']
  ];
  for (let i = 4; i < bearings.length; i++) {
    const prev = markers[i - 4];
    markers.push(prev.map((_, x) => prev.map(row => row[x]).reverse().join('')));
  }

  function drawMap() {
    const cellW = 6, cellH = 3, x0 = 14, y0 = 3;
    lcd.rect(0, 0, 101, 54);
    lcd.rect(x0 - 1, y0 - 1, maze[0].length * cellW + 3, maze.length * cellH + 3, false);
    maze.forEach((row, y) => row.forEach((wall, x) => {
      const px = x0 + x * cellW, py = y0 + y * cellH;
      if (wall & 1) lcd.rect(px, py, cellW + 1, 1);
      if (wall & 8) lcd.rect(px, py, 1, cellH + 1);
      if (x === row.length - 1) lcd.rect(px + cellW, py, 1, cellH + 1);
      if (y === maze.length - 1) lcd.rect(px, py + cellH, cellW + 1, 1);
    }));
    const ex = x0 + exit.x * cellW, ey = y0 + exit.y * cellH;
    lcd.rect(ex + 2, ey, 3, 1, false);
    lcd.rect(ex + 2, ey + 1, 1, 1);
    lcd.rect(ex + 4, ey + 1, 1, 1);
    if (markerVisible) {
      const mx = x0 + Math.round(player.x * cellW) - 2;
      const my = y0 + Math.floor(player.y * cellH) - 2;
      lcd.rect(mx - 1, my - 1, 7, 7, false);
      lcd.sprite(mx, my, markers[player.dir]);
    }
    ['W','A','Y','O','U','T'].forEach((ch, i) => lcd.text(4, 1 + i * 9, ch, false));
    lcd.text(92, 7, 'M', false);
    lcd.text(92, 23, 'A', false);
    lcd.text(92, 39, 'P', false);
  }

  function button(label, x, y, w, h, action, soft = true) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = soft ? 'hit soft' : 'hit';
    el.setAttribute('aria-label', label);
    el.title = label;
    Object.assign(el.style, {
      left: (100 * x / 101) + '%', top: (100 * y / 54) + '%',
      width: (100 * w / 101) + '%', height: (100 * h / 54) + '%'
    });
    el.addEventListener('click', action);
    controls.appendChild(el);
  }

  function softKey(label, right, action) {
    const w = Math.max(23, lcd.width(label) + 6);
    const x = right ? 101 - w : 0;
    lcd.rect(x, 44, w, 10);
    lcd.text(x + Math.floor((w - lcd.width(label)) / 2), 45, label, false);
    button(label, x, 43, w, 11, action);
  }

  function menuItems() {
    return state === 'pause'
      ? [['Resume', () => setState('play')], ['Map', () => setState('map')], ['End game', () => setState('title')]]
      : [['Controls', () => { helpPage = 0; setState('help'); }], ['Best time', () => setState('best')]];
  }

  function drawMenu() {
    lcd.text(2, 1, state === 'pause' ? 'Paused' : 'Options');
    lcd.rect(0, 9, 101, 1);
    menuItems().forEach(([label, action], i) => {
      const y = 11 + i * 10;
      if (i === menuIndex) lcd.rect(0, y, 101, 10);
      lcd.text(4, y + 1, label, i !== menuIndex);
      button(label, 0, y, 101, 10, action);
    });
    softKey('Back', false, back);
    softKey('Select', true, confirm);
  }

  const keyHelp = ['Arrows / WASD', '↑ ↓  Walk', '← →  Turn', 'M Map  Esc Pause'];
  const touchHelp = ['↑ ↓  Swipe to walk', '← →  Swipe to turn', 'Tap middle for map', 'Hold to pause'];
  const helpPages = [
    ...(touchFirst ? [['Touch buttons', 'Hold ↑ ↓ to walk', 'Tap ← → to turn', 'Map / Pause keys']] : []),
    touchFirst ? touchHelp : keyHelp,
    touchFirst ? keyHelp : touchHelp,
    ['Find the exit', 'You are the arrow', 'on the map. Find', 'the marked door.']
  ];
  function drawHelp() {
    helpPages[helpPage].forEach((line, i) => lcd.text(2, i * 10 + 1, line));
    softKey('Back', false, back);
    softKey(helpPage === helpPages.length - 1 ? 'Done' : 'Next', true, confirm);
  }

  function render() {
    lcd.clear();
    controls.replaceChildren();
    screen.setAttribute('aria-label', {title:'Wayout 标题画面', play:'第一人称迷宫', map:'俯视地图，点击返回迷宫', pause:'暂停菜单', options:'游戏选项', help:'操作说明', result:'通关成绩', best:'最佳用时'}[state]);
    if (state === 'title') {
      lcd.title();
      button('Options', 0, 40, 43, 14, () => setState('options'));
      button('Start', 68, 40, 33, 14, start);
      button('Open options', 87, 32, 13, 8, () => setState('options'));
    } else if (state === 'play') {
      drawMaze();
      button('Turn left', 0, 0, 26, 54, () => move('left'), false);
      button('Turn right', 75, 0, 26, 54, () => move('right'), false);
      button('Forward', 26, 0, 49, 19, () => move('up'), false);
      button('Map', 26, 19, 49, 16, () => setState('map'), false);
      button('Backward', 26, 35, 49, 19, () => move('down'), false);
    } else if (state === 'map') {
      drawMap();
      button('Back to maze', 0, 0, 101, 54, () => setState('play'), false);
      announce('俯视地图。箭头是当前位置，门形记号是出口。');
    } else if (state === 'options' || state === 'pause') {
      drawMenu();
    } else if (state === 'help') {
      drawHelp();
      announce(helpPages[helpPage].join('. '));
    } else if (state === 'best') {
      lcd.center(7, 'Best time');
      lcd.center(24, best === null ? 'No record yet' : best + ' sec');
      softKey('Back', false, back);
    } else if (state === 'result') {
      lcd.sprite(2, 4, ['.......##','.......##','..###..##','.#####.##','#########','.#####...','..###..##']);
      lcd.center(16, 'Wayout!');
      lcd.center(27, result + ' sec');
      button('Return to title', 0, 0, 101, 54, () => setState('title'), false);
    }
  }

  function confirm() {
    if (state === 'title') start();
    else if (state === 'pause' || state === 'options') menuItems()[menuIndex][1]();
    else if (state === 'help' && helpPage < helpPages.length - 1) { helpPage++; render(); }
    else if (state === 'help' || state === 'best') setState('options');
    else if (state === 'result') setState('title');
    else if (state === 'map') setState('play');
    else if (state === 'play') setState('map');
  }
  function back() {
    if (state === 'play') setState('pause');
    else if (state === 'map' || state === 'pause') setState('play');
    else if (state === 'help' || state === 'best') setState('options');
    else setState('title');
  }

  const directionKeys = {ArrowUp:'up', w:'up', '2':'up', ArrowDown:'down', s:'down', '8':'down', ArrowLeft:'left', a:'left', '4':'left', ArrowRight:'right', d:'right', '6':'right'};
  document.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const dir = directionKeys[key];
    // Tab-focused controls keep their native Enter and Space activation.
    if ((key === 'Enter' || key === ' ') && document.activeElement?.matches('button')) return;
    if (dir && state === 'play') {
      event.preventDefault();
      releaseKey();
      if (!event.repeat || !animation) move(dir);
      return;
    }
    if (event.repeat) return;
    if (dir && (state === 'options' || state === 'pause')) {
      const count = menuItems().length;
      menuIndex = (menuIndex + (dir === 'up' || dir === 'left' ? -1 : 1) + count) % count;
      screen.focus({preventScroll:true});
      render();
    } else if (key === 'Escape' || key === 'Backspace') back();
    else if (key === 'Enter' || key === ' ') confirm();
    else if ((key === 'm' || key === '5') && (state === 'map' || state === 'play')) confirm();
    else if ((key === 'o' || dir === 'down') && state === 'title') setState('options');
    else return;
    event.preventDefault();
  });

  function releaseKey() {
    if (!heldKey) return;
    cancelAnimationFrame(heldKey.frame);
    heldKey.button.classList.remove('pressed');
    heldKey = null;
  }

  function cancelTouch() {
    releaseKey();
    if (gesture) {
      clearTimeout(longPress);
      gesture = null;
      consumedClick = true;
    }
  }

  // Repeat only while idle. A held button must never queue an extra step
  // behind an animation, even when the player lets go halfway through it.
  function repeatWalk(now) {
    if (!animation && now >= heldKey.nextAt) {
      if (!move(heldKey.button.dataset.action)) return;
      heldKey.nextAt = now + walkMs;
    }
    heldKey.frame = requestAnimationFrame(repeatWalk);
  }

  touchPad.addEventListener('pointerdown', event => {
    const button = event.target.closest('button');
    if (!button || event.button !== 0) return;
    cancelTouch();
    const action = button.dataset.action;
    if (state !== 'play' || action === 'map' || action === 'pause') return;
    // Winning hides the pad immediately. The same finger's release can then
    // land on the result screen and dismiss it before the score is visible.
    consumedClick = true;
    button.setPointerCapture(event.pointerId);
    heldKey = {button, id: event.pointerId, nextAt: performance.now() + 350, frame: 0};
    button.classList.add('pressed');
    if (move(action, true) && (action === 'up' || action === 'down')) {
      heldKey.frame = requestAnimationFrame(repeatWalk);
    }
  });
  touchPad.addEventListener('pointermove', event => {
    if (heldKey?.id !== event.pointerId) return;
    const {left, right, top, bottom} = heldKey.button.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) releaseKey();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    touchPad.addEventListener(type, event => {
      if (heldKey?.id === event.pointerId) releaseKey();
    });
  }
  touchPad.addEventListener('contextmenu', event => event.preventDefault());
  touchPad.addEventListener('click', event => {
    const action = event.target.closest('button')?.dataset.action;
    if (action === 'map') setState(state === 'map' ? 'play' : 'map');
    else if (action === 'pause') setState('pause');
    // Keyboard and assistive activation have no preceding pointerdown.
    else if (action && event.detail === 0) move(action, true);
  });
  window.addEventListener('blur', cancelTouch);
  window.addEventListener('resize', cancelTouch);

  // A swipe can start anywhere, including a tap target. Consume its synthetic
  // click so a completed gesture never triggers a second grid step.
  screen.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    consumedClick = false;
    if (state !== 'play') return;
    releaseKey();
    gesture = {id: event.pointerId, x: event.clientX, y: event.clientY};
    event.target.setPointerCapture(event.pointerId);
    longPress = setTimeout(() => {
      consumedClick = true;
      setState('pause');
    }, 550);
  });
  function swipeDelta(event) {
    const x = event.clientX - gesture.x, y = event.clientY - gesture.y;
    const threshold = Math.min(32, screen.clientWidth * 0.055);
    if (Math.max(Math.abs(x), Math.abs(y)) < threshold) return null;
    return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
  }
  screen.addEventListener('pointermove', event => {
    if (gesture?.id === event.pointerId && swipeDelta(event)) clearTimeout(longPress);
  });
  screen.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    clearTimeout(longPress);
    const dir = swipeDelta(event);
    gesture = null;
    if (dir) { consumedClick = true; move(dir); }
  });
  screen.addEventListener('pointercancel', () => {
    clearTimeout(longPress);
    gesture = null;
  });
  screen.addEventListener('click', event => {
    if (consumedClick && event.detail !== 0) {
      consumedClick = false;
      event.stopImmediatePropagation();
    }
  }, true);
  screen.addEventListener('contextmenu', event => event.preventDefault());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (state === 'play' || state === 'map')) setState('pause');
  });
  render();
})();
