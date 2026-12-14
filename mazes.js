'use strict';

// Bits 0..3 of each hex digit mark walls to the north, east, south and west.
// Classic was traced from the recording. The five new layouts are original.
const MAZES = Object.freeze([
  {
    id: 'classic', name: 'Classic', difficulty: 3,
    start: {x: 4.5, y: 0.5, dir: 0}, exit: {x: 10, y: 6, side: 0},
    walls: [
      '951155395153', 'a96c53ac783e', 'aa9552a93ac3', 'aac53eeaaaba',
      'aed54112c02a', 'abd17aeebeea', '8294543b83be', 'ae817b82ac6b',
      'abac7c2ac3d2', 'aac53bee943a', 'a857ea93abea', '8697baac6a96',
      '87c3aaabbaab', 'a9546a846c2a', '845110011102', 'c57eeeeeeeee'
    ]
  },
  {
    id: 'garden', name: 'Garden', difficulty: 1,
    start: {x: 2.5, y: 14.5, dir: 12}, exit: {x: 8, y: 2, side: 0},
    walls: [
      '95553913d53b', 'ad392ee87d2a', 'abc28556bbaa', '82ba83bbaaaa',
      'aaaeac6aac06', 'ae87857a8543', 'c56d0556a93a', '939505556eaa',
      'aeab857957aa', '83aa8578556a', 'aea82952b93a', 'c3aaaed002aa',
      'baaa853aaaaa', 'aaae83eaaaaa', 'aaed2c7aeaaa', 'c4554556d6ee'
    ]
  },
  {
    id: 'crossroads', name: 'Crossroads', difficulty: 2,
    start: {x: 10.5, y: 14.5, dir: 8}, exit: {x: 1, y: 2, side: 0},
    walls: [
      '93951551117b', 'aeebc53aec52', 'ab943d6c3952', 'aaabc5556c7a',
      'c046d555157a', 'ba95397b87d6', 'aae9405403bb', 'c07ad057ea82',
      'bc52ba93d06e', '8152c2ead017', 'aabed69056c7', 'ac4157ac5517',
      'c57ad503d383', '951053aebc6e', 'c3aaba85057b', 'd6ec6eed4556'
    ]
  },
  {
    id: 'loops', name: 'Loops', difficulty: 3,
    start: {x: 3.5, y: 12.5, dir: 4}, exit: {x: 10, y: 1, side: 0},
    walls: [
      '915557d157d3', 'aad5539017ba', 'aabb92eaebaa', 'e86ae8545446',
      '92b87857d53b', 'ea8054553b82', '942ab953aaae', '87a86c7aac03',
      'abac5556a92a', '86c551556eaa', 'eb953c1553aa', 'bc07c3c7d2aa',
      'ad2b94553aea', 'c3eac557a87a', 'b85415154292', 'c6d547ed546e'
    ]
  },
  {
    id: 'spiral', name: 'Spiral', difficulty: 4,
    start: {x: 1.5, y: 14.5, dir: 0}, exit: {x: 6, y: 6, side: 0},
    walls: [
      '955555515553', 'a9555550553a', 'aa95157a93ae', 'aaabed56eaab',
      'aac055553aaa', 'eabad3d3aaaa', 'b86a92baaaaa', 'aabaaea82802',
      'aaac056eaaaa', 'aa8543d3aaaa', 'aac57e96aeaa', 'ac5555456baa',
      '8155397bd02a', 'ac57ac5456aa', 'ed550555556a', 'd5554557d556'
    ]
  },
  {
    id: 'abyss', name: 'Abyss', difficulty: 5,
    start: {x: 1.5, y: 1.5, dir: 4}, exit: {x: 8, y: 8, side: 0},
    walls: [
      '9553917d5397', 'abd2e8155687', 'aabc56a91547', 'c46913aac797',
      '9556aec41503', 'c13bc5556baa', 'bec4153956ea', '855503aad396',
      'ab93aec6bac3', 'e82aad3d2aba', '96ea83c3a82e', 'ad3c6a92aac3',
      'a9297eaac696', 'c686956c53c3', '93ab83d13816', 'ec446c56eec7'
    ]
  }
].map(maze => {
  Object.freeze(maze?.start);
  Object.freeze(maze?.exit);
  Object.freeze(maze?.walls);
  return Object.freeze(maze);
}));

// Keep the expected slots independent of the data, even if an id is damaged.
const MAZE_IDS = Object.freeze(['classic', 'garden', 'crossroads', 'loops', 'spiral', 'abyss']);

// Only a validated grid can be handed to the renderer and collision checks.
function validateMaze(maze, index) {
  const id = MAZE_IDS[index];
  const fail = reason => { throw new Error(`${id ?? maze?.id}: ${reason}`); };
  if (!id || maze?.id !== id) fail(`invalid id "${maze?.id}" at index ${index}`);
  const {name, difficulty, start, exit, walls} = maze;
  const [level, min, max] = [
    [3, 42, 42], [1, 15, 20], [2, 25, 35], [3, 35, 45], [4, 55, 70], [5, 80, 100]
  ][index];
  if (name !== id[0].toUpperCase() + id.slice(1)) fail('invalid name');
  if (difficulty !== level) fail(`expected difficulty ${level}`);
  const inside = (x, y) => x >= 0 && x < 12 && y >= 0 && y < 16;
  if (!start || !Number.isFinite(start.x) || !Number.isFinite(start.y) ||
      start.x % 1 !== 0.5 || start.y % 1 !== 0.5 || !inside(start.x, start.y) ||
      ![0, 4, 8, 12].includes(start.dir)) fail(`invalid start (${start?.x},${start?.y}) heading ${start?.dir}`);
  if (!exit || !Number.isInteger(exit.x) || !Number.isInteger(exit.y) ||
      !inside(exit.x, exit.y) || exit.side !== 0) fail(`invalid exit (${exit?.x},${exit?.y}) side ${exit?.side}`);
  const sx = Math.floor(start.x), sy = Math.floor(start.y);
  if (sx === exit.x && sy === exit.y) fail(`start overlaps exit at (${sx},${sy})`);
  if (!Array.isArray(walls) || walls.length !== 16) fail('expected 16 rows');
  const grid = Array.from(walls, (row, y) => {
    if (typeof row !== 'string' || row.length !== 12) fail(`expected 12 cells in row ${y}`);
    const invalid = row.search(/[^0-9a-f]/);
    if (invalid !== -1) fail(`invalid wall code at (${invalid},${y})`);
    return [...row].map(mask => parseInt(mask, 16));
  });

  const directions = [[0,-1,'north'], [1,0,'east'], [0,1,'south'], [-1,0,'west']];
  const cells = grid.map((row, y) => row.map((mask, x) => ({x, y, mask, passages: [], paths: 0})));
  const all = cells.flat();
  let deadEnds = 0, edges = 0;
  for (const cell of all) {
    const {x, y, mask, passages} = cell;
    directions.forEach(([dx, dy, face], side) => {
      const wall = Boolean(mask & (1 << side));
      const next = cells[y + dy]?.[x + dx];
      if (!next) {
        if (!wall) fail(`(${x},${y}) open ${face} boundary`);
      } else if (wall !== Boolean(next.mask & (1 << ((side + 2) % 4)))) {
        fail(`(${x},${y}) mismatched ${face} wall with (${next.x},${next.y})`);
      } else if (!wall) {
        passages.push({next, side});
        if (side === 1 || side === 2) edges++;
      }
    });
    if (passages.length === 1) deadEnds++;
  }
  const goal = cells[exit.y][exit.x];
  if (goal.mask !== 0xb) fail(`(${exit.x},${exit.y}) exit must open only to the south`);

  // BFS keeps one example route, but counts contributions from every shortest predecessor.
  const origin = cells[sy][sx];
  origin.route = '';
  origin.paths = 1;
  origin.crossings = origin.mask === 0 ? 1 : 0;
  const queue = [origin];
  for (const cell of queue) {
    for (const {next, side} of cell.passages) {
      if (next.paths === 0) {
        next.route = cell.route + 'NESW'[side];
        next.crossings = cell.crossings + (next.mask === 0 ? 1 : 0);
        queue.push(next);
      }
      if (next.route.length === cell.route.length + 1) next.paths += cell.paths;
    }
  }
  const missing = all.find(cell => !cell.paths);
  if (missing) fail(`unreachable cell (${missing.x},${missing.y}), reached ${queue.length}/192`);
  const {route, paths, crossings} = goal;
  const distance = route.length;
  if (distance < min || distance > max) fail(`distance ${distance} outside ${min}-${max}`);
  if (id !== 'loops' && edges !== queue.length - 1) fail('unexpected cycle');

  let turns = 0, previousTurn = 0, run = 0, longestRun = 0;
  for (let i = 1; i < route.length; i++) {
    if (route[i] === route[i - 1]) continue;
    const turn = ('NESW'.indexOf(route[i]) - 'NESW'.indexOf(route[i - 1]) + 4) % 4;
    run = turn === previousTurn ? run + 1 : 1;
    previousTurn = turn;
    longestRun = Math.max(longestRun, run);
    turns++;
  }
  if (id === 'garden' && turns > 3) fail('more than 3 turns');
  if (id === 'crossroads' && crossings < 3) fail('fewer than 3 four-way crossings');
  if (id === 'loops' && paths < 2) fail('fewer than 2 shortest paths');
  if (id === 'spiral' && longestRun < 5) fail('fewer than 5 consecutive same-direction turns');
  if (id === 'abyss' && turns < 40) fail('fewer than 40 turns');
  return {grid, reached: queue.length, distance, turns, deadEnds, paths, crossings, longestRun, route};
}

if (typeof module !== 'undefined') module.exports = {MAZES, MAZE_IDS, validateMaze};
