// The filling map in the HUD: explored corridors light up as you walk,
// unexplored ground stays dark. Player, shards, checkpoints and the golden
// exit are marked so a glance answers "where am I, what is left?".

import { COLORS } from './config.js';
import { cellKey } from './maze.js';

export function drawMinimap(ctx, canvas, state) {
  const { maze } = state;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#07201f';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const pad = 8;
  const tile = Math.min((canvas.width - pad * 2) / maze.cols, (canvas.height - pad * 2) / maze.rows);
  const ox = (canvas.width - tile * maze.cols) / 2;
  const oy = (canvas.height - tile * maze.rows) / 2;
  const center = (x, y) => ({ px: ox + (x + 0.5) * tile, py: oy + (y + 0.5) * tile });

  // Explored floor cells.
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!state.explored.has(cellKey(x, y))) continue;
      ctx.fillStyle = '#1d5c53';
      ctx.fillRect(ox + x * tile, oy + y * tile, tile + 0.5, tile + 0.5);
    }
  }

  // Walls of explored cells, drawn as bright moss lines.
  ctx.strokeStyle = '#6fbf8a';
  ctx.lineWidth = Math.max(1.4, tile * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!state.explored.has(cellKey(x, y))) continue;
      const cell = maze.cells[y][x];
      const left = ox + x * tile;
      const top = oy + y * tile;
      if (cell.walls.n) { ctx.moveTo(left, top); ctx.lineTo(left + tile, top); }
      if (cell.walls.w) { ctx.moveTo(left, top); ctx.lineTo(left, top + tile); }
      if (x === maze.cols - 1 && cell.walls.e) { ctx.moveTo(left + tile, top); ctx.lineTo(left + tile, top + tile); }
      if (y === maze.rows - 1 && cell.walls.s) { ctx.moveTo(left, top + tile); ctx.lineTo(left + tile, top + tile); }
    }
  }
  ctx.stroke();

  // Chalk marks the player left behind.
  ctx.fillStyle = COLORS.chalk;
  for (const key of state.chalkMarks) {
    const [x, y] = key.split(',').map(Number);
    const { px, py } = center(x, y);
    ctx.fillRect(px - 2, py - 2, 4, 4);
  }

  // Lit checkpoints.
  for (const checkpoint of state.checkpoints) {
    if (!state.explored.has(cellKey(checkpoint.x, checkpoint.y))) continue;
    const { px, py } = center(checkpoint.x, checkpoint.y);
    ctx.fillStyle = checkpoint.lit ? COLORS.gold : '#5d7f78';
    ctx.beginPath();
    ctx.arc(px, py, Math.max(2.4, tile * 0.2), 0, Math.PI * 2);
    ctx.fill();
  }

  // Remaining moon shards (only once their ground has been explored).
  for (const shard of state.shards) {
    if (shard.taken || !state.explored.has(cellKey(shard.x, shard.y))) continue;
    const { px, py } = center(shard.x, shard.y);
    const r = Math.max(3.4, tile * 0.3);
    ctx.fillStyle = COLORS.shard;
    ctx.strokeStyle = '#dff7ff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(px, py - r);
    ctx.lineTo(px + r * 0.75, py);
    ctx.lineTo(px, py + r);
    ctx.lineTo(px - r * 0.75, py);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Wisps that have been seen.
  for (const wisp of state.wisps) {
    if (!state.explored.has(cellKey(Math.round(wisp.px), Math.round(wisp.py)))) continue;
    const px = ox + (wisp.px + 0.5) * tile;
    const py = oy + (wisp.py + 0.5) * tile;
    ctx.fillStyle = COLORS.wisp;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(2.6, tile * 0.22), 0, Math.PI * 2);
    ctx.fill();
  }

  // The exit is always on the map — a golden door with an E.
  const exitPos = center(state.exit.x, state.exit.y);
  const exitR = Math.max(7, tile * 0.62);
  ctx.fillStyle = COLORS.gold;
  ctx.strokeStyle = COLORS.goldBright;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(exitPos.px, exitPos.py, exitR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#4a2f04';
  ctx.font = '800 ' + Math.max(10, exitR * 1.15) + 'px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('E', exitPos.px, exitPos.py + 0.5);

  // Player: white-ringed gold dot.
  const playerPx = ox + (state.player.px + 0.5) * tile;
  const playerPy = oy + (state.player.py + 0.5) * tile;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(playerPx, playerPy, Math.max(4.4, tile * 0.36), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff9f43';
  ctx.beginPath();
  ctx.arc(playerPx, playerPy, Math.max(3, tile * 0.25), 0, Math.PI * 2);
  ctx.fill();

  // Explored percentage, bottom-left of the map.
  const total = maze.cols * maze.rows;
  const percent = Math.round((state.explored.size / total) * 100);
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(234, 246, 240, 0.85)';
  ctx.fillText('Explored ' + percent + '%', 10, canvas.height - 12);
}
