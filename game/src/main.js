// Lantern Hollow — The Sunken Maze.
// You are the lantern keeper of a mossy hollow that rearranges itself every
// night. Gather every moon shard to wake the golden EXIT portal, mind your
// lantern oil, mark your way with chalk, and do not let a wisp touch you.
//
// This module owns the game state and rules; rendering lives in render.js
// and minimap.js, generation in maze.js, sound in audio.js, input in
// input.js and screenshot presets in shots.js.

import { TUNING, difficultyById, formatClock, levelShape } from './config.js';
import { makeRng, freshSeed } from './random.js';
import {
  bfsFrom, canStep, cellKey, farthestCell, findPath, generateMaze,
  openNeighbours, spreadCells,
} from './maze.js';
import { SoundBank } from './audio.js';
import { computeView, drawScene, lanternRadius } from './render.js';
import { drawMinimap } from './minimap.js';
import { attachInput } from './input.js';
import { applyShotPreset, parseShotParams } from './shots.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const minimapCanvas = document.getElementById('minimap');
const minimapCtx = minimapCanvas.getContext('2d');
const sound = new SoundBank();

const ui = {
  message: document.getElementById('message'),
  time: document.getElementById('statTime'),
  steps: document.getElementById('statSteps'),
  shards: document.getElementById('statShards'),
  level: document.getElementById('statLevel'),
  oilFill: document.getElementById('oilFill'),
  oilText: document.getElementById('oilText'),
  flareButton: document.getElementById('flareButton'),
  chalkButton: document.getElementById('chalkButton'),
  compassButton: document.getElementById('compassButton'),
  flareCount: document.getElementById('flareCount'),
  chalkCount: document.getElementById('chalkCount'),
  pauseButton: document.getElementById('pauseButton'),
  restartButton: document.getElementById('restartButton'),
  muteButton: document.getElementById('muteButton'),
  bestLine: document.getElementById('bestLine'),
  overlay: document.getElementById('overlay'),
  overlayKicker: document.getElementById('overlayKicker'),
  overlayTitle: document.getElementById('overlayTitle'),
  overlayBody: document.getElementById('overlayBody'),
  overlayStats: document.getElementById('overlayStats'),
  overlayStars: document.getElementById('overlayStars'),
  overlayButtons: document.getElementById('overlayButtons'),
  difficultyButtons: [...document.querySelectorAll('[data-difficulty]')],
};

let state = null;
let heldDirection = null;
let animTime = 0;
let lastFrameAt = performance.now();
let bumpCooldown = 0;

// ---------------------------------------------------------------- state setup

function loadBest(difficultyId) {
  try {
    const raw = window.localStorage.getItem('lantern-hollow-best-' + difficultyId);
    const value = raw === null ? null : Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function saveBest(difficultyId, seconds) {
  try {
    const previous = loadBest(difficultyId);
    if (previous === null || seconds < previous) {
      window.localStorage.setItem('lantern-hollow-best-' + difficultyId, String(Math.round(seconds)));
    }
  } catch {
    // Storage may be unavailable (private mode, sandboxed frame): best
    // times are a nicety, never a reason to break the game.
  }
}

function newRun(difficultyId, level, seed) {
  const difficulty = difficultyById(difficultyId);
  const shape = levelShape(difficulty, level);
  const rng = makeRng(seed + ':' + difficultyId + ':' + level);
  const maze = generateMaze(shape.cols, shape.rows, rng);
  const start = { x: 0, y: maze.rows - 1 };
  const exitCell = farthestCell(maze, start.x, start.y);
  const exit = { x: exitCell.x, y: exitCell.y };
  const solution = findPath(maze, start.x, start.y, exit.x, exit.y);

  const shardCells = spreadCells(maze, rng, shape.shards, [start, exit], 5);
  const shards = shardCells.map((cell) => ({ x: cell.x, y: cell.y, taken: false }));

  // Checkpoints sit along the true route, so a wisp never sends you all
  // the way home once you have pushed deep into the hollow.
  const checkpoints = [];
  for (const fraction of [0.3, 0.55, 0.8]) {
    const cell = solution[Math.floor(solution.length * fraction)];
    if (!cell) continue;
    if (shards.some((s) => s.x === cell.x && s.y === cell.y)) continue;
    if (checkpoints.some((c) => c.x === cell.x && c.y === cell.y)) continue;
    checkpoints.push({ x: cell.x, y: cell.y, lit: false });
  }

  const reserved = new Set([
    cellKey(start.x, start.y), cellKey(exit.x, exit.y),
    ...shards.map((s) => cellKey(s.x, s.y)),
    ...checkpoints.map((c) => cellKey(c.x, c.y)),
  ]);
  const thorns = new Set();
  const thornTarget = Math.floor(maze.cols * maze.rows * difficulty.thornRate);
  let guard = 0;
  while (thorns.size < thornTarget && guard++ < thornTarget * 30) {
    const x = Math.floor(rng() * maze.cols);
    const y = Math.floor(rng() * maze.rows);
    const key = cellKey(x, y);
    if (reserved.has(key) || thorns.has(key)) continue;
    if (Math.abs(x - start.x) + Math.abs(y - start.y) <= 2) continue;
    thorns.add(key);
  }

  const oilCells = spreadCells(maze, rng, TUNING.oilDropsPerMaze, [start, exit, ...shards], 4)
    .filter((cell) => !thorns.has(cellKey(cell.x, cell.y)));
  const oilDrops = oilCells.map((cell) => ({ x: cell.x, y: cell.y, taken: false }));

  const wispCells = spreadCells(maze, rng, shape.wisps, [start, exit], 7);
  const wisps = wispCells.map((cell, i) => ({
    cx: cell.x, cy: cell.y, px: cell.x, py: cell.y,
    target: null, phase: i * 2.3, lastDir: null,
  }));

  const fireflies = [];
  for (let i = 0; i < 26; i++) {
    fireflies.push({
      x: rng() * maze.cols, y: rng() * maze.rows,
      phase: rng() * Math.PI * 2, speed: 0.35 + rng() * 0.5,
    });
  }

  state = {
    difficulty, difficultyId, level, seed, maze, start, exit, shards,
    shardsNeeded: shards.length, shardsCollected: 0,
    checkpoints, lastCheckpoint: null, thorns, oilDrops, wisps, fireflies,
    sparks: [], explored: new Set(), chalkMarks: new Set(),
    player: {
      cx: start.x, cy: start.y, px: start.x, py: start.y,
      target: null, pathQueue: [], facing: 'e', moving: false,
    },
    phase: 'start',
    elapsed: 0, steps: 0, penalty: 0, oil: 100,
    flaresLeft: difficulty.flares, chalkLeft: difficulty.chalk,
    flareTimer: 0, compassTimer: 0, compassCooldownLeft: 0,
    compassAngle: null, compassLabel: '',
    invulnerableTimer: 0, lastThornKey: null,
    parSeconds: Math.round(solution.length * 1.25 + shards.length * 20),
    best: loadBest(difficultyId),
    message: 'Gather the moon shards, then reach the golden EXIT.',
    shotMode: false, frozenAnimTime: 0,
    view: null,
  };
  state.view = computeView(canvas, maze);
  revealAroundPlayer();
  return state;
}

function setMessage(text) {
  state.message = text;
  ui.message.textContent = text;
}

// ---------------------------------------------------------------- exploration

function revealRadius(cx, cy, radius) {
  const { maze } = state;
  const minX = Math.max(0, Math.floor(cx - radius));
  const maxX = Math.min(maze.cols - 1, Math.ceil(cx + radius));
  const minY = Math.max(0, Math.floor(cy - radius));
  const maxY = Math.min(maze.rows - 1, Math.ceil(cy + radius));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (Math.hypot(x - cx, y - cy) <= radius) state.explored.add(cellKey(x, y));
    }
  }
}

function revealAroundPlayer() {
  revealRadius(state.player.px, state.player.py, lanternRadius(state) + 0.4);
}

function spawnSparks(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.6 + Math.random() * 1.6;
    state.sparks.push({
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 0.5,
      life: 0.7 + Math.random() * 0.5, color,
    });
  }
}

// ---------------------------------------------------------------- cell events

function addPenalty(seconds, reason) {
  state.penalty += seconds;
  state.elapsed += seconds;
  setMessage(reason + ' (+' + seconds + 's penalty)');
}

function onEnterCell(x, y) {
  revealAroundPlayer();
  const key = cellKey(x, y);

  for (const checkpoint of state.checkpoints) {
    if (!checkpoint.lit && checkpoint.x === x && checkpoint.y === y) {
      checkpoint.lit = true;
      state.lastCheckpoint = checkpoint;
      sound.checkpointLit();
      spawnSparks(x, y, '#ffd166', 14);
      setMessage('Checkpoint lantern lit — a wisp will return you here.');
    }
  }

  for (const shard of state.shards) {
    if (!shard.taken && shard.x === x && shard.y === y) {
      shard.taken = true;
      state.shardsCollected++;
      spawnSparks(x, y, '#9be7ff', 18);
      if (state.shardsCollected >= state.shardsNeeded) {
        sound.portalUnlocked();
        setMessage('All moon shards gathered — the golden EXIT portal is OPEN!');
      } else {
        sound.pickupShard();
        const left = state.shardsNeeded - state.shardsCollected;
        setMessage('Moon shard gathered! ' + left + (left === 1 ? ' shard' : ' shards') + ' still hidden in the dark.');
      }
    }
  }

  for (const drop of state.oilDrops) {
    if (!drop.taken && drop.x === x && drop.y === y) {
      drop.taken = true;
      state.oil = Math.min(100, state.oil + TUNING.oilDropAmount);
      sound.pickupOil();
      spawnSparks(x, y, '#f4a259', 12);
      setMessage('Lantern oil topped up — the light pushes the dark back.');
    }
  }

  if (state.thorns.has(key)) {
    if (state.lastThornKey !== key) {
      state.lastThornKey = key;
      sound.thornSting();
      spawnSparks(x, y, '#e56aa0', 10);
      addPenalty(TUNING.thornPenaltySeconds, 'Thorn mire! The barbs snag your cloak and slow your steps');
    }
  } else {
    state.lastThornKey = null;
  }

  if (x === state.exit.x && y === state.exit.y) {
    if (state.shardsCollected >= state.shardsNeeded) {
      winLevel();
    } else {
      const left = state.shardsNeeded - state.shardsCollected;
      sound.bump();
      setMessage('The portal is asleep. It needs ' + left + ' more moon ' + (left === 1 ? 'shard.' : 'shards.'));
    }
  }
}

// ---------------------------------------------------------------- movement

const DIR_VECTORS = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };

function chooseNextPlayerCell() {
  const { player, maze } = state;
  while (player.pathQueue.length) {
    const next = player.pathQueue.shift();
    if (Math.abs(next.x - player.cx) + Math.abs(next.y - player.cy) === 1) return next;
  }
  if (heldDirection && canStep(maze, player.cx, player.cy, heldDirection)) {
    const [dx, dy] = DIR_VECTORS[heldDirection];
    player.facing = heldDirection;
    return { x: player.cx + dx, y: player.cy + dy };
  }
  if (heldDirection && bumpCooldown <= 0) {
    sound.bump();
    bumpCooldown = 0.35;
  }
  return null;
}

function updatePlayer(dt) {
  const { player } = state;
  let remaining = dt;
  let safety = 0;
  while (remaining > 0 && safety++ < 6) {
    if (!player.target) {
      player.target = chooseNextPlayerCell();
      player.moving = Boolean(player.target);
      if (!player.target) break;
      if (player.target.x > player.cx) player.facing = 'e';
      if (player.target.x < player.cx) player.facing = 'w';
    }
    const onThorn = state.thorns.has(cellKey(player.cx, player.cy));
    const speed = TUNING.playerCellsPerSecond * (onThorn ? TUNING.thornSlowFactor : 1);
    const dx = player.target.x - player.px;
    const dy = player.target.y - player.py;
    const distance = Math.hypot(dx, dy);
    const travel = speed * remaining;
    if (travel >= distance) {
      remaining -= distance / speed;
      player.px = player.target.x;
      player.py = player.target.y;
      player.cx = player.target.x;
      player.cy = player.target.y;
      player.target = null;
      state.steps++;
      if (state.steps % 2 === 0) sound.step();
      onEnterCell(player.cx, player.cy);
      if (state.phase !== 'playing') { player.moving = false; return; }
    } else {
      player.px += (dx / distance) * travel;
      player.py += (dy / distance) * travel;
      remaining = 0;
    }
  }
  revealAroundPlayer();
}

function updateWisps(dt) {
  const { maze, player } = state;
  const speed = 2.1 + state.level * 0.12 + (state.difficultyId === 'hard' ? 0.35 : 0);
  for (const wisp of state.wisps) {
    if (!wisp.target) {
      const options = openNeighbours(maze, wisp.cx, wisp.cy);
      if (!options.length) continue;
      // Wisps drift, but if the keeper is close they lean toward the light.
      const { distance } = bfsFrom(maze, player.cx, player.cy);
      const myDistance = distance.get(cellKey(wisp.cx, wisp.cy)) ?? 99;
      let chosen = null;
      if (myDistance <= 7 && Math.random() < 0.55) {
        chosen = options.slice().sort((a, b) =>
          (distance.get(cellKey(a.x, a.y)) ?? 99) - (distance.get(cellKey(b.x, b.y)) ?? 99))[0];
      } else {
        const forward = options.filter((o) => o.dir !== wisp.lastDir);
        const pool = forward.length ? forward : options;
        chosen = pool[Math.floor(Math.random() * pool.length)];
      }
      wisp.lastDir = { n: 's', s: 'n', e: 'w', w: 'e' }[chosen.dir];
      wisp.target = { x: chosen.x, y: chosen.y };
    }
    const dx = wisp.target.x - wisp.px;
    const dy = wisp.target.y - wisp.py;
    const distance = Math.hypot(dx, dy);
    const travel = speed * dt;
    if (travel >= distance) {
      wisp.px = wisp.target.x;
      wisp.py = wisp.target.y;
      wisp.cx = wisp.target.x;
      wisp.cy = wisp.target.y;
      wisp.target = null;
    } else {
      wisp.px += (dx / distance) * travel;
      wisp.py += (dy / distance) * travel;
    }
  }

  if (state.invulnerableTimer > 0) return;
  for (const wisp of state.wisps) {
    if (Math.hypot(wisp.px - player.px, wisp.py - player.py) < 0.55) {
      sound.wispCatch();
      spawnSparks(player.px, player.py, '#7fd4ff', 20);
      const home = state.lastCheckpoint || state.start;
      player.cx = home.x;
      player.cy = home.y;
      player.px = home.x;
      player.py = home.y;
      player.target = null;
      player.pathQueue = [];
      state.invulnerableTimer = 2.5;
      revealAroundPlayer();
      addPenalty(
        TUNING.wispPenaltySeconds,
        state.lastCheckpoint
          ? 'A wisp caught you! You wake beside your checkpoint lantern'
          : 'A wisp caught you! You wake back at the hollow entrance',
      );
      break;
    }
  }
}

// ---------------------------------------------------------------- tools

function useFlare() {
  if (state.phase !== 'playing') return;
  if (state.flaresLeft <= 0) { setMessage('No flares left — chalk and compass must see you home.'); return; }
  state.flaresLeft--;
  state.oil = Math.max(0, state.oil - TUNING.flareOilCost);
  state.flareTimer = 3.5;
  revealRadius(state.player.px, state.player.py, TUNING.flareRadiusCells + 0.4);
  sound.flareWhoosh();
  spawnSparks(state.player.px, state.player.py, '#fff3c4', 22);
  setMessage('Flare lit! Every corridor around you is inked onto the map.');
}

function useChalk() {
  if (state.phase !== 'playing') return;
  const key = cellKey(state.player.cx, state.player.cy);
  if (state.chalkMarks.has(key)) { setMessage('This spot already carries your chalk mark.'); return; }
  if (state.chalkLeft <= 0) { setMessage('Out of chalk — trust the map and your memory.'); return; }
  state.chalkLeft--;
  state.chalkMarks.add(key);
  sound.chalkMark();
  setMessage('Chalk mark left. Follow your marks if the hollow turns you around.');
}

function useCompass() {
  if (state.phase !== 'playing') return;
  if (state.compassCooldownLeft > 0) {
    setMessage('The compass needle is still settling (' + Math.ceil(state.compassCooldownLeft) + 's).');
    return;
  }
  const remaining = state.shards.filter((s) => !s.taken);
  const { distance } = bfsFrom(state.maze, state.player.cx, state.player.cy);
  let target = state.exit;
  let label = 'EXIT →';
  if (remaining.length) {
    target = remaining.slice().sort((a, b) =>
      (distance.get(cellKey(a.x, a.y)) ?? 999) - (distance.get(cellKey(b.x, b.y)) ?? 999))[0];
    label = 'SHARD →';
  }
  state.compassAngle = Math.atan2(target.y - state.player.py, target.x - state.player.px);
  state.compassLabel = label;
  state.compassTimer = TUNING.compassArrowSeconds;
  state.compassCooldownLeft = state.difficulty.compassCooldown;
  sound.compassPing();
  const stepsAway = distance.get(cellKey(target.x, target.y));
  setMessage(
    'Compass pulse: the nearest ' + (remaining.length ? 'moon shard' : 'EXIT portal') +
    ' lies ' + stepsAway + ' steps away, as the corridors wind.',
  );
}

// ---------------------------------------------------------------- flow / overlay

function overlayButton(label, primary, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  if (primary) button.className = 'primary';
  button.addEventListener('click', () => { sound.ensureStarted(); sound.click(); onClick(); });
  return button;
}

function showOverlay({ kicker, title, bodyHtml, stars, stats, buttons }) {
  ui.overlayKicker.textContent = kicker;
  ui.overlayTitle.textContent = title;
  ui.overlayBody.innerHTML = bodyHtml;
  ui.overlayStars.style.display = stars ? 'block' : 'none';
  ui.overlayStars.textContent = stars || '';
  ui.overlayStats.style.display = stats ? 'flex' : 'none';
  ui.overlayStats.innerHTML = stats
    ? stats.map((s) => '<div class="stat"><div class="statValue">' + s.value +
      '</div><div class="statLabel">' + s.label + '</div></div>').join('')
    : '';
  ui.overlayButtons.replaceChildren(...buttons);
  ui.overlay.classList.add('visible');
}

function hideOverlay() {
  ui.overlay.classList.remove('visible');
}

function showStart() {
  state.phase = 'start';
  showOverlay({
    kicker: "A LANTERN-KEEPER'S ERRAND",
    title: 'Lantern Hollow',
    bodyHtml:
      'The sunken maze has swallowed the <span class="shardWord">moon shards</span> again.<br>' +
      'Gather all <b>' + state.shardsNeeded + ' shards</b> to wake the golden <b>EXIT</b> portal, ' +
      'watch your <b>lantern oil</b>, and mind the thorn mire and the wisps.<br>' +
      '<b>WASD / arrows</b> or <b>click</b> to walk · <b>Space</b> flare · <b>C</b> chalk · <b>Q</b> compass',
    buttons: [
      overlayButton('Start exploring', true, startPlaying),
    ],
  });
  setMessage('Gather the moon shards, then reach the golden EXIT.');
}

function startPlaying() {
  state.phase = 'playing';
  hideOverlay();
  setMessage('The hollow stirs. Find ' + state.shardsNeeded + ' moon shards — the map fills as you walk.');
}

function showPause() {
  state.phase = 'paused';
  showOverlay({
    kicker: 'THE LANTERN RESTS',
    title: 'Paused',
    bodyHtml: 'Time <b>' + formatClock(state.elapsed) + '</b> · Steps <b>' + state.steps +
      '</b> · Shards <b>' + state.shardsCollected + ' / ' + state.shardsNeeded + '</b>',
    buttons: [
      overlayButton('Keep exploring', true, () => { state.phase = 'playing'; hideOverlay(); }),
      overlayButton('Restart level', false, () => restartLevel()),
    ],
  });
}

function starRating() {
  if (state.elapsed <= state.parSeconds) return '★★★';
  if (state.elapsed <= state.parSeconds * 1.7) return '★★☆';
  return '★☆☆';
}

function winLevel() {
  state.phase = 'win';
  state.player.pathQueue = [];
  state.player.target = null;
  if (!state.shotMode) sound.winFanfare();
  spawnSparks(state.exit.x, state.exit.y, '#ffd166', 30);
  if (!state.shotMode) {
    saveBest(state.difficultyId, state.elapsed);
    state.best = loadBest(state.difficultyId);
  }
  showOverlay({
    kicker: 'LEVEL ' + state.level + ' CLEAR',
    title: 'The portal sings!',
    stars: starRating(),
    bodyHtml: 'You carried every moon shard home through the dark.' +
      (state.penalty > 0 ? '<br>Penalties added <b>+' + state.penalty + 's</b> to your time.' : '<br>A flawless run — no penalties!'),
    stats: [
      { value: formatClock(state.elapsed), label: 'TIME' },
      { value: String(state.steps), label: 'STEPS' },
      { value: state.shardsCollected + ' / ' + state.shardsNeeded, label: 'SHARDS' },
      { value: Math.round(state.oil) + '%', label: 'OIL LEFT' },
    ],
    buttons: [
      overlayButton('Next level →', true, () => {
        newRun(state.difficultyId, state.level + 1, freshSeed());
        startPlaying();
      }),
      overlayButton('Replay level', false, () => restartLevel()),
    ],
  });
  setMessage('Level clear in ' + formatClock(state.elapsed) + ' — the next hollow is deeper.');
}

function restartLevel() {
  const { difficultyId, level } = state;
  newRun(difficultyId, level, freshSeed());
  startPlaying();
}

function changeDifficulty(difficultyId) {
  const wasStart = state.phase === 'start';
  newRun(difficultyId, 1, freshSeed());
  if (wasStart) showStart();
  else startPlaying();
}

// ---------------------------------------------------------------- HUD

function refreshHud() {
  ui.time.textContent = formatClock(state.elapsed);
  ui.steps.textContent = String(state.steps);
  ui.shards.innerHTML = state.shardsCollected + '<small> / ' + state.shardsNeeded + '</small>';
  ui.level.innerHTML = state.level + '<small> · ' + state.difficulty.label + '</small>';
  const oilPercent = Math.round(state.oil);
  ui.oilText.textContent = state.oil <= 0 ? 'EMPTY — find oil!' : oilPercent + '%';
  ui.oilFill.style.width = Math.max(0, Math.min(100, state.oil)) + '%';
  ui.oilFill.classList.toggle('low', state.oil < 25);
  ui.flareCount.textContent = '×' + state.flaresLeft;
  ui.chalkCount.textContent = '×' + state.chalkLeft;
  ui.flareButton.disabled = state.phase !== 'playing' || state.flaresLeft <= 0;
  ui.chalkButton.disabled = state.phase !== 'playing' || state.chalkLeft <= 0;
  const cooling = state.compassCooldownLeft > 0;
  ui.compassButton.disabled = state.phase !== 'playing' || cooling;
  ui.compassButton.innerHTML = cooling
    ? 'Compass ' + Math.ceil(state.compassCooldownLeft) + 's'
    : 'Compass<span class="key">Q</span>';
  ui.pauseButton.textContent = state.phase === 'paused' ? 'Resume' : 'Pause';
  for (const button of ui.difficultyButtons) {
    button.classList.toggle('selected', button.dataset.difficulty === state.difficultyId);
  }
  ui.bestLine.innerHTML = 'Best ' + state.difficulty.label + ' time: <b>' +
    (state.best === null ? '—' : formatClock(state.best)) + '</b>' +
    ' &nbsp;·&nbsp; Par: <b>' + formatClock(state.parSeconds) + '</b>';
  if (ui.message.textContent !== state.message) ui.message.textContent = state.message;
}

// ---------------------------------------------------------------- update loop

function update(dt) {
  if (state.phase !== 'playing' || state.shotMode) return;
  state.elapsed += dt;
  state.oil = Math.max(0, state.oil - state.difficulty.oilDrainPerSecond * dt);
  if (state.oil === 0 && !state.oilWarned) {
    state.oilWarned = true;
    setMessage('Your lantern sputters out! Vision shrinks — find an oil drop.');
  }
  state.flareTimer = Math.max(0, state.flareTimer - dt);
  state.compassTimer = Math.max(0, state.compassTimer - dt);
  state.compassCooldownLeft = Math.max(0, state.compassCooldownLeft - dt);
  state.invulnerableTimer = Math.max(0, state.invulnerableTimer - dt);
  bumpCooldown = Math.max(0, bumpCooldown - dt);
  updatePlayer(dt);
  if (state.phase === 'playing') updateWisps(dt);
  for (const spark of state.sparks) {
    spark.x += spark.vx * dt;
    spark.y += spark.vy * dt;
    spark.vy += 1.4 * dt;
    spark.life -= dt * 1.3;
  }
  state.sparks = state.sparks.filter((spark) => spark.life > 0);
}

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastFrameAt) / 1000));
  lastFrameAt = now;
  if (!state.shotMode) animTime += dt;
  update(dt);
  const shownTime = state.shotMode ? state.frozenAnimTime : animTime;
  drawScene(ctx, canvas, state, state.view, shownTime);
  drawMinimap(minimapCtx, minimapCanvas, state);
  refreshHud();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- wiring

function handleAction(action) {
  if (action === 'flare') useFlare();
  else if (action === 'chalk') useChalk();
  else if (action === 'compass') useCompass();
  else if (action === 'pause') {
    if (state.phase === 'playing') showPause();
    else if (state.phase === 'paused') { state.phase = 'playing'; hideOverlay(); }
  } else if (action === 'restart') {
    if (state.phase === 'playing' || state.phase === 'paused' || state.phase === 'win') restartLevel();
  } else if (action === 'mute') {
    sound.setMuted(!sound.muted);
    ui.muteButton.textContent = sound.muted ? 'Sound: off' : 'Sound: on';
  } else if (action === 'confirm') {
    if (state.phase === 'start') startPlaying();
    else if (state.phase === 'win') {
      newRun(state.difficultyId, state.level + 1, freshSeed());
      startPlaying();
    } else if (state.phase === 'paused') {
      state.phase = 'playing';
      hideOverlay();
    }
  }
}

function handleCanvasPoint(canvasX, canvasY) {
  if (state.phase !== 'playing') return;
  const { view, maze, player } = state;
  const cellX = Math.floor((canvasX - view.ox) / view.tile);
  const cellY = Math.floor((canvasY - view.oy) / view.tile);
  if (cellX < 0 || cellY < 0 || cellX >= maze.cols || cellY >= maze.rows) return;
  const explored = state.explored.has(cellKey(cellX, cellY));
  const inSight = Math.hypot(cellX - player.px, cellY - player.py) <= lanternRadius(state) + 0.5;
  if (!explored && !inSight) {
    setMessage('That ground is still dark — walk closer or light a flare first.');
    return;
  }
  const from = player.target || player;
  const path = findPath(maze, from.cx ?? from.x, from.cy ?? from.y, cellX, cellY);
  if (!path.length) {
    if (cellX !== player.cx || cellY !== player.cy) setMessage('No open corridor leads there from here.');
    return;
  }
  player.pathQueue = path;
  heldDirection = null;
  sound.click();
  setMessage('Walking the remembered corridors — ' + path.length + ' steps.');
}

attachInput(canvas, {
  onAnyGesture: () => sound.ensureStarted(),
  onDirection: (direction) => {
    heldDirection = direction;
    if (direction && state) state.player.pathQueue = [];
  },
  onAction: handleAction,
  onCanvasPoint: handleCanvasPoint,
});

ui.flareButton.addEventListener('click', () => { sound.ensureStarted(); useFlare(); });
ui.chalkButton.addEventListener('click', () => { sound.ensureStarted(); useChalk(); });
ui.compassButton.addEventListener('click', () => { sound.ensureStarted(); useCompass(); });
ui.pauseButton.addEventListener('click', () => handleAction('pause'));
ui.restartButton.addEventListener('click', () => handleAction('restart'));
ui.muteButton.addEventListener('click', () => handleAction('mute'));
for (const button of ui.difficultyButtons) {
  button.addEventListener('click', () => {
    sound.ensureStarted();
    sound.click();
    if (button.dataset.difficulty !== state.difficultyId) changeDifficulty(button.dataset.difficulty);
  });
}

// ---------------------------------------------------------------- boot

const shotParams = parseShotParams(window.location.search);
if (shotParams) {
  const presets = {
    play: { difficulty: 'medium', level: 2 },
    start: { difficulty: 'medium', level: 1 },
    deep: { difficulty: 'hard', level: 4 },
    win: { difficulty: 'medium', level: 1 },
  };
  const preset = presets[shotParams.shot];
  newRun(preset.difficulty, preset.level, shotParams.seed);
  applyShotPreset(state, shotParams.shot);
  if (state.phase === 'start') showStart();
  else if (state.phase === 'win') winLevel();
  else hideOverlay();
  setMessage(state.message);
} else {
  const seedParam = new URLSearchParams(window.location.search).get('seed');
  newRun('medium', 1, seedParam || freshSeed());
  showStart();
}
refreshHud();
requestAnimationFrame(frame);
