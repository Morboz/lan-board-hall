// Shared Chinese Checkers (中国跳棋) Board Geometry, 2/3/4/6-Player Rules, Pathfinding & AI
// Compatible with both Node.js ESM and Browser ESM.

export const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, -1],
  [-1, 1],
];

export function keyOf(q, r) {
  return `${q},${r}`;
}

export function parseKey(key) {
  const [q, r] = key.split(',').map(Number);
  return { q, r };
}

export function isValidCell(q, r) {
  const s = -q - r;
  return (
    (Math.abs(q) <= 4 && Math.abs(r) <= 4) ||
    (Math.abs(r) <= 4 && Math.abs(s) <= 4) ||
    (Math.abs(s) <= 4 && Math.abs(q) <= 4)
  );
}

// 6 Triangle Camps around the star (clockwise starting from 6 o'clock / South)
export function getCamp(q, r) {
  const s = -q - r;
  if (r > 4) return 'bottom';      // 6 o'clock
  if (q < -4) return 'bottomLeft'; // 8 o'clock
  if (s > 4) return 'topLeft';     // 10 o'clock
  if (r < -4) return 'top';        // 12 o'clock
  if (q > 4) return 'topRight';    // 2 o'clock
  if (s < -4) return 'bottomRight';// 4 o'clock
  return null;
}

// Metadata for all 6 star triangles (exact apex coords, opposite target camp, screen angle for auto-orientation)
// Rotation angle needed to bring this camp to the BOTTOM (6 o'clock) of the viewer's screen!
export const CAMP_META = {
  bottom:      { id: 'bottom',      opposite: 'top',         apex: { q: -4, r:  8 }, rotateToBottomDeg: 0,   defaultColor: 'ruby' },
  bottomLeft:  { id: 'bottomLeft',  opposite: 'topRight',    apex: { q: -8, r:  4 }, rotateToBottomDeg: 300, defaultColor: 'amber' },
  topLeft:     { id: 'topLeft',     opposite: 'bottomRight', apex: { q: -4, r: -4 }, rotateToBottomDeg: 240, defaultColor: 'emerald' },
  top:         { id: 'top',         opposite: 'bottom',      apex: { q:  4, r: -8 }, rotateToBottomDeg: 180, defaultColor: 'sapphire' },
  topRight:    { id: 'topRight',    opposite: 'bottomLeft',  apex: { q:  8, r: -4 }, rotateToBottomDeg: 120, defaultColor: 'amethyst' },
  bottomRight: { id: 'bottomRight', opposite: 'topLeft',     apex: { q:  4, r:  4 }, rotateToBottomDeg: 60,  defaultColor: 'pearl' },
};

// Official symmetric camp assignments for 2, 3, 4, and 6 players (clockwise turn order)
export const PLAYER_COUNT_CAMPS = {
  2: ['bottom', 'top'],
  3: ['bottom', 'topLeft', 'topRight'],
  4: ['bottomLeft', 'topLeft', 'topRight', 'bottomRight'],
  6: ['bottom', 'bottomLeft', 'topLeft', 'top', 'topRight', 'bottomRight'],
};

export const VALID_PLAYER_COUNTS = [2, 3, 4, 6];

export function normalizePlayerCount(n) {
  const num = Number(n);
  return VALID_PLAYER_COUNTS.includes(num) ? num : 2;
}

export function getCampsForPlayerCount(playerCount) {
  return PLAYER_COUNT_CAMPS[normalizePlayerCount(playerCount)];
}

// Generate all 121 cells of the standard 6-pointed star
export function generateCells() {
  const cells = [];
  const cellMap = new Map();
  for (let r = -8; r <= 8; r++) {
    for (let q = -8; q <= 8; q++) {
      if (isValidCell(q, r)) {
        const key = keyOf(q, r);
        const cell = { q, r, s: -q - r, key, camp: getCamp(q, r) };
        cells.push(cell);
        cellMap.set(key, cell);
      }
    }
  }
  return { cells, cellMap };
}

export const BOARD = generateCells();

// Precompute cell keys for each of the 6 camps
export const CAMP_KEYS = {};
export const CAMP_KEY_SETS = {};
for (const campId of Object.keys(CAMP_META)) {
  const keys = BOARD.cells.filter((c) => c.camp === campId).map((c) => c.key);
  CAMP_KEYS[campId] = keys;
  CAMP_KEY_SETS[campId] = new Set(keys);
}

// Get slot -> homeCamp and slot -> targetCamp maps for a given player count
export function getSlotCamps(playerCount = 2) {
  const camps = getCampsForPlayerCount(playerCount);
  const homeCamp = {};
  const targetCamp = {};
  camps.forEach((campId, idx) => {
    const slot = idx + 1;
    homeCamp[slot] = campId;
    targetCamp[slot] = CAMP_META[campId].opposite;
  });
  return { homeCamp, targetCamp, camps };
}

export function createInitialPieces(playerCount = 2) {
  const camps = getCampsForPlayerCount(playerCount);
  const pieces = {};
  camps.forEach((campId, idx) => {
    const slot = idx + 1;
    for (const k of CAMP_KEYS[campId]) {
      pieces[k] = slot;
    }
  });
  return pieces;
}

// Compute all valid moves for a piece at `startKey`.
// Returns Map<destKey, { path: string[], isJump: boolean, hops: number }>
export function getValidMoves(pieces, startKey, superJump = false) {
  const results = new Map();
  if (!pieces[startKey]) return results;

  const { q: sq, r: sr } = parseKey(startKey);

  // 1. Single adjacent step
  for (const [dq, dr] of DIRS) {
    const nk = keyOf(sq + dq, sr + dr);
    if (BOARD.cellMap.has(nk) && !pieces[nk]) {
      results.set(nk, { path: [startKey, nk], isJump: false, hops: 0 });
    }
  }

  // Treat the moving marble's origin as vacated during jump search
  const isOccupied = (k) => k !== startKey && Boolean(pieces[k]);

  // 2. Multi-hop jumps (BFS finds shortest hop chain to every reachable jump destination)
  const queue = [{ q: sq, r: sr, path: [startKey] }];
  const visitedJump = new Set([startKey]);

  while (queue.length > 0) {
    const curr = queue.shift();

    for (const [dq, dr] of DIRS) {
      if (!superJump) {
        const mk = keyOf(curr.q + dq, curr.r + dr);
        if (!isOccupied(mk)) continue;

        const lq = curr.q + 2 * dq;
        const lr = curr.r + 2 * dr;
        const lk = keyOf(lq, lr);

        if (BOARD.cellMap.has(lk) && !isOccupied(lk) && !visitedJump.has(lk)) {
          visitedJump.add(lk);
          const nextPath = [...curr.path, lk];
          results.set(lk, { path: nextPath, isJump: true, hops: nextPath.length - 1 });
          queue.push({ q: lq, r: lr, path: nextPath });
        }
      } else {
        // Symmetric Super Jump (对称长跳)
        let dist = 1;
        let pivotDist = -1;
        while (true) {
          const ck = keyOf(curr.q + dq * dist, curr.r + dr * dist);
          if (!BOARD.cellMap.has(ck)) break;
          if (isOccupied(ck)) {
            pivotDist = dist;
            break;
          }
          dist++;
        }

        if (pivotDist > 0) {
          let blocked = false;
          for (let step = pivotDist + 1; step <= pivotDist * 2; step++) {
            const ck = keyOf(curr.q + dq * step, curr.r + dr * step);
            if (!BOARD.cellMap.has(ck) || isOccupied(ck)) {
              blocked = true;
              break;
            }
          }
          if (!blocked) {
            const lq = curr.q + dq * pivotDist * 2;
            const lr = curr.r + dr * pivotDist * 2;
            const lk = keyOf(lq, lr);
            if (!visitedJump.has(lk)) {
              visitedJump.add(lk);
              const nextPath = [...curr.path, lk];
              results.set(lk, { path: nextPath, isJump: true, hops: nextPath.length - 1 });
              queue.push({ q: lq, r: lr, path: nextPath });
            }
          }
        }
      }
    }
  }

  return results;
}

export function countInTarget(pieces, slot, playerCount = 2) {
  const { targetCamp } = getSlotCamps(playerCount);
  const campId = targetCamp[slot];
  if (!campId) return 0;
  let count = 0;
  for (const k of CAMP_KEYS[campId]) {
    if (pieces[k] === slot) count++;
  }
  return count;
}

export function checkWinner(pieces, playerCount = 2) {
  const count = normalizePlayerCount(playerCount);
  for (let slot = 1; slot <= count; slot++) {
    if (countInTarget(pieces, slot, count) === 10) return slot;
  }
  return 0;
}

export function applyMove(pieces, fromKey, toKey) {
  const next = { ...pieces };
  const owner = next[fromKey];
  delete next[fromKey];
  next[toKey] = owner;
  return next;
}

// ============================================================
// Universal 6-Direction Heuristic AI (Works for all 2/3/4/6 camps!)
// ============================================================
function hexDist(q1, r1, q2, r2) {
  const s1 = -q1 - r1;
  const s2 = -q2 - r2;
  return Math.max(Math.abs(q1 - q2), Math.abs(r1 - r2), Math.abs(s1 - s2));
}

function axialToUnitVec(q, r) {
  return { x: q + r * 0.5, y: r * (Math.sqrt(3) / 2) };
}

function progressAlongCampAxis(q, r, targetCampId) {
  const apex = CAMP_META[targetCampId].apex;
  const tv = axialToUnitVec(apex.q, apex.r);
  const tLen = Math.hypot(tv.x, tv.y) || 1;
  const ux = tv.x / tLen;
  const uy = tv.y / tLen;
  const pv = axialToUnitVec(q, r);
  const forward = pv.x * ux + pv.y * uy;
  const lateral = Math.abs(pv.x * (-uy) + pv.y * ux);
  return { forward, lateral, distToTip: hexDist(q, r, apex.q, apex.r) };
}

function evaluateBoard(pieces, slot, playerCount = 2) {
  const { targetCamp } = getSlotCamps(playerCount);
  const tCamp = targetCamp[slot];
  const targetSet = CAMP_KEY_SETS[tCamp];
  let score = 0;

  for (const [k, owner] of Object.entries(pieces)) {
    if (owner !== slot) continue;
    const { q, r } = parseKey(k);
    const { forward, lateral, distToTip } = progressAlongCampAxis(q, r, tCamp);

    score += forward * 14 - distToTip * 4.2 - lateral * 1.3;
    if (targetSet.has(k)) {
      score += 24;
      // Reward filling deeper slots closer to the target apex first
      score += Math.max(0, 4 - distToTip) * 5.5;
    }
  }
  return score;
}

export function chooseBestAiMove(pieces, aiSlot, superJump = false, recentMoves = [], playerCount = 2) {
  const { targetCamp } = getSlotCamps(playerCount);
  const tCamp = targetCamp[aiSlot];
  if (!tCamp) return null;

  const myKeys = Object.entries(pieces)
    .filter(([, owner]) => owner === aiSlot)
    .map(([k]) => k);

  let bestMove = null;
  let bestScore = -Infinity;

  // Identify most lagging marble to prevent stranding pieces behind
  let worstForward = Infinity;
  for (const k of myKeys) {
    const { q, r } = parseKey(k);
    const { forward } = progressAlongCampAxis(q, r, tCamp);
    if (forward < worstForward) worstForward = forward;
  }

  const recentSet = new Set(recentMoves.slice(-10).map((m) => `${m.from}->${m.to}`));

  for (const fromKey of myKeys) {
    const moves = getValidMoves(pieces, fromKey, superJump);
    const { q: fq, r: fr } = parseKey(fromKey);
    const fromProg = progressAlongCampAxis(fq, fr, tCamp).forward;
    const isStraggler = fromProg <= worstForward + 1.2;

    for (const [toKey, info] of moves.entries()) {
      const nextPieces = applyMove(pieces, fromKey, toKey);

      if (checkWinner(nextPieces, playerCount) === aiSlot) {
        return { from: fromKey, to: toKey, path: info.path, isJump: info.isJump };
      }

      let score = evaluateBoard(nextPieces, aiSlot, playerCount);

      const { q: tq, r: tr } = parseKey(toKey);
      const gain = progressAlongCampAxis(tq, tr, tCamp).forward - fromProg;
      if (isStraggler && gain > 0) score += gain * 4.5;
      if (info.hops >= 2 && gain > 0) score += info.hops * 1.25;
      if (recentSet.has(`${toKey}->${fromKey}`)) score -= 28;
      score += (Math.random() - 0.5) * 0.8;

      if (score > bestScore) {
        bestScore = score;
        bestMove = { from: fromKey, to: toKey, path: info.path, isJump: info.isJump };
      }
    }
  }

  return bestMove;
}
