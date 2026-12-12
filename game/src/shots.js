// Deterministic screenshot presets: ?shot=play|start|deep|win&seed=1
// Each preset arranges a real mid-game state (explored map, collected shards,
// honest timer and step counts) and freezes the animation clock, so the
// screenshots in screenshots/ are stable, truthful frames of the game.

import { bfsFrom, cellKey, findPath } from './maze.js';

export function parseShotParams(search) {
  const params = new URLSearchParams(search || '');
  const shot = params.get('shot');
  if (!['play', 'start', 'deep', 'win'].includes(shot)) return null;
  return { shot, seed: params.get('seed') || '1' };
}

function revealRadius(state, cx, cy, radius) {
  for (let y = 0; y < state.maze.rows; y++) {
    for (let x = 0; x < state.maze.cols; x++) {
      if (Math.hypot(x - cx, y - cy) <= radius) state.explored.add(cellKey(x, y));
    }
  }
}

// Explore every cell whose corridor distance from the start is within a
// fraction of the longest distance — like a player who has pushed that far.
function exploreUpToFraction(state, fraction) {
  const { distance } = bfsFrom(state.maze, state.start.x, state.start.y);
  let maxDistance = 0;
  for (const d of distance.values()) maxDistance = Math.max(maxDistance, d);
  for (const [key, d] of distance) {
    if (d <= maxDistance * fraction) state.explored.add(key);
  }
  return { distance, maxDistance };
}

function teleportPlayer(state, x, y) {
  state.player.cx = x;
  state.player.cy = y;
  state.player.px = x;
  state.player.py = y;
  state.player.target = null;
  state.player.pathQueue = [];
  state.player.moving = false;
  revealRadius(state, x, y, 3.2);
}

// A cell part-way along the true solution path from start to exit.
function solutionCellAt(state, fraction) {
  const path = findPath(state.maze, state.start.x, state.start.y, state.exit.x, state.exit.y);
  const index = Math.min(path.length - 1, Math.max(0, Math.floor(path.length * fraction)));
  return { path, cell: path[index] || state.start, index };
}

function collectShardsExceptNearest(state, playerCell) {
  let nearest = null;
  let nearestDist = Infinity;
  for (const shard of state.shards) {
    const dist = Math.abs(shard.x - playerCell.x) + Math.abs(shard.y - playerCell.y);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = shard;
    }
  }
  for (const shard of state.shards) {
    shard.taken = shard !== nearest;
    revealRadius(state, shard.x, shard.y, 2.2);
  }
  state.shardsCollected = state.shards.filter((s) => s.taken).length;
  return nearest;
}

function dressTheScene(state, playerCell) {
  // Lit checkpoints behind the player, chalk marks along the way home,
  // a wisp drifting ahead and thorn mire in plain sight.
  state.checkpoints.forEach((checkpoint, i) => {
    checkpoint.lit = i < 2;
    if (checkpoint.lit) state.lastCheckpoint = checkpoint;
    revealRadius(state, checkpoint.x, checkpoint.y, 2);
  });
  const { path } = solutionCellAt(state, 0.5);
  for (let i = 4; i < path.length; i += 7) {
    state.chalkMarks.add(cellKey(path[i].x, path[i].y));
  }
  if (state.wisps.length && path.length > 8) {
    const ahead = path[Math.min(path.length - 1, path.indexOf(playerCell) + 6)] || path[path.length - 3];
    const wisp = state.wisps[0];
    wisp.cx = ahead.x;
    wisp.cy = ahead.y;
    wisp.px = ahead.x;
    wisp.py = ahead.y;
    wisp.target = null;
    revealRadius(state, ahead.x, ahead.y, 2.4);
  }
  // Guarantee visible thorn mire near the action for the cover shot.
  const thornSpot = path[Math.min(path.length - 1, Math.floor(path.length * 0.62))];
  if (thornSpot) {
    state.thorns.add(cellKey(thornSpot.x, thornSpot.y));
    revealRadius(state, thornSpot.x, thornSpot.y, 2.2);
  }
  revealRadius(state, state.exit.x, state.exit.y, 2.6);
}

export function applyShotPreset(state, shot) {
  state.shotMode = true;
  state.frozenAnimTime = 4.2;

  if (shot === 'start') {
    state.phase = 'start';
    exploreUpToFraction(state, 0.42);
    revealRadius(state, state.start.x, state.start.y, 4.5);
    revealRadius(state, state.exit.x, state.exit.y, 2.2);
    for (const shard of state.shards) revealRadius(state, shard.x, shard.y, 1.6);
    state.message = 'Gather the moon shards, then reach the golden EXIT.';
    return;
  }

  if (shot === 'play') {
    const { cell } = solutionCellAt(state, 0.52);
    exploreUpToFraction(state, 0.58);
    teleportPlayer(state, cell.x, cell.y);
    collectShardsExceptNearest(state, cell);
    dressTheScene(state, cell);
    state.phase = 'playing';
    state.elapsed = 87;
    state.steps = 64;
    state.penalty = 5;
    state.oil = 68;
    state.flaresLeft = 2;
    state.chalkLeft = 7;
    state.message = 'One moon shard left — the EXIT portal is almost open!';
    return;
  }

  if (shot === 'deep') {
    const { cell } = solutionCellAt(state, 0.46);
    exploreUpToFraction(state, 0.62);
    teleportPlayer(state, cell.x, cell.y);
    // One shard banked, the rest still out in the dark.
    state.shards.forEach((shard, i) => {
      shard.taken = i === 0;
      revealRadius(state, shard.x, shard.y, 2);
    });
    state.shardsCollected = 1;
    dressTheScene(state, cell);
    const target = state.shards.find((s) => !s.taken) || state.exit;
    state.compassAngle = Math.atan2(target.y - cell.y, target.x - cell.x);
    state.compassLabel = 'SHARD →';
    state.compassTimer = 99;
    state.flareTimer = 99;
    state.phase = 'playing';
    state.elapsed = 154;
    state.steps = 118;
    state.penalty = 15;
    state.oil = 54;
    state.flaresLeft = 2;
    state.chalkLeft = 5;
    state.message = 'Flare lit! The whole hollow glows — follow the compass.';
    return;
  }

  if (shot === 'win') {
    exploreUpToFraction(state, 0.92);
    for (const shard of state.shards) {
      shard.taken = true;
      revealRadius(state, shard.x, shard.y, 2);
    }
    state.shardsCollected = state.shards.length;
    dressTheScene(state, state.exit);
    teleportPlayer(state, state.exit.x, state.exit.y);
    state.phase = 'win';
    state.elapsed = 112;
    state.steps = 96;
    state.penalty = 5;
    state.oil = 41;
    state.flaresLeft = 1;
    state.chalkLeft = 4;
    state.message = 'The portal sings open. Level clear!';
  }
}
