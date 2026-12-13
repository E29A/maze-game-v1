// Procedural maze generation and grid pathfinding for Lumen Labyrinth.
// A seeded recursive-backtracker carves a perfect maze, then a few extra
// walls are knocked down so routes loop and chases stay interesting.

export function makeSeededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export const DIRECTIONS = [
  { dx: 0, dy: -1, name: 'north' },
  { dx: 1, dy: 0, name: 'east' },
  { dx: 0, dy: 1, name: 'south' },
  { dx: -1, dy: 0, name: 'west' },
];

export function generateMaze(cols, rows, seed) {
  const random = makeSeededRandom(seed);
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: [true, true, true, true], visited: false });
    }
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows) ? null : cells[y * cols + x];
  const stack = [at(0, 0)];
  stack[0].visited = true;
  while (stack.length) {
    const current = stack[stack.length - 1];
    const options = [];
    DIRECTIONS.forEach((dir, i) => {
      const neighbour = at(current.x + dir.dx, current.y + dir.dy);
      if (neighbour && !neighbour.visited) options.push({ neighbour, i });
    });
    if (!options.length) { stack.pop(); continue; }
    const pick = options[Math.floor(random() * options.length)];
    current.walls[pick.i] = false;
    pick.neighbour.walls[(pick.i + 2) % 4] = false;
    pick.neighbour.visited = true;
    stack.push(pick.neighbour);
  }
  // Braid: remove ~7% of remaining interior walls to create loops.
  for (const cell of cells) {
    for (let i = 0; i < 2; i++) {
      const dir = DIRECTIONS[i === 0 ? 1 : 2];
      const neighbour = at(cell.x + dir.dx, cell.y + dir.dy);
      if (neighbour && cell.walls[i === 0 ? 1 : 2] && random() < 0.07) {
        cell.walls[i === 0 ? 1 : 2] = false;
        neighbour.walls[i === 0 ? 3 : 0] = false;
      }
    }
  }
  return { cols, rows, cells, at };
}

export function openNeighbours(maze, cell, blocked) {
  const result = [];
  DIRECTIONS.forEach((dir, i) => {
    if (cell.walls[i]) return;
    const next = maze.at(cell.x + dir.dx, cell.y + dir.dy);
    if (next && !(blocked && blocked.has(next.x + ',' + next.y))) result.push(next);
  });
  return result;
}

export function findPath(maze, from, to, blocked) {
  if (from.x === to.x && from.y === to.y) return [from];
  const key = (c) => c.x + ',' + c.y;
  const cameFrom = new Map([[key(from), null]]);
  const queue = [from];
  while (queue.length) {
    const current = queue.shift();
    for (const next of openNeighbours(maze, current, blocked)) {
      if (cameFrom.has(key(next))) continue;
      cameFrom.set(key(next), current);
      if (next.x === to.x && next.y === to.y) {
        const path = [next];
        let cursor = current;
        while (cursor) { path.unshift(cursor); cursor = cameFrom.get(key(cursor)); }
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

export function farthestCell(maze, from, blocked) {
  const key = (c) => c.x + ',' + c.y;
  const distance = new Map([[key(from), 0]]);
  const queue = [from];
  let farthest = from;
  while (queue.length) {
    const current = queue.shift();
    for (const next of openNeighbours(maze, current, blocked)) {
      if (distance.has(key(next))) continue;
      distance.set(key(next), distance.get(key(current)) + 1);
      if (distance.get(key(next)) > distance.get(key(farthest))) farthest = next;
      queue.push(next);
    }
  }
  return { cell: farthest, distance: distance.get(key(farthest)) };
}

export function scatterPickups(maze, random, count, avoid) {
  const taken = new Set(avoid.map((c) => c.x + ',' + c.y));
  const picks = [];
  let guard = 0;
  while (picks.length < count && guard++ < 4000) {
    const cell = maze.cells[Math.floor(random() * maze.cells.length)];
    const k = cell.x + ',' + cell.y;
    if (taken.has(k)) continue;
    taken.add(k);
    picks.push({ x: cell.x, y: cell.y, taken: false });
  }
  return picks;
}
