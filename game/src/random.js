// Deterministic seeded randomness: the same seed always grows the same maze,
// which keeps screenshot presets and shared seeds reproducible.

// Turn any seed value (number or text) into a 32-bit integer.
export function hashSeed(seed) {
  const text = String(seed ?? 'lantern');
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// Mulberry32: tiny, fast, good enough for maze carving and decoration.
export function makeRng(seed) {
  let state = hashSeed(seed) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rngInt(rng, min, maxInclusive) {
  return min + Math.floor(rng() * (maxInclusive - min + 1));
}

export function rngRange(rng, min, max) {
  return min + rng() * (max - min);
}

export function shuffleInPlace(rng, list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

export function pickOne(rng, list) {
  if (!list.length) return null;
  return list[Math.floor(rng() * list.length)];
}

// A fresh seed for a normal (non-screenshot) run.
export function freshSeed() {
  return Math.floor(Math.random() * 900000000) + 100000;
}
