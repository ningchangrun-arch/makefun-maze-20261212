// Maze generation and pathfinding.
// A maze is a grid of cells; each cell knows which of its four walls stand.
// Generation is a recursive-backtracker carve with a few extra walls knocked
// through afterwards, so there are loops to outwit a wisp instead of one
// single correct corridor. BFS powers the exit/shard placement, click-to-walk
// auto-pathing, wisp patrols and the compass.

import { shuffleInPlace } from './random.js';

export const DIRECTIONS = [
  { id: 'n', dx: 0, dy: -1, opposite: 's' },
  { id: 'e', dx: 1, dy: 0, opposite: 'w' },
  { id: 's', dx: 0, dy: 1, opposite: 'n' },
  { id: 'w', dx: -1, dy: 0, opposite: 'e' },
];

export function cellKey(x, y) {
  return x + ',' + y;
}

export function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

export function generateMaze(cols, rows, rng) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) {
      row.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
    }
    cells.push(row);
  }
  const maze = { cols, rows, cells };

  // Recursive backtracker, written iteratively so big mazes cannot overflow.
  const stack = [cells[rows - 1][0]];
  stack[0].visited = true;
  while (stack.length) {
    const current = stack[stack.length - 1];
    const neighbours = [];
    for (const dir of DIRECTIONS) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (inBounds(maze, nx, ny) && !cells[ny][nx].visited) {
        neighbours.push({ dir, cell: cells[ny][nx] });
      }
    }
    if (!neighbours.length) {
      stack.pop();
      continue;
    }
    const chosen = neighbours[Math.floor(rng() * neighbours.length)];
    current.walls[chosen.dir.id] = false;
    chosen.cell.walls[chosen.dir.opposite] = false;
    chosen.cell.visited = true;
    stack.push(chosen.cell);
  }

  // Knock through a few extra interior walls to create loops and shortcuts.
  const extraLoops = Math.floor(cols * rows * 0.045);
  for (let i = 0; i < extraLoops; i++) {
    const x = Math.floor(rng() * cols);
    const y = Math.floor(rng() * rows);
    const dir = DIRECTIONS[Math.floor(rng() * DIRECTIONS.length)];
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (!inBounds(maze, nx, ny)) continue;
    cells[y][x].walls[dir.id] = false;
    cells[ny][nx].walls[dir.opposite] = false;
  }
  return maze;
}

// Open neighbours of a cell (no wall between), as {x, y, dir}.
export function openNeighbours(maze, x, y) {
  const cell = maze.cells[y][x];
  const result = [];
  for (const dir of DIRECTIONS) {
    if (cell.walls[dir.id]) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (inBounds(maze, nx, ny)) result.push({ x: nx, y: ny, dir: dir.id });
  }
  return result;
}

export function canStep(maze, x, y, dirId) {
  const dir = DIRECTIONS.find((d) => d.id === dirId);
  if (!dir || maze.cells[y][x].walls[dirId]) return false;
  return inBounds(maze, x + dir.dx, y + dir.dy);
}

// Breadth-first distances from a start cell. Returns a Map key -> distance,
// plus the parent map used to rebuild paths.
export function bfsFrom(maze, startX, startY) {
  const distance = new Map();
  const parent = new Map();
  const queue = [{ x: startX, y: startY }];
  distance.set(cellKey(startX, startY), 0);
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const d = distance.get(cellKey(current.x, current.y));
    for (const next of openNeighbours(maze, current.x, current.y)) {
      const key = cellKey(next.x, next.y);
      if (distance.has(key)) continue;
      distance.set(key, d + 1);
      parent.set(key, { x: current.x, y: current.y });
      queue.push(next);
    }
  }
  return { distance, parent };
}

// Shortest open path from start to goal, excluding start, including goal.
// Returns [] when already there or unreachable.
export function findPath(maze, startX, startY, goalX, goalY) {
  if (startX === goalX && startY === goalY) return [];
  const { distance, parent } = bfsFrom(maze, startX, startY);
  if (!distance.has(cellKey(goalX, goalY))) return [];
  const path = [];
  let cursor = { x: goalX, y: goalY };
  while (!(cursor.x === startX && cursor.y === startY)) {
    path.push(cursor);
    cursor = parent.get(cellKey(cursor.x, cursor.y));
    if (!cursor) return [];
  }
  path.reverse();
  return path;
}

// The cell farthest (by corridor distance) from a start cell.
export function farthestCell(maze, startX, startY) {
  const { distance } = bfsFrom(maze, startX, startY);
  let best = { x: startX, y: startY, distance: 0 };
  for (const [key, d] of distance) {
    if (d > best.distance) {
      const [x, y] = key.split(',').map(Number);
      best = { x, y, distance: d };
    }
  }
  return best;
}

// Pick `count` cells that are far from `avoid` points and far from each other,
// so shards and checkpoints spread across the whole maze.
export function spreadCells(maze, rng, count, avoid, minGap) {
  const candidates = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (avoid.some((p) => p.x === x && p.y === y)) continue;
      candidates.push({ x, y });
    }
  }
  shuffleInPlace(rng, candidates);
  const chosen = [];
  const anchors = avoid.slice();
  // Greedy max-min distance selection over shuffled candidates.
  while (chosen.length < count && candidates.length) {
    let bestIndex = 0;
    let bestScore = -1;
    const scan = Math.min(candidates.length, 90);
    for (let i = 0; i < scan; i++) {
      const c = candidates[i];
      let nearest = Infinity;
      for (const a of anchors) {
        nearest = Math.min(nearest, Math.abs(a.x - c.x) + Math.abs(a.y - c.y));
      }
      const score = nearest + rng() * 2;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }
    const picked = candidates.splice(bestIndex, 1)[0];
    if (bestScore < minGap && chosen.length) {
      // Relax rather than fail: late picks may sit closer together.
      chosen.push(picked);
    } else {
      chosen.push(picked);
    }
    anchors.push(picked);
  }
  return chosen;
}
