// Shared Chinese Checkers (中国跳棋) Board Geometry, Rules, Pathfinding & AI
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

// Which triangle camp a hole belongs to (null if central hexagon)
// Camps: 'bottom' (Player 1 start, r > 4), 'top' (Player 2 start, r < -4),
// plus the 4 decorative side camps for authentic star painting.
export function getCamp(q, r) {
  const s = -q - r;
  if (r > 4) return 'bottom';      // P1 home
  if (r < -4) return 'top';        // P2 home
  if (q > 4) return 'topRight';
  if (q < -4) return 'bottomLeft';
  if (s > 4) return 'topLeft';
  if (s < -4) return 'bottomRight';
  return null;
}

// Generate all 121 cells of the standard 6-pointed star
export function generateCells() {
  const cells = [];
  const cellMap = new Map();
  for (let r = -8; r <= 8; r++) {
    for (let q = -8; q <= 8; q++) {
      if (isValidCell(q, r)) {
        const key = keyOf(q, r);
        const cell = {
          q,
          r,
          s: -q - r,
          key,
          camp: getCamp(q, r),
        };
        cells.push(cell);
        cellMap.set(key, cell);
      }
    }
  }
  return { cells, cellMap };
}

export const BOARD = generateCells();
export const P1_HOME = BOARD.cells.filter((c) => c.camp === 'bottom').map((c) => c.key);
export const P2_HOME = BOARD.cells.filter((c) => c.camp === 'top').map((c) => c.key);

// P1 starts at bottom (r > 4), target is top (r < -4)
// P2 starts at top (r < -4), target is bottom (r > 4)
export const TARGET_KEYS = {
  1: new Set(P2_HOME),
  2: new Set(P1_HOME),
};

export const HOME_KEYS = {
  1: new Set(P1_HOME),
  2: new Set(P2_HOME),
};

export function createInitialPieces() {
  const pieces = {};
  for (const k of P1_HOME) pieces[k] = 1;
  for (const k of P2_HOME) pieces[k] = 2;
  return pieces;
}

// Compute all valid moves for a piece at `startKey`.
// Returns a Map<destKey, { path: string[], isJump: boolean, hops: number }>
export function getValidMoves(pieces, startKey, superJump = false) {
  const results = new Map();
  if (!pieces[startKey]) return results;

  const { q: sq, r: sr } = parseKey(startKey);

  // 1. Single adjacent step
  for (const [dq, dr] of DIRS) {
    const nq = sq + dq;
    const nr = sr + dr;
    const nk = keyOf(nq, nr);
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
        // Classic adjacent jump: over neighbor at step 1 to empty hole at step 2
        const mq = curr.q + dq;
        const mr = curr.r + dr;
        const mk = keyOf(mq, mr);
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
        // Symmetric Super Jump (对称长跳):
        // Scan along direction until first occupied piece at distance k >= 1.
        // Then verify holes at k+1 .. 2k-1 are empty and hole at 2k is valid & empty.
        let dist = 1;
        let pivotDist = -1;
        while (true) {
          const cq = curr.q + dq * dist;
          const cr = curr.r + dr * dist;
          const ck = keyOf(cq, cr);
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
            const cq = curr.q + dq * step;
            const cr = curr.r + dr * step;
            const ck = keyOf(cq, cr);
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

export function countInTarget(pieces, player) {
  let count = 0;
  for (const k of TARGET_KEYS[player]) {
    if (pieces[k] === player) count++;
  }
  return count;
}

export function checkWinner(pieces) {
  if (countInTarget(pieces, 1) === 10) return 1;
  if (countInTarget(pieces, 2) === 10) return 2;
  return 0;
}

export function applyMove(pieces, fromKey, toKey) {
  const next = { ...pieces };
  const player = next[fromKey];
  delete next[fromKey];
  next[toKey] = player;
  return next;
}

// Hex distance to the target apex for heuristic evaluation
// P1 targets top tip (q=4, r=-8), P2 targets bottom tip (q=-4, r=8)
function hexDist(q1, r1, q2, r2) {
  const s1 = -q1 - r1;
  const s2 = -q2 - r2;
  return Math.max(Math.abs(q1 - q2), Math.abs(r1 - r2), Math.abs(s1 - s2));
}

function evaluateBoard(pieces, player) {
  const targetTip = player === 1 ? { q: 4, r: -8 } : { q: -4, r: 8 };
  const targetSet = TARGET_KEYS[player];
  let score = 0;

  for (const [k, owner] of Object.entries(pieces)) {
    if (owner !== player) continue;
    const { q, r } = parseKey(k);
    // Vertical progress along r axis (for P1: r goes +8 -> -8; for P2: r goes -8 -> +8)
    const forward = player === 1 ? -r : r;
    const distToTip = hexDist(q, r, targetTip.q, targetTip.r);
    // Lateral centering (keep pieces close to central spine q + r/2 == 0 to maximize jump bridges)
    const lateral = Math.abs(q + r * 0.5);

    score += forward * 14 - distToTip * 4 - lateral * 1.4;
    if (targetSet.has(k)) {
      score += 22;
      // Extra reward for filling deeper slots in target triangle first
      score += (Math.abs(r) - 4) * 5;
    }
  }
  return score;
}

// Smart AI move chooser (1-ply lookahead with anti-straggler & jump-bridge bonus)
export function chooseBestAiMove(pieces, aiPlayer, superJump = false, recentMoves = []) {
  const myKeys = Object.entries(pieces)
    .filter(([, owner]) => owner === aiPlayer)
    .map(([k]) => k);

  let bestMove = null;
  let bestScore = -Infinity;

  // Find the most lagging piece to avoid leaving a single piece stranded behind
  let worstProgress = Infinity;
  for (const k of myKeys) {
    const { r } = parseKey(k);
    const prog = aiPlayer === 1 ? -r : r;
    if (prog < worstProgress) worstProgress = prog;
  }

  const recentSet = new Set(recentMoves.slice(-6).map((m) => `${m.from}->${m.to}`));

  for (const fromKey of myKeys) {
    const moves = getValidMoves(pieces, fromKey, superJump);
    const { r: fr } = parseKey(fromKey);
    const fromProg = aiPlayer === 1 ? -fr : fr;
    const isStraggler = fromProg <= worstProgress + 1;

    for (const [toKey, info] of moves.entries()) {
      const nextPieces = applyMove(pieces, fromKey, toKey);

      // Immediate win check
      if (checkWinner(nextPieces) === aiPlayer) {
        return { from: fromKey, to: toKey, path: info.path, isJump: info.isJump };
      }

      let score = evaluateBoard(nextPieces, aiPlayer);

      // Bonus for advancing lagging pieces
      const { r: tr } = parseKey(toKey);
      const gain = (aiPlayer === 1 ? -tr : tr) - fromProg;
      if (isStraggler && gain > 0) {
        score += gain * 4.5;
      }

      // Slight preference for multi-hop jumps when progress is similar
      if (info.hops >= 2 && gain > 0) {
        score += info.hops * 1.2;
      }

      // Avoid ping-ponging back and forth
      if (recentSet.has(`${toKey}->${fromKey}`)) {
        score -= 25;
      }

      // Tiny randomness among near-ties so games feel lively
      score += (Math.random() - 0.5) * 0.8;

      if (score > bestScore) {
        bestScore = score;
        bestMove = { from: fromKey, to: toKey, path: info.path, isJump: info.isJump };
      }
    }
  }

  return bestMove;
}
