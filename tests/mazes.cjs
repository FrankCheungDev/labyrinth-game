'use strict';

const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {MAZES, MAZE_IDS, validateMaze} = require('../mazes.js');

// id, level, start x/y/heading, exit x/y, shortest distance, turns, dead ends, shortest paths
const expected = [
  ['classic',    3,  4.5,  0.5,  0, 10, 6, 42, 15, 48, 1],
  ['garden',     1,  2.5, 14.5, 12,  8, 2, 18,  2, 38, 1],
  ['crossroads', 2, 10.5, 14.5,  8,  1, 2, 31,  7, 51, 1],
  ['loops',      3,  3.5, 12.5,  4, 10, 1, 36, 10, 45, 2],
  ['spiral',     4,  1.5, 14.5,  0,  6, 6, 69,  9, 30, 1],
  ['abyss',      5,  1.5,  1.5,  4,  8, 8, 92, 52, 36, 1]
];
assert(Object.isFrozen(MAZES));
assert.deepEqual(MAZE_IDS, expected.map(row => row[0]));
assert.equal(MAZES.length, expected.length);
const metrics = Array.from(MAZES, (maze, index) => {
  const {distance, turns, deadEnds, paths, reached, crossings, longestRun, route} = validateMaze(maze, index);
  const {id, difficulty, start, exit, walls} = maze;
  assert([maze, start, exit, walls].every(Object.isFrozen), `${id} must be immutable`);
  assert.equal(reached, 192, id);
  assert.deepEqual([id, difficulty, start.x, start.y, start.dir, exit.x, exit.y, distance, turns, deadEnds, paths],
    expected[index], id);
  assert.equal(route.at(-1), 'N', `${id} must enter the exit from the south`);
  if (id === 'classic') {
    assert.equal(createHash('sha256').update(walls.join('')).digest('hex'),
      '00c9e384b1da6803e6384af547b25dd961c0a04e6896bbafaf42ceb260a568ad');
    assert.equal(route, 'WWWWSSSSSSSSSSSSSSEEEEEENNNNESENNENWNNESEN');
  }
  return {id, reached, distance, turns, deadEnds, paths, crossings, longestRun};
});
console.table(metrics);

function rejectGarden(change, reason) {
  const bad = structuredClone(MAZES[1]);
  change(bad);
  assert.throws(() => validateMaze(bad, 1), reason);
}
rejectGarden(m => { m.id = 'classic'; }, /garden: invalid id "classic"/);
rejectGarden(m => { m.name = 'Garden?'; }, /garden: invalid name/);
rejectGarden(m => { m.difficulty = 1.5; }, /garden: expected difficulty/);
rejectGarden(m => { m.start.dir = 6; }, /garden: invalid start/);
rejectGarden(m => { m.start.x = 12.5; }, /garden: invalid start/);
rejectGarden(m => { m.exit.x = 2; m.exit.y = 14; }, /garden: start overlaps exit/);
rejectGarden(m => { m.exit.side = 2; }, /garden: invalid exit/);
rejectGarden(m => { m.exit.x = 0; }, /garden: \(0,2\) exit must open only to the south/);
rejectGarden(m => { m.walls.pop(); }, /garden: expected 16 rows/);
rejectGarden(m => { m.walls[2] = m.walls[2].slice(1); }, /garden: expected 12 cells in row 2/);
rejectGarden(m => { m.walls[2] = m.walls[2].toUpperCase(); }, /garden: invalid wall code at \(0,2\)/);
rejectGarden(m => { m.walls[0] = '8' + m.walls[0].slice(1); }, /garden: \(0,0\) open north boundary/);
rejectGarden(m => { m.walls[0] = 'b' + m.walls[0].slice(1); }, /garden: \(0,0\) mismatched east wall/);
// Closing both sides of the same edge is symmetric but disconnects the tree.
rejectGarden(m => { m.walls[0] = 'bd' + m.walls[0].slice(2); }, /garden: unreachable cell/);
rejectGarden(m => { m.start = {x: 8.5, y: 3.5, dir: 12}; }, /garden: distance 1 outside 15-20/);
rejectGarden(m => {
  m.walls[0] = '91' + m.walls[0].slice(2);
  m.walls[1] = 'ac' + m.walls[1].slice(2);
}, /garden: unexpected cycle/);
console.log('Passed maze validation, Classic regression and invalid-map checks.');
