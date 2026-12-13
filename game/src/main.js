// Lumen Labyrinth — The Lantern Keeper's Escape.
// A complete maze game: five seeded labyrinths, a golden exit arch behind a
// locked gate, a brass key worth detouring for, gems off the main path,
// patrolling sentinels, a dash, and a parchment map that fills in as you
// explore. Every run is timed and counted: seconds, steps, gems, catches.
// Keyboard: WASD / arrows move, Space or Shift dashes, P pauses, R restarts.
// Mouse: click any corridor and the keeper walks the shortest route there;
// click the exit beacon to head for the way out.

import { generateMaze, findPath, farthestCell, scatterPickups, makeSeededRandom } from './maze-generator.js';
import { LanternAudio } from './audio.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const audio = new LanternAudio();

const LEVELS = [
  { name: 'The Hedge Door', cols: 15, rows: 11, sentinels: 1, gems: 8, seed: 1201 },
  { name: 'Candlelit Turns', cols: 17, rows: 12, sentinels: 2, gems: 10, seed: 2407 },
  { name: 'The Sentinel Court', cols: 19, rows: 13, sentinels: 3, gems: 12, seed: 3611 },
  { name: 'Vaults of Echoes', cols: 21, rows: 14, sentinels: 3, gems: 14, seed: 4817 },
  { name: 'The Gilded Heart', cols: 23, rows: 15, sentinels: 4, gems: 16, seed: 6023 },
];

const MAZE_BOX = { x: 34, y: 118, w: 872, h: 648 };
const PANEL = { x: 930, y: 118, w: 316, h: 648 };

const game = {
  mode: 'title', // title | playing | paused | won | finished
  levelIndex: 0,
  maze: null,
  player: null,
  sentinels: [],
  gems: [],
  key: null,
  gate: null,
  exit: null,
  start: null,
  explored: new Set(),
  trail: [],
  hasKey: false,
  gateOpen: false,
  seconds: 0,
  steps: 0,
  gemsTaken: 0,
  catches: 0,
  dashCooldown: 0,
  dashing: 0,
  walkPath: [],
  waypoint: null,
  message: '',
  messageUntil: 0,
  totalSeconds: 0,
  totalSteps: 0,
  totalGems: 0,
  stars: 0,
  frame: 0,
};

function cellKey(x, y) { return x + ',' + y; }
function cellSize() {
  return Math.min(MAZE_BOX.w / game.maze.cols, MAZE_BOX.h / game.maze.rows);
}
function mazeOrigin() {
  const size = cellSize();
  return {
    x: MAZE_BOX.x + (MAZE_BOX.w - size * game.maze.cols) / 2,
    y: MAZE_BOX.y + (MAZE_BOX.h - size * game.maze.rows) / 2,
    size,
  };
}
function cellCenter(cell) {
  const o = mazeOrigin();
  return { x: o.x + (cell.x + 0.5) * o.size, y: o.y + (cell.y + 0.5) * o.size };
}

function startLevel(index) {
  const spec = LEVELS[index];
  game.levelIndex = index;
  game.maze = generateMaze(spec.cols, spec.rows, spec.seed);
  const random = makeSeededRandom(spec.seed * 7 + 13);
  game.start = game.maze.at(0, spec.rows - 1);
  const far = farthestCell(game.maze, game.start, null);
  game.exit = far.cell;
  // The gate sits on the shortest route, a few steps before the exit.
  const route = findPath(game.maze, game.start, game.exit, null) || [];
  game.gate = route[Math.max(2, route.length - 4)] || game.exit;
  // The brass key hides far from both start and gate, off the direct route.
  const keySpot = farthestCell(game.maze, game.gate, new Set([cellKey(game.exit.x, game.exit.y)]));
  game.key = { x: keySpot.cell.x, y: keySpot.cell.y, taken: false };
  game.gems = scatterPickups(game.maze, random, spec.gems,
    [game.start, game.exit, game.gate, game.key]);
  game.sentinels = [];
  for (let i = 0; i < spec.sentinels; i++) {
    const spot = game.maze.cells[Math.floor(random() * game.maze.cells.length)];
    game.sentinels.push({
      cell: spot, px: spot.x, py: spot.y, target: null,
      speed: 1.55 + index * 0.22 + random() * 0.3, thinkAt: 0, facing: 1,
    });
  }
  game.player = {
    cell: game.start, px: game.start.x, py: game.start.y,
    facing: 1, moving: null, checkpoint: game.start,
  };
  game.explored = new Set();
  game.trail = [];
  game.hasKey = false;
  game.gateOpen = false;
  game.seconds = 0;
  game.steps = 0;
  game.gemsTaken = 0;
  game.catches = 0;
  game.dashCooldown = 0;
  game.dashing = 0;
  game.walkPath = [];
  game.waypoint = null;
  revealAround(game.start);
  say('Find the brass key, open the gate, reach the golden arch.');
}

function revealAround(cell) {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const c = game.maze.at(cell.x + dx, cell.y + dy);
      if (c) game.explored.add(cellKey(c.x, c.y));
    }
  }
}

function say(text) {
  game.message = text;
  game.messageUntil = performance.now() + 4200;
}

function blockedCells() {
  const blocked = new Set();
  if (!game.gateOpen) blocked.add(cellKey(game.gate.x, game.gate.y));
  return blocked;
}

function tryStep(dx, dy) {
  const player = game.player;
  if (player.moving) return false;
  const from = player.cell;
  const dirIndex = dy === -1 ? 0 : dx === 1 ? 1 : dy === 1 ? 2 : 3;
  if (from.walls[dirIndex]) return false;
  const next = game.maze.at(from.x + dx, from.y + dy);
  if (!next) return false;
  if (!game.gateOpen && next.x === game.gate.x && next.y === game.gate.y) {
    if (game.hasKey) { openGate(); return false; }
    say('The gate is locked. The brass key glints somewhere in the maze.');
    return false;
  }
  beginMove(next);
  return true;
}

function beginMove(next) {
  const player = game.player;
  player.moving = { from: player.cell, to: next, t: 0 };
  if (next.x !== player.cell.x) player.facing = next.x > player.cell.x ? 1 : -1;
  game.steps++;
  audio.playStep();
}

function openGate() {
  game.gateOpen = true;
  audio.playGate();
  say('The brass key turns. The way to the arch is open!');
}

function arriveAt(cell) {
  const player = game.player;
  player.cell = cell;
  player.checkpoint = cell;
  revealAround(cell);
  game.trail.push({ x: cell.x, y: cell.y });
  if (game.trail.length > 220) game.trail.shift();
  if (!game.key.taken && cell.x === game.key.x && cell.y === game.key.y) {
    game.key.taken = true;
    game.hasKey = true;
    audio.playKey();
    say('Brass key in hand. Head for the locked gate by the arch.');
  }
  for (const gem of game.gems) {
    if (!gem.taken && gem.x === cell.x && gem.y === cell.y) {
      gem.taken = true;
      game.gemsTaken++;
      audio.playGem();
    }
  }
  if (cell.x === game.exit.x && cell.y === game.exit.y && game.gateOpen) winLevel();
}

function winLevel() {
  const spec = LEVELS[game.levelIndex];
  const gemRatio = game.gemsTaken / spec.gems;
  game.stars = 1 + (gemRatio >= 0.5 ? 1 : 0) + (game.catches === 0 ? 1 : 0);
  game.totalSeconds += game.seconds;
  game.totalSteps += game.steps;
  game.totalGems += game.gemsTaken;
  audio.playWin();
  game.mode = game.levelIndex === LEVELS.length - 1 ? 'finished' : 'won';
}

function caughtBySentinel() {
  game.catches++;
  game.seconds += 5;
  audio.playCaught();
  const back = game.player.checkpoint;
  game.player.cell = back;
  game.player.px = back.x;
  game.player.py = back.y;
  game.player.moving = null;
  game.walkPath = [];
  say('A sentinel caught you! +5 seconds, back to your last corner.');
}

const keysDown = new Set();
window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  audio.ensureStarted();
  if (game.mode === 'title' && (key === 'enter' || key === ' ')) { startRun(); return; }
  if ((game.mode === 'won') && (key === 'enter' || key === ' ')) { nextLevel(); return; }
  if (game.mode === 'finished' && key === 'enter') { game.mode = 'title'; return; }
  if (key === 'p') togglePause();
  if (key === 'r' && (game.mode === 'playing' || game.mode === 'paused')) {
    startLevel(game.levelIndex); game.mode = 'playing';
  }
  if ((key === ' ' || key === 'shift') && game.mode === 'playing') startDash();
  keysDown.add(key);
});
window.addEventListener('keyup', (event) => keysDown.delete(event.key.toLowerCase()));

function startRun() {
  game.totalSeconds = 0; game.totalSteps = 0; game.totalGems = 0;
  startLevel(0);
  game.mode = 'playing';
}
function nextLevel() {
  startLevel(game.levelIndex + 1);
  game.mode = 'playing';
}
function togglePause() {
  if (game.mode === 'playing') game.mode = 'paused';
  else if (game.mode === 'paused') game.mode = 'playing';
}
function startDash() {
  if (game.dashCooldown <= 0) {
    game.dashing = 0.45;
    game.dashCooldown = 2.4;
    audio.playDash();
  }
}

canvas.addEventListener('click', (event) => {
  audio.ensureStarted();
  const rect = canvas.getBoundingClientRect();
  const mx = (event.clientX - rect.left) * (canvas.width / rect.width);
  const my = (event.clientY - rect.top) * (canvas.height / rect.height);
  if (game.mode === 'title') { startRun(); return; }
  if (game.mode === 'won') { nextLevel(); return; }
  if (game.mode === 'finished') { game.mode = 'title'; return; }
  if (game.mode !== 'playing') return;
  const o = mazeOrigin();
  const cx = Math.floor((mx - o.x) / o.size);
  const cy = Math.floor((my - o.y) / o.size);
  const target = game.maze.at(cx, cy);
  if (!target) return;
  const path = findPath(game.maze, game.player.cell, target, blockedCells());
  if (path && path.length > 1) {
    game.walkPath = path.slice(1);
    game.waypoint = target;
    say('Waypoint set — the keeper walks the shortest route.');
  } else if (!game.gateOpen && target.x === game.gate.x && target.y === game.gate.y && game.hasKey) {
    const near = findPath(game.maze, game.player.cell, target, null);
    if (near) { game.walkPath = near.slice(1, -1); game.waypoint = target; }
  }
});

document.getElementById('btn-restart').addEventListener('click', () => {
  if (game.mode === 'playing' || game.mode === 'paused') { startLevel(game.levelIndex); game.mode = 'playing'; }
});
document.getElementById('btn-pause').addEventListener('click', togglePause);
document.getElementById('btn-sound').addEventListener('click', (event) => {
  event.target.textContent = 'Sound: ' + (audio.toggleEnabled() ? 'on' : 'off');
});

function updatePlayer(dt) {
  const player = game.player;
  const speed = game.dashing > 0 ? 11 : 5.6;
  if (player.moving) {
    player.moving.t += dt * speed;
    const t = Math.min(1, player.moving.t);
    player.px = player.moving.from.x + (player.moving.to.x - player.moving.from.x) * t;
    player.py = player.moving.from.y + (player.moving.to.y - player.moving.from.y) * t;
    if (t >= 1) {
      const arrived = player.moving.to;
      player.moving = null;
      player.px = arrived.x; player.py = arrived.y;
      arriveAt(arrived);
    }
    return;
  }
  if (game.walkPath.length) {
    const next = game.walkPath.shift();
    if (!game.gateOpen && next.x === game.gate.x && next.y === game.gate.y) {
      if (game.hasKey) openGate();
      game.walkPath = [];
      return;
    }
    beginMove(next);
    return;
  }
  if (keysDown.has('arrowup') || keysDown.has('w')) tryStep(0, -1);
  else if (keysDown.has('arrowdown') || keysDown.has('s')) tryStep(0, 1);
  else if (keysDown.has('arrowleft') || keysDown.has('a')) tryStep(-1, 0);
  else if (keysDown.has('arrowright') || keysDown.has('d')) tryStep(1, 0);
}

function updateSentinels(dt) {
  for (const sentinel of game.sentinels) {
    if (!sentinel.target) {
      const playerCell = game.player.cell;
      const distToPlayer = Math.abs(sentinel.cell.x - playerCell.x) + Math.abs(sentinel.cell.y - playerCell.y);
      let destination = null;
      if (distToPlayer <= 6) {
        const chase = findPath(game.maze, sentinel.cell, playerCell, blockedCells());
        if (chase && chase.length > 1 && chase.length <= 8) destination = chase[1];
      }
      if (!destination) {
        const options = [];
        const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        dirs.forEach(([dx, dy], i) => {
          if (sentinel.cell.walls[i]) return;
          const next = game.maze.at(sentinel.cell.x + dx, sentinel.cell.y + dy);
          if (next && !(next.x === game.gate.x && next.y === game.gate.y && !game.gateOpen)) options.push(next);
        });
        if (options.length) destination = options[Math.floor(Math.random() * options.length)];
      }
      if (destination) sentinel.target = { from: sentinel.cell, to: destination, t: 0 };
    }
    if (sentinel.target) {
      sentinel.target.t += dt * sentinel.speed;
      const t = Math.min(1, sentinel.target.t);
      sentinel.px = sentinel.target.from.x + (sentinel.target.to.x - sentinel.target.from.x) * t;
      sentinel.py = sentinel.target.from.y + (sentinel.target.to.y - sentinel.target.from.y) * t;
      if (sentinel.target.to.x !== sentinel.target.from.x) {
        sentinel.facing = sentinel.target.to.x > sentinel.target.from.x ? 1 : -1;
      }
      if (t >= 1) {
        sentinel.cell = sentinel.target.to;
        sentinel.px = sentinel.cell.x; sentinel.py = sentinel.cell.y;
        sentinel.target = null;
      }
    }
    const dx = sentinel.px - game.player.px;
    const dy = sentinel.py - game.player.py;
    if (dx * dx + dy * dy < 0.16 && game.dashing <= 0) caughtBySentinel();
  }
}

function update(dt) {
  game.frame++;
  if (game.mode !== 'playing') return;
  game.seconds += dt;
  game.dashCooldown = Math.max(0, game.dashCooldown - dt);
  game.dashing = Math.max(0, game.dashing - dt);
  updatePlayer(dt);
  if (game.mode === 'playing') updateSentinels(dt);
}

// ---------- rendering ----------

function formatTime(seconds) {
  const whole = Math.floor(seconds);
  return String(Math.floor(whole / 60)).padStart(2, '0') + ':' + String(whole % 60).padStart(2, '0');
}

function drawBackground() {
  const gradient = ctx.createLinearGradient(0, 0, 0, 800);
  gradient.addColorStop(0, '#141c38');
  gradient.addColorStop(0.55, '#0e1430');
  gradient.addColorStop(1, '#0a0f24');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1280, 800);
  // scattered stars / fireflies
  ctx.fillStyle = 'rgba(255,233,176,0.5)';
  for (let i = 0; i < 70; i++) {
    const x = (i * 173) % 1280;
    const y = (i * 97) % 800;
    const twinkle = 0.35 + 0.3 * Math.sin(game.frame / 28 + i);
    ctx.globalAlpha = twinkle;
    ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawHeader() {
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd970';
  ctx.font = '700 44px Georgia, serif';
  ctx.fillText('✦ LUMEN LABYRINTH', 34, 58);
  ctx.fillStyle = '#cfd8ff';
  ctx.font = 'italic 20px Georgia, serif';
  ctx.fillText("The Lantern Keeper's Escape — find the brass key, open the gate, reach the golden arch", 36, 90);
  const spec = LEVELS[game.levelIndex];
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffe9b0';
  ctx.font = '700 24px Georgia, serif';
  ctx.fillText('Level ' + (game.levelIndex + 1) + ' / ' + LEVELS.length, 1246, 52);
  ctx.fillStyle = '#9fb2e8';
  ctx.font = 'italic 19px Georgia, serif';
  ctx.fillText(spec.name, 1246, 82);
}

function drawMaze() {
  const o = mazeOrigin();
  const size = o.size;
  // parchment floor slab
  ctx.fillStyle = '#2a2f52';
  roundRect(o.x - 14, o.y - 14, size * game.maze.cols + 28, size * game.maze.rows + 28, 16);
  ctx.fill();
  ctx.strokeStyle = '#c9a44c';
  ctx.lineWidth = 2;
  ctx.stroke();

  for (const cell of game.maze.cells) {
    const x = o.x + cell.x * size;
    const y = o.y + cell.y * size;
    const explored = game.explored.has(cellKey(cell.x, cell.y));
    ctx.fillStyle = explored ? '#f0dfae' : '#d9c68d';
    ctx.fillRect(x, y, size, size);
    if ((cell.x + cell.y) % 2 === 0) {
      ctx.fillStyle = explored ? 'rgba(201,164,76,0.16)' : 'rgba(120,96,40,0.14)';
      ctx.fillRect(x, y, size, size);
    }
  }
  // explored trail
  ctx.fillStyle = 'rgba(214,120,40,0.55)';
  for (const step of game.trail) {
    ctx.beginPath();
    ctx.arc(o.x + (step.x + 0.5) * size, o.y + (step.y + 0.5) * size, size * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }
  // start marker
  drawCellBadge(game.start, '#3e7d4e', 'S');
  // gems
  for (const gem of game.gems) if (!gem.taken) drawGem(gem);
  // key, gate, exit
  if (!game.key.taken) drawBrassKey(game.key);
  drawGate();
  drawExitArch();
  // waypoint
  if (game.waypoint && game.walkPath.length) {
    const c = cellCenter(game.waypoint);
    ctx.strokeStyle = '#d67828';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(c.x, c.y, size * 0.34 + Math.sin(game.frame / 6) * 2, 0, Math.PI * 2); ctx.stroke();
  }
  // walls: deep teal hedges with a lighter crest
  ctx.lineCap = 'round';
  for (const pass of [0, 1]) {
    ctx.strokeStyle = pass === 0 ? '#14524e' : '#1f7a6d';
    ctx.lineWidth = pass === 0 ? Math.max(5, size * 0.2) : Math.max(2.5, size * 0.1);
    ctx.beginPath();
    for (const cell of game.maze.cells) {
      const x = o.x + cell.x * size;
      const y = o.y + cell.y * size;
      if (cell.walls[0]) { ctx.moveTo(x, y); ctx.lineTo(x + size, y); }
      if (cell.walls[3]) { ctx.moveTo(x, y); ctx.lineTo(x, y + size); }
      if (cell.x === game.maze.cols - 1 && cell.walls[1]) { ctx.moveTo(x + size, y); ctx.lineTo(x + size, y + size); }
      if (cell.y === game.maze.rows - 1 && cell.walls[2]) { ctx.moveTo(x, y + size); ctx.lineTo(x + size, y + size); }
    }
    ctx.stroke();
  }
  for (const sentinel of game.sentinels) drawSentinel(sentinel);
  drawKeeper();
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCellBadge(cell, colour, letter) {
  const c = cellCenter(cell);
  const size = cellSize();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.arc(c.x, c.y, size * 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff8e0';
  ctx.font = '700 ' + Math.round(size * 0.36) + 'px Georgia, serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(letter, c.x, c.y + 1);
  ctx.textBaseline = 'alphabetic';
}

function drawGem(gem) {
  const c = cellCenter(gem);
  const size = cellSize();
  const bob = Math.sin(game.frame / 14 + gem.x * 2 + gem.y) * size * 0.05;
  ctx.save();
  ctx.translate(c.x, c.y + bob);
  ctx.rotate(Math.PI / 4);
  const r = size * 0.2;
  const grad = ctx.createLinearGradient(-r, -r, r, r);
  grad.addColorStop(0, '#b8f4ff'); grad.addColorStop(0.5, '#2fb9d8'); grad.addColorStop(1, '#157a9e');
  ctx.fillStyle = grad;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.strokeStyle = '#e8fbff'; ctx.lineWidth = 1.6; ctx.strokeRect(-r, -r, r * 2, r * 2);
  ctx.restore();
}

function drawBrassKey(key) {
  const c = cellCenter(key);
  const size = cellSize();
  const glow = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, size * 0.85);
  glow.addColorStop(0, 'rgba(255,205,70,0.75)');
  glow.addColorStop(1, 'rgba(255,205,70,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(c.x, c.y, size * 0.85, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#a86e00'; ctx.lineWidth = Math.max(3, size * 0.11); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(c.x - size * 0.14, c.y - size * 0.1, size * 0.17, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(c.x - size * 0.02, c.y + size * 0.02);
  ctx.lineTo(c.x + size * 0.3, c.y + size * 0.3);
  ctx.moveTo(c.x + size * 0.18, c.y + size * 0.18);
  ctx.lineTo(c.x + size * 0.3, c.y + size * 0.08);
  ctx.moveTo(c.x + size * 0.28, c.y + size * 0.28);
  ctx.lineTo(c.x + size * 0.4, c.y + size * 0.18);
  ctx.stroke();
}

function drawGate() {
  if (game.gateOpen) return;
  const o = mazeOrigin();
  const size = o.size;
  const x = o.x + game.gate.x * size;
  const y = o.y + game.gate.y * size;
  ctx.fillStyle = '#5a3a1a';
  ctx.fillRect(x + size * 0.08, y + size * 0.08, size * 0.84, size * 0.84);
  ctx.strokeStyle = '#2e1c08'; ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(x + size * 0.08 + i * size * 0.21, y + size * 0.08);
    ctx.lineTo(x + size * 0.08 + i * size * 0.21, y + size * 0.92);
    ctx.stroke();
  }
  const c = cellCenter(game.gate);
  ctx.fillStyle = '#ffd970';
  ctx.beginPath(); ctx.arc(c.x, c.y, size * 0.17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5a3a1a';
  ctx.beginPath(); ctx.arc(c.x, c.y - size * 0.03, size * 0.06, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(c.x - size * 0.03, c.y, size * 0.06, size * 0.1);
}

function drawExitArch() {
  const c = cellCenter(game.exit);
  const size = cellSize();
  const pulse = 0.75 + 0.25 * Math.sin(game.frame / 16);
  const glow = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, size * 1.7);
  glow.addColorStop(0, 'rgba(255,215,90,' + (0.85 * pulse) + ')');
  glow.addColorStop(1, 'rgba(255,215,90,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(c.x, c.y, size * 1.7, 0, Math.PI * 2); ctx.fill();
  // beacon beam
  const beam = ctx.createLinearGradient(c.x, c.y - size * 3.4, c.x, c.y);
  beam.addColorStop(0, 'rgba(255,225,130,0)');
  beam.addColorStop(1, 'rgba(255,225,130,0.5)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(c.x - size * 0.12, c.y - size * 0.4);
  ctx.lineTo(c.x + size * 0.12, c.y - size * 0.4);
  ctx.lineTo(c.x + size * 0.42, c.y - size * 3.4);
  ctx.lineTo(c.x - size * 0.42, c.y - size * 3.4);
  ctx.closePath(); ctx.fill();
  // arch
  ctx.strokeStyle = '#b8860b';
  ctx.lineWidth = Math.max(4, size * 0.15);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(c.x - size * 0.34, c.y + size * 0.42);
  ctx.lineTo(c.x - size * 0.34, c.y - size * 0.05);
  ctx.arc(c.x, c.y - size * 0.05, size * 0.34, Math.PI, 0);
  ctx.lineTo(c.x + size * 0.34, c.y + size * 0.42);
  ctx.stroke();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(c.x, c.y - size * 0.42, size * 0.11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7a5200';
  ctx.font = '700 ' + Math.max(11, Math.round(size * 0.3)) + 'px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('EXIT', c.x, c.y + size * 0.72);
}

function drawKeeper() {
  const o = mazeOrigin();
  const size = o.size;
  const x = o.x + (game.player.px + 0.5) * size;
  const y = o.y + (game.player.py + 0.5) * size;
  const bob = game.player.moving ? Math.sin(game.frame / 4) * size * 0.045 : 0;
  const glow = ctx.createRadialGradient(x, y, 2, x, y, size * 1.25);
  glow.addColorStop(0, 'rgba(255,190,80,0.55)');
  glow.addColorStop(1, 'rgba(255,190,80,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, size * 1.25, 0, Math.PI * 2); ctx.fill();
  // cloak
  ctx.fillStyle = '#7a2e5a';
  ctx.beginPath();
  ctx.moveTo(x, y - size * 0.42 + bob);
  ctx.quadraticCurveTo(x + size * 0.36, y - size * 0.1 + bob, x + size * 0.3, y + size * 0.42);
  ctx.lineTo(x - size * 0.3, y + size * 0.42);
  ctx.quadraticCurveTo(x - size * 0.36, y - size * 0.1 + bob, x, y - size * 0.42 + bob);
  ctx.fill();
  // face + hood
  ctx.fillStyle = '#ffd9b0';
  ctx.beginPath(); ctx.arc(x, y - size * 0.2 + bob, size * 0.19, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#5c1f44'; ctx.lineWidth = Math.max(3, size * 0.09);
  ctx.beginPath(); ctx.arc(x, y - size * 0.2 + bob, size * 0.23, Math.PI * 0.95, Math.PI * 2.05); ctx.stroke();
  ctx.fillStyle = '#2b1a12';
  const look = game.player.facing * size * 0.05;
  ctx.beginPath(); ctx.arc(x - size * 0.07 + look, y - size * 0.2 + bob, size * 0.028, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + size * 0.07 + look, y - size * 0.2 + bob, size * 0.028, 0, Math.PI * 2); ctx.fill();
  // lantern in hand
  const lx = x + game.player.facing * size * 0.4;
  const ly = y + size * 0.08 + bob;
  ctx.strokeStyle = '#3a2a10'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x + game.player.facing * size * 0.2, y + size * 0.02 + bob); ctx.lineTo(lx, ly - size * 0.14); ctx.stroke();
  ctx.fillStyle = '#ffca4d';
  roundRect(lx - size * 0.11, ly - size * 0.14, size * 0.22, size * 0.3, 4); ctx.fill();
  ctx.strokeStyle = '#7a5200'; ctx.stroke();
}

function drawSentinel(sentinel) {
  const o = mazeOrigin();
  const size = o.size;
  const x = o.x + (sentinel.px + 0.5) * size;
  const y = o.y + (sentinel.py + 0.5) * size;
  const hover = Math.sin(game.frame / 10 + sentinel.px * 3) * size * 0.05;
  ctx.fillStyle = 'rgba(20,16,40,0.35)';
  ctx.beginPath(); ctx.ellipse(x, y + size * 0.4, size * 0.3, size * 0.1, 0, 0, Math.PI * 2); ctx.fill();
  // hooded wraith body
  const grad = ctx.createLinearGradient(x, y - size * 0.45, x, y + size * 0.45);
  grad.addColorStop(0, '#3b2d63'); grad.addColorStop(1, '#171233');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x, y - size * 0.46 + hover);
  ctx.quadraticCurveTo(x + size * 0.38, y - size * 0.2 + hover, x + size * 0.3, y + size * 0.3 + hover);
  for (let i = 0; i < 4; i++) {
    const wx = x + size * 0.3 - i * size * 0.2;
    ctx.lineTo(wx - size * 0.1, y + size * 0.44 + hover);
    ctx.lineTo(wx - size * 0.2, y + size * 0.3 + hover);
  }
  ctx.quadraticCurveTo(x - size * 0.38, y - size * 0.2 + hover, x, y - size * 0.46 + hover);
  ctx.fill();
  // glowing eyes
  const look = sentinel.facing * size * 0.05;
  ctx.fillStyle = '#ff5a4d';
  ctx.beginPath(); ctx.arc(x - size * 0.11 + look, y - size * 0.18 + hover, size * 0.055, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + size * 0.11 + look, y - size * 0.18 + hover, size * 0.055, 0, Math.PI * 2); ctx.fill();
}

function drawPanel() {
  ctx.fillStyle = 'rgba(18,24,52,0.92)';
  roundRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 16); ctx.fill();
  ctx.strokeStyle = '#c9a44c'; ctx.lineWidth = 2; ctx.stroke();
  const spec = LEVELS[game.levelIndex];
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd970';
  ctx.font = '700 25px Georgia, serif';
  ctx.fillText('⏱ TIME   ' + formatTime(game.seconds), PANEL.x + 24, PANEL.y + 46);
  ctx.fillStyle = '#f4ecd8';
  ctx.font = '600 21px Georgia, serif';
  ctx.fillText('👣 Steps      ' + game.steps, PANEL.x + 24, PANEL.y + 84);
  ctx.fillText('◆ Gems       ' + game.gemsTaken + ' / ' + spec.gems, PANEL.x + 24, PANEL.y + 118);
  ctx.fillText('🗝 Brass key  ' + (game.hasKey ? 'in hand' : game.key.taken ? 'used' : 'hidden'), PANEL.x + 24, PANEL.y + 152);
  ctx.fillText('⛩ Gate       ' + (game.gateOpen ? 'open' : 'locked'), PANEL.x + 24, PANEL.y + 186);
  ctx.fillText('👁 Caught     ' + game.catches + '×  (+5s each)', PANEL.x + 24, PANEL.y + 220);
  // dash meter
  ctx.fillStyle = '#9fb2e8';
  ctx.font = '600 17px Georgia, serif';
  ctx.fillText('Dash (Space)', PANEL.x + 24, PANEL.y + 254);
  ctx.fillStyle = '#26315e';
  roundRect(PANEL.x + 24, PANEL.y + 264, PANEL.w - 48, 14, 7); ctx.fill();
  ctx.fillStyle = game.dashCooldown <= 0 ? '#ffd970' : '#7a6a35';
  const dashReady = 1 - game.dashCooldown / 2.4;
  roundRect(PANEL.x + 24, PANEL.y + 264, (PANEL.w - 48) * dashReady, 14, 7); ctx.fill();

  drawMinimap(PANEL.x + 24, PANEL.y + 300, PANEL.w - 48, 196);

  ctx.fillStyle = '#cfd8ff';
  ctx.font = '17px Georgia, serif';
  const lines = [
    'WASD / arrows — walk',
    'Click a corridor — auto-walk',
    'Space — dash past sentinels',
    'P pause · R restart',
  ];
  lines.forEach((line, i) => ctx.fillText(line, PANEL.x + 24, PANEL.y + 536 + i * 26));
}

function drawMinimap(x, y, w, h) {
  ctx.fillStyle = '#ffe9b0';
  ctx.font = '700 18px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('Map — fills as you explore', x, y - 8);
  ctx.fillStyle = '#101736';
  roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = '#54619e'; ctx.lineWidth = 1.5; ctx.stroke();
  const cw = w / game.maze.cols;
  const ch = h / game.maze.rows;
  for (const cell of game.maze.cells) {
    if (!game.explored.has(cellKey(cell.x, cell.y))) continue;
    ctx.fillStyle = '#e8d194';
    ctx.fillRect(x + cell.x * cw + 0.5, y + cell.y * ch + 0.5, cw - 1, ch - 1);
  }
  const dot = (cell, colour, r) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x + (cell.x + 0.5) * cw, y + (cell.y + 0.5) * ch, r, 0, Math.PI * 2);
    ctx.fill();
  };
  if (game.explored.has(cellKey(game.exit.x, game.exit.y))) dot(game.exit, '#ffb400', 5);
  if (!game.key.taken && game.explored.has(cellKey(game.key.x, game.key.y))) dot(game.key, '#a86e00', 4);
  for (const sentinel of game.sentinels) {
    if (game.explored.has(cellKey(sentinel.cell.x, sentinel.cell.y))) dot(sentinel.cell, '#ff5a4d', 4);
  }
  dot(game.player.cell, '#7a2e5a', 5.5);
  ctx.strokeStyle = '#fff8e0'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x + (game.player.cell.x + 0.5) * cw, y + (game.player.cell.y + 0.5) * ch, 5.5, 0, Math.PI * 2);
  ctx.stroke();
  const pct = Math.round(100 * game.explored.size / game.maze.cells.length);
  ctx.fillStyle = '#9fb2e8';
  ctx.font = '600 15px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText(pct + '%', x + w, y - 8);
  ctx.textAlign = 'left';
}

function drawMessage() {
  if (performance.now() > game.messageUntil || !game.message) return;
  ctx.font = 'italic 600 21px Georgia, serif';
  const width = ctx.measureText(game.message).width + 44;
  const x = (906 - width) / 2 + 20;
  ctx.fillStyle = 'rgba(12,16,38,0.88)';
  roundRect(x, 726, width, 42, 12); ctx.fill();
  ctx.strokeStyle = '#c9a44c'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#ffe9b0';
  ctx.textAlign = 'center';
  ctx.fillText(game.message, x + width / 2, 754);
}

function drawOverlayPanel(title, lines, footer) {
  ctx.fillStyle = 'rgba(8,10,26,0.72)';
  ctx.fillRect(0, 0, 1280, 800);
  ctx.fillStyle = 'rgba(20,26,56,0.97)';
  roundRect(340, 190, 600, 420, 20); ctx.fill();
  ctx.strokeStyle = '#ffd970'; ctx.lineWidth = 3; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd970';
  ctx.font = '700 46px Georgia, serif';
  ctx.fillText(title, 640, 272);
  ctx.fillStyle = '#f4ecd8';
  ctx.font = '23px Georgia, serif';
  lines.forEach((line, i) => ctx.fillText(line, 640, 336 + i * 40));
  ctx.fillStyle = '#9fb2e8';
  ctx.font = 'italic 600 21px Georgia, serif';
  ctx.fillText(footer, 640, 556);
}

function drawTitle() {
  drawOverlayPanel('✦ LUMEN LABYRINTH ✦', [
    "You are the Lantern Keeper, lost in five",
    'hedge-walled labyrinths at dusk.',
    '',
    'Find the brass key · open the gate ·',
    'reach the golden arch before the',
    'sentinels catch you. Gems reward detours.',
    'Your parchment map fills as you explore.',
  ], 'Press Enter or click to begin the escape');
}

function drawWon() {
  const spec = LEVELS[game.levelIndex];
  const stars = '★'.repeat(game.stars) + '☆'.repeat(3 - game.stars);
  drawOverlayPanel('✦ LEVEL CLEAR ✦', [
    LEVELS[game.levelIndex].name + ' — escaped!',
    '',
    'Time  ' + formatTime(game.seconds) + '      Steps  ' + game.steps,
    'Gems  ' + game.gemsTaken + ' / ' + spec.gems + '      Caught  ' + game.catches + '×',
    '',
    stars,
  ], 'Press Enter for Level ' + (game.levelIndex + 2) + ': ' + LEVELS[game.levelIndex + 1].name);
}

function drawFinished() {
  drawOverlayPanel('🏆 THE GILDED HEART 🏆', [
    'The Lantern Keeper walks free at dawn.',
    '',
    'Total time   ' + formatTime(game.totalSeconds),
    'Total steps  ' + game.totalSteps,
    'Gems found   ' + game.totalGems,
    '',
    '★★★',
  ], 'Press Enter to play again');
}

function render() {
  drawBackground();
  drawHeader();
  drawMaze();
  drawPanel();
  drawMessage();
  if (game.mode === 'title') drawTitle();
  else if (game.mode === 'won') drawWon();
  else if (game.mode === 'finished') drawFinished();
  else if (game.mode === 'paused') {
    drawOverlayPanel('Paused', ['The lantern waits.'], 'Press P to resume');
  }
}

// Deterministic screenshot scenes: ?shot=1..4 stages a real mid-game state.
function stageScreenshotScene(which) {
  if (which === 1) {
    startLevel(1);
    game.mode = 'playing';
    const route = findPath(game.maze, game.start, game.key, null) || [];
    const midway = route[Math.floor(route.length * 0.62)] || game.start;
    route.slice(0, Math.floor(route.length * 0.62)).forEach((cell) => {
      revealAround(cell);
      game.trail.push({ x: cell.x, y: cell.y });
    });
    game.player.cell = midway;
    game.player.px = midway.x; game.player.py = midway.y;
    game.seconds = 74; game.steps = 58; game.gemsTaken = 4;
    game.gems.slice(0, 4).forEach((gem) => { gem.taken = true; });
    revealAround(game.exit);
    say('Brass key glints ahead — sentinels patrol the court.');
  } else if (which === 2) {
    startLevel(0);
    game.mode = 'title';
  } else if (which === 3) {
    startLevel(2);
    game.mode = 'playing';
    const route = findPath(game.maze, game.start, game.gate, null) || [];
    const nearGate = route[Math.max(0, route.length - 6)] || game.start;
    route.forEach((cell) => { revealAround(cell); game.trail.push({ x: cell.x, y: cell.y }); });
    game.player.cell = nearGate;
    game.player.px = nearGate.x; game.player.py = nearGate.y;
    game.key.taken = true; game.hasKey = true;
    game.seconds = 167; game.steps = 141; game.gemsTaken = 7; game.catches = 1;
    game.gems.slice(0, 7).forEach((gem) => { gem.taken = true; });
    revealAround(game.exit);
    say('Key in hand — dash past the sentinel to the gate!');
  } else if (which === 4) {
    startLevel(1);
    const route = findPath(game.maze, game.start, game.exit, null) || [];
    route.forEach((cell) => { revealAround(cell); game.trail.push({ x: cell.x, y: cell.y }); });
    game.player.cell = game.exit;
    game.player.px = game.exit.x; game.player.py = game.exit.y;
    game.key.taken = true; game.gateOpen = true;
    game.seconds = 118; game.steps = 96; game.gemsTaken = 8; game.catches = 0;
    game.gems.slice(0, 8).forEach((gem) => { gem.taken = true; });
    game.stars = 3;
    game.mode = 'won';
  }
}

startLevel(0);
game.mode = 'title';
const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) stageScreenshotScene(Number(shotParam));

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
