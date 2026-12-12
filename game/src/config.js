// Lantern Hollow — shared constants: difficulties, palette and tuning.
// Every other module reads from here so balance changes stay in one place.

export const GAME_TITLE = 'Lantern Hollow';
export const GAME_SUBTITLE = 'The Sunken Maze';

// Three difficulties: bigger mazes, more thorn mire, more wisps, faster oil drain.
export const DIFFICULTIES = {
  easy: {
    id: 'easy', label: 'Easy', cols: 15, rows: 11,
    thornRate: 0.05, wisps: 1, oilDrainPerSecond: 0.42,
    flares: 3, chalk: 8, compassCooldown: 6,
  },
  medium: {
    id: 'medium', label: 'Medium', cols: 21, rows: 15,
    thornRate: 0.07, wisps: 2, oilDrainPerSecond: 0.55,
    flares: 3, chalk: 10, compassCooldown: 8,
  },
  hard: {
    id: 'hard', label: 'Hard', cols: 27, rows: 19,
    thornRate: 0.09, wisps: 3, oilDrainPerSecond: 0.68,
    flares: 4, chalk: 12, compassCooldown: 10,
  },
};

export const TUNING = {
  playerCellsPerSecond: 5.6,
  thornSlowFactor: 0.45,
  thornPenaltySeconds: 5,
  wispPenaltySeconds: 10,
  flareOilCost: 10,
  flareRadiusCells: 6.5,
  lanternRadiusCells: 3.1,
  dimLanternRadiusCells: 1.35,
  oilDropAmount: 38,
  oilDropsPerMaze: 4,
  checkpointsPerMaze: 3,
  baseShards: 3,
  maxShards: 5,
  compassArrowSeconds: 2.6,
};

// Deep teal night, moss-green stone, warm gold lantern light. The exit portal
// uses the brightest gold in the palette so it is always the easiest thing to find.
export const COLORS = {
  nightTop: '#0a2426',
  nightBottom: '#051517',
  floorA: '#123a3a',
  floorB: '#0f3234',
  floorExplored: '#17504c',
  wall: '#2e6b4f',
  wallDark: '#1d4a36',
  wallMoss: '#57a773',
  wallHighlight: '#8fd0a0',
  fog: 'rgba(3, 14, 16, 0.86)',
  fogExplored: 'rgba(4, 20, 22, 0.38)',
  gold: '#ffd166',
  goldBright: '#fff3c4',
  amber: '#f4a259',
  shard: '#9be7ff',
  shardDeep: '#38b6d9',
  thorn: '#7b2d5b',
  thornTip: '#e56aa0',
  wisp: '#7fd4ff',
  chalk: '#f5f7fa',
  ink: '#eaf6f0',
  muted: '#9fc4b8',
  danger: '#ff7b72',
};

export function difficultyById(id) {
  return DIFFICULTIES[id] || DIFFICULTIES.medium;
}

// Later levels grow the maze a little and ask for more moon shards.
export function levelShape(difficulty, level) {
  const grow = Math.min(6, (level - 1) * 2);
  return {
    cols: difficulty.cols + grow,
    rows: difficulty.rows + Math.floor(grow * 0.66),
    shards: Math.min(TUNING.maxShards, TUNING.baseShards + Math.floor((level - 1) / 2)),
    wisps: difficulty.wisps + (level >= 4 ? 1 : 0),
  };
}

export function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return minutes + ':' + String(seconds).padStart(2, '0');
}
