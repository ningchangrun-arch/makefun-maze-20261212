// Canvas rendering for Lantern Hollow: mossy stone walls, lantern light,
// fog of war, the golden exit portal and every creature and tool mark.
// Everything is drawn with paths and gradients — no image files at all.

import { COLORS, TUNING } from './config.js';
import { cellKey } from './maze.js';

// Fit the maze into the canvas with a small margin, centred.
export function computeView(canvas, maze) {
  const margin = 26;
  const tile = Math.floor(Math.min(
    (canvas.width - margin * 2) / maze.cols,
    (canvas.height - margin * 2) / maze.rows,
  ));
  const width = tile * maze.cols;
  const height = tile * maze.rows;
  return {
    tile,
    ox: Math.round((canvas.width - width) / 2),
    oy: Math.round((canvas.height - height) / 2),
    width,
    height,
  };
}

export function cellCenter(view, x, y) {
  return { px: view.ox + (x + 0.5) * view.tile, py: view.oy + (y + 0.5) * view.tile };
}

// Small deterministic hash so moss speckles stay put between frames.
function speckle(seed) {
  let h = Math.imul(seed ^ 0x9e3779b9, 2654435761);
  h ^= h >>> 13;
  return ((h >>> 0) % 1000) / 1000;
}

export function lanternRadius(state) {
  if (state.flareTimer > 0) return TUNING.flareRadiusCells;
  if (state.oil <= 0) return TUNING.dimLanternRadiusCells;
  return TUNING.lanternRadiusCells;
}

function drawBackground(ctx, canvas, view) {
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, COLORS.nightTop);
  gradient.addColorStop(1, COLORS.nightBottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Stone slab under the maze.
  ctx.fillStyle = '#0b2e2c';
  roundRect(ctx, view.ox - 14, view.oy - 14, view.width + 28, view.height + 28, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(143, 208, 160, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawFloors(ctx, state, view) {
  const { maze } = state;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const explored = state.explored.has(cellKey(x, y));
      ctx.fillStyle = explored
        ? ((x + y) % 2 ? COLORS.floorExplored : '#144743')
        : ((x + y) % 2 ? COLORS.floorA : COLORS.floorB);
      ctx.fillRect(view.ox + x * view.tile, view.oy + y * view.tile, view.tile, view.tile);
      // Faint flagstone speckle.
      const s = speckle(x * 131 + y * 17);
      if (s > 0.55) {
        ctx.fillStyle = 'rgba(255,255,255,0.045)';
        ctx.beginPath();
        ctx.arc(
          view.ox + (x + 0.25 + s * 0.5) * view.tile,
          view.oy + (y + 0.3 + speckle(x + y * 71) * 0.4) * view.tile,
          Math.max(1.2, view.tile * 0.045), 0, Math.PI * 2,
        );
        ctx.fill();
      }
    }
  }
}

function drawThornMire(ctx, state, view, animTime) {
  for (const key of state.thorns) {
    const [x, y] = key.split(',').map(Number);
    const { px, py } = cellCenter(view, x, y);
    const t = view.tile;
    ctx.fillStyle = 'rgba(90, 26, 68, 0.85)';
    ctx.beginPath();
    ctx.ellipse(px, py, t * 0.42, t * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = COLORS.thorn;
    ctx.lineWidth = Math.max(2, t * 0.07);
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2 + speckle(x * 7 + y + i) * 0.8;
      const sway = Math.sin(animTime * 1.6 + i + x) * t * 0.02;
      const tipX = px + Math.cos(angle) * t * 0.34 + sway;
      const tipY = py + Math.sin(angle) * t * 0.3 - t * 0.12;
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(angle) * t * 0.1, py + Math.sin(angle) * t * 0.08);
      ctx.quadraticCurveTo(px + Math.cos(angle) * t * 0.24, py - t * 0.05, tipX, tipY);
      ctx.stroke();
      ctx.fillStyle = COLORS.thornTip;
      ctx.beginPath();
      ctx.arc(tipX, tipY, Math.max(1.6, t * 0.05), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawChalkMarks(ctx, state, view) {
  ctx.strokeStyle = COLORS.chalk;
  ctx.lineCap = 'round';
  for (const key of state.chalkMarks) {
    const [x, y] = key.split(',').map(Number);
    const { px, py } = cellCenter(view, x, y);
    const r = view.tile * 0.2;
    ctx.lineWidth = Math.max(2, view.tile * 0.07);
    ctx.beginPath();
    ctx.moveTo(px - r, py - r);
    ctx.lineTo(px + r, py + r);
    ctx.moveTo(px + r, py - r);
    ctx.lineTo(px - r, py + r);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, r * 1.55, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1.4, view.tile * 0.04);
    ctx.stroke();
  }
}

function drawCheckpoint(ctx, checkpoint, view, animTime) {
  const { px, py } = cellCenter(view, checkpoint.x, checkpoint.y);
  const t = view.tile;
  ctx.strokeStyle = '#5b4632';
  ctx.lineWidth = Math.max(2.5, t * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px, py + t * 0.34);
  ctx.lineTo(px, py - t * 0.22);
  ctx.stroke();
  if (checkpoint.lit) {
    const glow = ctx.createRadialGradient(px, py - t * 0.3, 0, px, py - t * 0.3, t * 0.85);
    glow.addColorStop(0, 'rgba(255, 209, 102, 0.55)');
    glow.addColorStop(1, 'rgba(255, 209, 102, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(px, py - t * 0.3, t * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }
  const flicker = 1 + Math.sin(animTime * 7 + checkpoint.x * 3) * 0.08;
  ctx.fillStyle = checkpoint.lit ? COLORS.gold : '#46635e';
  roundRect(ctx, px - t * 0.13, py - t * 0.44, t * 0.26, t * 0.3 * flicker, t * 0.06);
  ctx.fill();
  ctx.strokeStyle = checkpoint.lit ? COLORS.goldBright : '#2c4742';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function drawOilDrop(ctx, drop, view, animTime) {
  const { px, py } = cellCenter(view, drop.x, drop.y);
  const t = view.tile;
  const bob = Math.sin(animTime * 2.4 + drop.x * 1.7 + drop.y) * t * 0.04;
  ctx.fillStyle = 'rgba(244, 162, 89, 0.28)';
  ctx.beginPath();
  ctx.arc(px, py + bob, t * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.amber;
  ctx.beginPath();
  ctx.moveTo(px, py - t * 0.26 + bob);
  ctx.quadraticCurveTo(px + t * 0.2, py + t * 0.02 + bob, px + t * 0.15, py + t * 0.16 + bob);
  ctx.quadraticCurveTo(px, py + t * 0.3 + bob, px - t * 0.15, py + t * 0.16 + bob);
  ctx.quadraticCurveTo(px - t * 0.2, py + t * 0.02 + bob, px, py - t * 0.26 + bob);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,243,196,0.9)';
  ctx.beginPath();
  ctx.arc(px - t * 0.05, py + t * 0.08 + bob, t * 0.045, 0, Math.PI * 2);
  ctx.fill();
}

function drawMoonShard(ctx, shard, view, animTime) {
  const { px, py } = cellCenter(view, shard.x, shard.y);
  const t = view.tile;
  const bob = Math.sin(animTime * 2.8 + shard.x + shard.y * 2) * t * 0.05;
  const glow = ctx.createRadialGradient(px, py + bob, 0, px, py + bob, t * 0.62);
  glow.addColorStop(0, 'rgba(155, 231, 255, 0.6)');
  glow.addColorStop(1, 'rgba(155, 231, 255, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(px, py + bob, t * 0.62, 0, Math.PI * 2);
  ctx.fill();
  // Crescent moon: bright disc with a floor-coloured bite.
  ctx.fillStyle = COLORS.shard;
  ctx.beginPath();
  ctx.arc(px, py + bob, t * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.floorExplored;
  ctx.beginPath();
  ctx.arc(px + t * 0.13, py - t * 0.07 + bob, t * 0.2, 0, Math.PI * 2);
  ctx.fill();
  // Sparkle cross.
  ctx.strokeStyle = '#e8fbff';
  ctx.lineWidth = Math.max(1.6, t * 0.045);
  ctx.lineCap = 'round';
  const s = t * (0.13 + 0.04 * Math.sin(animTime * 4 + shard.x));
  const sx = px + t * 0.24;
  const sy = py - t * 0.24 + bob;
  ctx.beginPath();
  ctx.moveTo(sx - s, sy);
  ctx.lineTo(sx + s, sy);
  ctx.moveTo(sx, sy - s);
  ctx.lineTo(sx, sy + s);
  ctx.stroke();
}

// The exit portal: a stone arch with a swirling golden door. Drawn twice —
// once in the world, once over the fog — so it is always findable.
function drawExitPortal(ctx, state, view, animTime) {
  const { px, py } = cellCenter(view, state.exit.x, state.exit.y);
  const t = view.tile;
  const unlocked = state.shardsCollected >= state.shardsNeeded;
  const pulse = 1 + Math.sin(animTime * 3.2) * 0.06;

  const halo = ctx.createRadialGradient(px, py, 0, px, py, t * 1.15 * pulse);
  halo.addColorStop(0, unlocked ? 'rgba(255, 209, 102, 0.75)' : 'rgba(255, 209, 102, 0.42)');
  halo.addColorStop(1, 'rgba(255, 209, 102, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(px, py, t * 1.15 * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Stone arch.
  ctx.strokeStyle = '#6d8f7a';
  ctx.lineWidth = Math.max(4, t * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(px, py + t * 0.08, t * 0.36, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px - t * 0.36, py + t * 0.08);
  ctx.lineTo(px - t * 0.36, py + t * 0.4);
  ctx.moveTo(px + t * 0.36, py + t * 0.08);
  ctx.lineTo(px + t * 0.36, py + t * 0.4);
  ctx.stroke();

  // Swirling door.
  ctx.save();
  ctx.beginPath();
  ctx.arc(px, py + t * 0.08, t * 0.3, Math.PI, 0);
  ctx.lineTo(px + t * 0.3, py + t * 0.4);
  ctx.lineTo(px - t * 0.3, py + t * 0.4);
  ctx.closePath();
  ctx.clip();
  const door = ctx.createLinearGradient(px, py - t * 0.3, px, py + t * 0.42);
  door.addColorStop(0, unlocked ? COLORS.goldBright : '#c98f3d');
  door.addColorStop(1, unlocked ? COLORS.gold : '#8a5a24');
  ctx.fillStyle = door;
  ctx.fillRect(px - t * 0.32, py - t * 0.32, t * 0.64, t * 0.76);
  ctx.strokeStyle = 'rgba(122, 72, 10, 0.55)';
  ctx.lineWidth = Math.max(2, t * 0.06);
  for (let i = 0; i < 3; i++) {
    const angle = animTime * (unlocked ? 2.4 : 0.9) + i * 2.1;
    ctx.beginPath();
    ctx.arc(px, py + t * 0.1, t * (0.09 + i * 0.08), angle, angle + 3.6);
    ctx.stroke();
  }
  ctx.restore();

  // EXIT label pill above the arch — readable even in a thumbnail.
  const label = unlocked ? 'EXIT · OPEN!' : 'EXIT';
  ctx.font = '800 ' + Math.max(13, t * 0.42) + 'px system-ui, sans-serif';
  const labelWidth = ctx.measureText(label).width + 16;
  const labelY = py - t * 0.78;
  ctx.fillStyle = unlocked ? COLORS.gold : 'rgba(6, 32, 34, 0.88)';
  roundRect(ctx, px - labelWidth / 2, labelY - Math.max(11, t * 0.3), labelWidth, Math.max(22, t * 0.56), 8);
  ctx.fill();
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = unlocked ? '#4a2f04' : COLORS.gold;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, px, labelY);

  if (!unlocked) {
    const remaining = state.shardsNeeded - state.shardsCollected;
    const sub = remaining + (remaining === 1 ? ' shard to open' : ' shards to open');
    ctx.font = '700 ' + Math.max(11, t * 0.32) + 'px system-ui, sans-serif';
    const subWidth = ctx.measureText(sub).width + 14;
    const subY = py + t * 0.62;
    ctx.fillStyle = 'rgba(6, 32, 34, 0.88)';
    roundRect(ctx, px - subWidth / 2, subY - Math.max(9, t * 0.24), subWidth, Math.max(19, t * 0.48), 7);
    ctx.fill();
    ctx.fillStyle = COLORS.shard;
    ctx.fillText(sub, px, subY);
  }
}

function drawWalls(ctx, state, view) {
  const { maze } = state;
  const t = view.tile;
  const segments = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const cell = maze.cells[y][x];
      const left = view.ox + x * t;
      const top = view.oy + y * t;
      if (cell.walls.n) segments.push([left, top, left + t, top, x * 31 + y * 7]);
      if (cell.walls.w) segments.push([left, top, left, top + t, x * 13 + y * 41]);
      if (x === maze.cols - 1 && cell.walls.e) segments.push([left + t, top, left + t, top + t, x + y * 53]);
      if (y === maze.rows - 1 && cell.walls.s) segments.push([left, top + t, left + t, top + t, x * 59 + y]);
    }
  }
  ctx.lineCap = 'round';
  // Dark stone body, then mossy top, then a thin light edge.
  const passes = [
    { color: COLORS.wallDark, width: t * 0.3, offset: 0 },
    { color: COLORS.wall, width: t * 0.22, offset: -t * 0.02 },
    { color: COLORS.wallMoss, width: t * 0.1, offset: -t * 0.05 },
  ];
  for (const pass of passes) {
    ctx.strokeStyle = pass.color;
    ctx.lineWidth = Math.max(2, pass.width);
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of segments) {
      ctx.moveTo(x1, y1 + pass.offset);
      ctx.lineTo(x2, y2 + pass.offset);
    }
    ctx.stroke();
  }
  // Moss speckles and tiny pale flowers on some wall tops.
  for (const [x1, y1, x2, y2, seed] of segments) {
    const s = speckle(seed);
    if (s < 0.45) continue;
    const mx = x1 + (x2 - x1) * (0.25 + s * 0.5);
    const my = y1 + (y2 - y1) * (0.25 + s * 0.5) - t * 0.06;
    ctx.fillStyle = s > 0.88 ? '#cfe8b8' : COLORS.wallHighlight;
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(1.3, t * 0.045), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFog(ctx, state, view) {
  const { maze, player } = state;
  const radius = lanternRadius(state);
  // On the title and victory screens the hollow relaxes: fog thins so the
  // whole maze shows behind the panel.
  const phaseDim = state.phase === 'start' || state.phase === 'win' ? 0.45 : 1;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const dist = Math.hypot(x - player.px, y - player.py);
      if (dist <= radius) continue;
      const explored = state.explored.has(cellKey(x, y));
      // Soft edge: cells just past the lantern fade in gradually.
      const edgeFade = Math.min(1, (dist - radius) / 1.1);
      const base = (explored ? 0.3 : 0.76) * phaseDim;
      ctx.fillStyle = 'rgba(3, 15, 17,' + (base * (0.35 + 0.65 * edgeFade)).toFixed(3) + ')';
      ctx.fillRect(view.ox + x * view.tile, view.oy + y * view.tile, view.tile + 1, view.tile + 1);
    }
  }
}

function drawWisp(ctx, wisp, view, animTime) {
  const px = view.ox + (wisp.px + 0.5) * view.tile;
  const py = view.oy + (wisp.py + 0.5) * view.tile;
  const t = view.tile;
  const flicker = 1 + Math.sin(animTime * 9 + wisp.phase) * 0.14;
  const glow = ctx.createRadialGradient(px, py, 0, px, py, t * 0.55);
  glow.addColorStop(0, 'rgba(127, 212, 255, 0.55)');
  glow.addColorStop(1, 'rgba(127, 212, 255, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(px, py, t * 0.55, 0, Math.PI * 2);
  ctx.fill();
  // Flame teardrop body.
  ctx.fillStyle = COLORS.wisp;
  ctx.beginPath();
  ctx.moveTo(px, py - t * 0.34 * flicker);
  ctx.quadraticCurveTo(px + t * 0.24, py - t * 0.02, px + t * 0.17, py + t * 0.18);
  ctx.quadraticCurveTo(px, py + t * 0.32, px - t * 0.17, py + t * 0.18);
  ctx.quadraticCurveTo(px - t * 0.24, py - t * 0.02, px, py - t * 0.34 * flicker);
  ctx.fill();
  ctx.fillStyle = '#eaf9ff';
  ctx.beginPath();
  ctx.ellipse(px, py + t * 0.08, t * 0.1, t * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
  // Sleepy eyes.
  ctx.fillStyle = '#0b3a52';
  ctx.beginPath();
  ctx.arc(px - t * 0.07, py - t * 0.02, Math.max(1.4, t * 0.035), 0, Math.PI * 2);
  ctx.arc(px + t * 0.07, py - t * 0.02, Math.max(1.4, t * 0.035), 0, Math.PI * 2);
  ctx.fill();
}

function drawPlayer(ctx, state, view, animTime) {
  const { player } = state;
  const px = view.ox + (player.px + 0.5) * view.tile;
  const py = view.oy + (player.py + 0.5) * view.tile;
  const t = view.tile;
  const moving = player.moving;
  const bob = moving ? Math.abs(Math.sin(animTime * 11)) * t * 0.05 : Math.sin(animTime * 2) * t * 0.015;
  const facingX = player.facing === 'w' ? -1 : player.facing === 'e' ? 1 : 0.35;

  // Ground shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(px, py + t * 0.34, t * 0.24, t * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cloak.
  ctx.fillStyle = '#1f7a6d';
  ctx.beginPath();
  ctx.moveTo(px, py - t * 0.3 - bob);
  ctx.quadraticCurveTo(px + t * 0.27, py + t * 0.05 - bob, px + t * 0.22, py + t * 0.36 - bob);
  ctx.quadraticCurveTo(px, py + t * 0.27 - bob, px - t * 0.22, py + t * 0.36 - bob);
  ctx.quadraticCurveTo(px - t * 0.27, py + t * 0.05 - bob, px, py - t * 0.3 - bob);
  ctx.fill();
  ctx.strokeStyle = '#14554c';
  ctx.lineWidth = Math.max(1.6, t * 0.04);
  ctx.stroke();
  // Golden trim.
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = Math.max(1.6, t * 0.045);
  ctx.beginPath();
  ctx.moveTo(px - t * 0.2, py + t * 0.3 - bob);
  ctx.quadraticCurveTo(px, py + t * 0.21 - bob, px + t * 0.2, py + t * 0.3 - bob);
  ctx.stroke();

  // Hood and face.
  ctx.fillStyle = '#2a9d8f';
  ctx.beginPath();
  ctx.arc(px, py - t * 0.24 - bob, t * 0.19, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c9a0';
  ctx.beginPath();
  ctx.arc(px + facingX * t * 0.03, py - t * 0.21 - bob, t * 0.125, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#20312e';
  ctx.beginPath();
  ctx.arc(px + facingX * t * 0.07 - t * 0.045, py - t * 0.23 - bob, Math.max(1.3, t * 0.03), 0, Math.PI * 2);
  ctx.arc(px + facingX * t * 0.07 + t * 0.045, py - t * 0.23 - bob, Math.max(1.3, t * 0.03), 0, Math.PI * 2);
  ctx.fill();

  // The lantern, held out toward the facing side.
  const lx = px + facingX * t * 0.34;
  const ly = py + t * 0.02 - bob + Math.sin(animTime * 5) * t * 0.02;
  ctx.strokeStyle = '#5b4632';
  ctx.lineWidth = Math.max(2, t * 0.05);
  ctx.beginPath();
  ctx.moveTo(px + facingX * t * 0.14, py - t * 0.02 - bob);
  ctx.lineTo(lx, ly - t * 0.14);
  ctx.stroke();
  ctx.fillStyle = COLORS.goldBright;
  roundRect(ctx, lx - t * 0.1, ly - t * 0.13, t * 0.2, t * 0.26, t * 0.05);
  ctx.fill();
  ctx.strokeStyle = '#8a5a24';
  ctx.lineWidth = Math.max(1.6, t * 0.04);
  ctx.stroke();
  ctx.fillStyle = '#ff9f43';
  ctx.beginPath();
  ctx.ellipse(lx, ly, t * 0.045, t * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawLanternGlow(ctx, state, view, animTime) {
  const { player } = state;
  const px = view.ox + (player.px + 0.5) * view.tile;
  const py = view.oy + (player.py + 0.5) * view.tile;
  const radius = lanternRadius(state) * view.tile * (1 + Math.sin(animTime * 6.3) * 0.02);
  const glow = ctx.createRadialGradient(px, py, 0, px, py, radius);
  const strength = state.oil <= 0 ? 0.16 : 0.34;
  glow.addColorStop(0, 'rgba(255, 214, 120,' + strength + ')');
  glow.addColorStop(0.55, 'rgba(255, 190, 90,' + (strength * 0.45) + ')');
  glow.addColorStop(1, 'rgba(255, 190, 90, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(px, py, radius, 0, Math.PI * 2);
  ctx.fill();
  if (state.flareTimer > 0) {
    ctx.strokeStyle = 'rgba(255, 243, 196, 0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(px, py, radius * (1.02 + Math.sin(animTime * 8) * 0.015), 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawParticles(ctx, state, view, animTime) {
  // Fireflies drift over explored ground; pickup sparks burst and fade.
  for (const fly of state.fireflies) {
    const driftX = Math.sin(animTime * fly.speed + fly.phase) * 0.6;
    const driftY = Math.cos(animTime * fly.speed * 0.8 + fly.phase * 1.7) * 0.5;
    const px = view.ox + (fly.x + driftX + 0.5) * view.tile;
    const py = view.oy + (fly.y + driftY + 0.5) * view.tile;
    const alpha = 0.35 + 0.4 * Math.abs(Math.sin(animTime * 1.8 + fly.phase));
    ctx.fillStyle = 'rgba(255, 236, 150,' + alpha.toFixed(3) + ')';
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1.6, view.tile * 0.045), 0, Math.PI * 2);
    ctx.fill();
  }
  for (const spark of state.sparks) {
    const px = view.ox + (spark.x + 0.5) * view.tile;
    const py = view.oy + (spark.y + 0.5) * view.tile;
    ctx.fillStyle = spark.color;
    ctx.globalAlpha = Math.max(0, spark.life);
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1.6, view.tile * 0.06 * spark.life), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawCompassArrow(ctx, state, view, animTime) {
  if (state.compassTimer <= 0 || state.compassAngle === null) return;
  const { player } = state;
  const px = view.ox + (player.px + 0.5) * view.tile;
  const py = view.oy + (player.py + 0.5) * view.tile;
  const bob = Math.sin(animTime * 6) * view.tile * 0.06;
  const distance = view.tile * 1.05 + bob;
  const ax = px + Math.cos(state.compassAngle) * distance;
  const ay = py + Math.sin(state.compassAngle) * distance;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(state.compassAngle);
  ctx.fillStyle = COLORS.gold;
  ctx.strokeStyle = '#7a480a';
  ctx.lineWidth = 2;
  const s = view.tile * 0.34;
  ctx.beginPath();
  ctx.moveTo(s, 0);
  ctx.lineTo(-s * 0.55, -s * 0.55);
  ctx.lineTo(-s * 0.2, 0);
  ctx.lineTo(-s * 0.55, s * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.font = '800 ' + Math.max(12, view.tile * 0.36) + 'px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.goldBright;
  ctx.fillText(state.compassLabel, px, py - view.tile * 1.15);
}

function drawStartMarker(ctx, state, view) {
  const { px, py } = cellCenter(view, state.start.x, state.start.y);
  ctx.strokeStyle = 'rgba(234, 246, 240, 0.65)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.arc(px, py, view.tile * 0.34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = '700 ' + Math.max(10, view.tile * 0.3) + 'px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(234, 246, 240, 0.8)';
  ctx.fillText('START', px, py + view.tile * 0.52);
}

// Draw one full frame. `animTime` is seconds; screenshot mode freezes it.
export function drawScene(ctx, canvas, state, view, animTime) {
  drawBackground(ctx, canvas, view);
  drawFloors(ctx, state, view);
  drawThornMire(ctx, state, view, animTime);
  drawChalkMarks(ctx, state, view);
  drawStartMarker(ctx, state, view);
  for (const checkpoint of state.checkpoints) drawCheckpoint(ctx, checkpoint, view, animTime);
  for (const drop of state.oilDrops) if (!drop.taken) drawOilDrop(ctx, drop, view, animTime);
  for (const shard of state.shards) if (!shard.taken) drawMoonShard(ctx, shard, view, animTime);
  drawExitPortal(ctx, state, view, animTime);
  drawWalls(ctx, state, view);
  drawFog(ctx, state, view);
  // The exit beacon shines through fog so the goal is never truly lost.
  drawExitPortal(ctx, state, view, animTime);
  for (const wisp of state.wisps) drawWisp(ctx, wisp, view, animTime);
  drawLanternGlow(ctx, state, view, animTime);
  drawPlayer(ctx, state, view, animTime);
  drawParticles(ctx, state, view, animTime);
  drawCompassArrow(ctx, state, view, animTime);
}
