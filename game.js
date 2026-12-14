(() => {
  'use strict';
  const mazeNames = ['经典', '花园', '十字路口', '回廊', '螺旋', '深渊'];
  // The catalog is immutable. Validate each slot once and isolate any bad layout.
  const playable = new Map();
  MAZE_IDS.forEach((id, index) => {
    const maze = MAZES[index];
    try {
      const {grid} = validateMaze(maze, index);
      playable.set(id, {...maze, grid, index});
    } catch (error) {
      console.warn('Map error', error.message);
    }
  });
  // Clockwise from east. Keep an integer heading so four turns line up exactly.
  const bearings = [
    '东', '东南偏东', '东南', '东南偏南', '南', '西南偏南', '西南', '西南偏西',
    '西', '西北偏西', '西北', '西北偏北', '北', '东北偏北', '东北', '东北偏东'
  ];
  const turnAngle = 2 * Math.PI / bearings.length;
  const stepSize = 0.25;
  const turnMs = 300;
  const walkMs = 240;
  const screen = document.querySelector('#screen');
  const controls = document.querySelector('#controls');
  const touchPad = document.querySelector('#touch-pad');
  const mapLabel = touchPad.querySelector('[data-action="map"] span');
  const status = document.querySelector('#status');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const touchFirst = window.matchMedia('(pointer: coarse)').matches;
  const lastMazeKey = 'wayout.lastMazeId.v1';
  const bestKey = id => 'wayout.bestSeconds.v1' + (id === 'classic' ? '' : '.' + id);

  function readStorage(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  function save(key, value) {
    try { localStorage.setItem(key, String(value)); } catch { /* Keep the in-memory value. */ }
  }

  const bestSeconds = new Map();
  for (const id of MAZE_IDS) {
    const raw = readStorage(bestKey(id));
    const seconds = Number(raw);
    if (/^\d+$/.test(raw) && Number.isSafeInteger(seconds) && seconds > 0) bestSeconds.set(id, seconds);
  }
  const savedId = readStorage(lastMazeKey);
  let lastMazeId = MAZE_IDS.includes(savedId) ? savedId : 'classic';
  let previewId;
  let activeMaze;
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
  let newBest = false;
  let gesture = null;
  let longPress = 0;
  let heldKey = null;
  const movementKeys = new Set();
  let consumedClick = false;

  function announce(message) { status.textContent = message; }

  function stopClock() {
    if (runningSince === null) return;
    elapsed += performance.now() - runningSince;
    runningSince = null;
  }

  function setState(next, preview = lastMazeId) {
    const playing = next === 'play' || next === 'map';
    if (!playing) stopClock();
    else if (runningSince === null) runningSince = performance.now();
    previewId = next === 'select' || next === 'best' ? preview : null;
    if (next === 'play' && (state === 'map' || state === 'pause')) announce(mazeNames[activeMaze.index] + '，继续游戏。');
    state = next;
    menuIndex = 0;
    clearInterval(mapTimer);
    markerVisible = true;
    cancelTouch();
    movementKeys.clear();
    finishMotion();
    touchPad.parentElement.classList.toggle('with-pad', playing);
    touchPad.classList.toggle('map-open', state === 'map');
    mapLabel.textContent = state === 'map' ? '返回' : '地图';
    render();
    screen.focus({preventScroll: true});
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

  function startMaze(id) {
    const maze = playable.get(id);
    if (!maze) {
      setState('select', id);
      return;
    }
    activeMaze = maze;
    player = {...maze.start};
    result = 0;
    newBest = false;
    elapsed = 0;
    runningSince = null;
    lastMazeId = id;
    save(lastMazeKey, id);
    setState('play');
    announce(mazeNames[maze.index] + '迷宫开始。' + (touchFirst
      ? '按住前进或后退连续移动，点按转向。也可以滑动画面，轻点中央查看地图，长按画面暂停。'
      : '方向键移动，M 查看地图，Esc 暂停。'));
  }

  function win() {
    stopClock();
    result = Math.max(1, Math.floor(elapsed / 1000));
    const {id} = activeMaze;
    newBest = result < (bestSeconds.get(id) ?? Infinity);
    if (newBest) {
      bestSeconds.set(id, result);
      save(bestKey(id), result);
    }
    setState('result');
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
    const maze = activeMaze.grid;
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
      const {exit} = activeMaze;
      if (Math.floor(player.x) === exit.x && Math.floor(player.y) === exit.y) { win(); return false; }
      animate(from, 0);
    }
    announce('第 ' + (Math.floor(player.y) + 1) + ' 行，第 ' + (Math.floor(player.x) + 1) + ' 列，面向' + bearings[player.dir] + '。');
    return true;
  }

  // Cast one ray per LCD column and stop at the first closed cell edge.
  function trace(rx, ry) {
    const {grid: maze, exit} = activeMaze;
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
    const {grid: maze, exit} = activeMaze;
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
    return el;
  }

  function softKey(label, right, action, disabled = false) {
    const w = Math.max(23, lcd.width(label) + 6);
    const x = right ? 101 - w : 0;
    if (!disabled) lcd.rect(x, 44, w, 10);
    lcd.text(x + Math.floor((w - lcd.width(label)) / 2), 45, label, disabled);
    button(label, x, 43, w, 11, action).disabled = disabled;
  }

  function menuItems() {
    return state === 'pause' ? [
      ['Resume', () => setState('play'), '继续游戏'],
      ['Map', () => setState('map'), '查看地图'],
      ['End game', () => setState('title'), '结束游戏']
    ] : [
      ['Select maze', () => setState('select'), '选择迷宫'],
      ['Controls', () => { helpPage = 0; setState('help'); }, '操作说明'],
      ['Best time', () => setState('best'), '最佳用时']
    ];
  }

  function drawMenu() {
    lcd.text(2, 1, state === 'pause' ? 'Paused' : 'Options');
    lcd.rect(0, 9, 101, 1);
    menuItems().forEach(([label, action, description], i) => {
      const y = 11 + i * 10;
      if (i === menuIndex) {
        lcd.rect(0, y, 101, 10);
        announce((state === 'pause' ? '暂停。' : '游戏选项。') + description + '。');
      }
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

  function timeText(seconds, best = false) {
    if (seconds === undefined) return 'No record yet';
    const value = seconds + ' sec';
    if (best && lcd.width('Best ' + value) <= 97) return 'Best ' + value;
    return lcd.width(value) <= 97 ? value : String(seconds);
  }

  function browse(delta) {
    const index = MAZE_IDS.indexOf(previewId);
    previewId = MAZE_IDS[(index + delta + MAZE_IDS.length) % MAZE_IDS.length];
    screen.focus({preventScroll: true});
    render();
  }

  function drawBrowser() {
    const selecting = state === 'select';
    const index = MAZE_IDS.indexOf(previewId);
    const maze = playable.get(previewId);
    const best = bestSeconds.get(previewId);
    const number = n => String(n).padStart(2, '0');
    lcd.center(1, selecting ? 'Select maze' : 'Best time');
    lcd.center(12, number(index + 1) + '/' + number(MAZE_IDS.length) + ' Lv ' + (maze?.difficulty ?? '-'));
    for (const delta of [-1, 1]) {
      const right = delta === 1;
      const label = right ? 'Next maze' : 'Previous maze';
      lcd.text(right ? 87 : 9, 12, right ? '→' : '←');
      button(label, right ? 77 : 0, 10, 24, 33, event => {
        browse(delta);
        // A keyboard-activated arrow was replaced when its page was redrawn.
        if (event.detail === 0) controls.querySelector('[aria-label="' + label + '"]').focus({preventScroll: true});
      });
    }
    lcd.center(23, maze?.name ?? 'Map error');
    if (maze) lcd.center(34, timeText(best, true));
    softKey('Back', false, back);
    if (selecting) softKey('Start', true, confirm, !maze);
    const score = best === undefined ? '暂无纪录' : '最佳用时 ' + best + ' 秒';
    announce(mazeNames[index] + '，第 ' + (index + 1) + ' 张，共 ' + MAZE_IDS.length + ' 张。' +
      (maze ? '难度 ' + maze.difficulty + '，' + score + '。' : '地图错误，无法开始。'));
  }

  function drawResult() {
    const {index, name} = activeMaze;
    const last = index === MAZE_IDS.length - 1;
    lcd.center(1, 'Wayout!');
    lcd.center(12, name);
    lcd.center(23, timeText(result));
    if (newBest) lcd.center(34, 'New best!');
    softKey('Menu', false, back);
    softKey(last ? 'Select' : 'Next', true, confirm);
    announce(mazeNames[index] + '通关，用时 ' + result + ' 秒。' + (newBest ? '新纪录！' : '未打破纪录。') +
      'Menu 返回标题，' + (last ? 'Select 选择迷宫。' : 'Next 开始下一张。'));
  }

  const screenLabels = {
    title: 'Wayout 标题画面', play: '第一人称迷宫', map: '俯视地图，点击返回迷宫',
    pause: '暂停菜单', options: '游戏选项', help: '操作说明',
    result: '通关成绩', select: '选择迷宫', best: '最佳用时'
  };

  function render() {
    lcd.clear();
    controls.replaceChildren();
    screen.setAttribute('aria-label', screenLabels[state]);
    if (state === 'title') {
      announce('Wayout 标题画面。Start 开始，Options 打开选项。');
      lcd.title();
      button('Options', 0, 40, 43, 14, () => setState('options'));
      button('Start', 68, 40, 33, 14, confirm);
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
    } else if (state === 'select' || state === 'best') {
      drawBrowser();
    } else if (state === 'result') {
      drawResult();
    }
  }

  function confirm() {
    if (state === 'title') startMaze(lastMazeId);
    else if (state === 'select') startMaze(previewId);
    else if (state === 'pause' || state === 'options') menuItems()[menuIndex][1]();
    else if (state === 'help' && helpPage < helpPages.length - 1) { helpPage++; render(); }
    else if (state === 'help' || state === 'best') setState('options');
    else if (state === 'result') {
      const nextId = MAZE_IDS[activeMaze.index + 1];
      if (nextId) startMaze(nextId);
      else setState('select');
    } else if (state === 'map') setState('play');
    else if (state === 'play') setState('map');
  }
  function back() {
    if (state === 'play') setState('pause');
    else if (state === 'map' || state === 'pause') setState('play');
    else if (state === 'help' || state === 'select' || state === 'best') setState('options');
    else setState('title');
  }

  const directionKeys = {ArrowUp:'up', w:'up', '2':'up', ArrowDown:'down', s:'down', '8':'down', ArrowLeft:'left', a:'left', '4':'left', ArrowRight:'right', d:'right', '6':'right'};
  const keyName = event => event.key.length === 1 ? event.key.toLowerCase() : event.key;
  document.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    const key = keyName(event);
    const dir = directionKeys[key];
    // Tab-focused controls keep their native Enter and Space activation.
    if ((key === 'Enter' || key === ' ') && document.activeElement?.matches('button')) {
      if (event.repeat) event.preventDefault();
      return;
    }
    if (dir && state === 'play') {
      event.preventDefault();
      // OS repeats can outlive the chooser or the winning step of another run.
      if (event.repeat && !movementKeys.has(key)) return;
      movementKeys.add(key);
      releaseKey();
      if (!event.repeat || !animation) move(dir);
      return;
    }
    if (event.repeat) return;
    if ((state === 'select' || state === 'best') && (dir === 'left' || dir === 'right')) {
      browse(dir === 'left' ? -1 : 1);
    } else if (dir && (state === 'options' || state === 'pause')) {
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
  document.addEventListener('keyup', event => movementKeys.delete(keyName(event)));
  window.addEventListener('blur', () => movementKeys.clear());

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
