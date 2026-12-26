// Official Blokus (角斗士 / 格格不入) Rules Engine & AI
// Modes:
//   - 'duo'       : Official Blokus Duo (14x14, 2 players, start at (4,4) & (9,9))
//   - 'classic2p' : Official 2-Player Classic (20x20, each player controls 2 opposite colors: Blue+Red vs Yellow+Green)
//   - 'classic4p' : Official 4-Player Classic (20x20, 4 colors: Blue -> Yellow -> Red -> Green, corners)
// All 21 official polyominoes (89 squares/color), exact corner-touch / no-edge-touch validation,
// automatic dead-color detection, and official Mattel scoring (-remaining, +15 all placed, +20 monomino last).

export const COLOR_META = {
  1: { id: 1, key: 'blue',   name: '宝石蓝', hex: '#2678e5', light: '#6cb2ff', deep: '#11418f', glow: 'rgba(56, 152, 255, 0.45)' },
  2: { id: 2, key: 'yellow', name: '琥珀金', hex: '#e59a16', light: '#ffd466', deep: '#8f5504', glow: 'rgba(245, 178, 42, 0.45)' },
  3: { id: 3, key: 'red',    name: '胭脂红', hex: '#dc3246', light: '#ff7a8a', deep: '#871322', glow: 'rgba(240, 68, 90, 0.45)' },
  4: { id: 4, key: 'green',  name: '翡翠绿', hex: '#19a368', light: '#5ee6ab', deep: '#0b5e39', glow: 'rgba(42, 198, 128, 0.45)' },
};

// In Blokus Duo, official iconic contrast is Violet/Blue vs Amber/Red — using Blue (1) vs Red (3) or Purple/Orange.
// Actually using Color 1 (宝石蓝) and Color 2 (琥珀金) or Color 3 (胭脂红) — Blue (1) vs Coral Red (3) has highest clarity & contrast!
export const MODE_CONFIGS = {
  duo: {
    id: 'duo',
    name: '角斗士双人版 (Duo)',
    shortName: '双人 14×14',
    desc: '官方 2 人标准规则：14×14 棋盘，每人 21 枚全套棋子，起始点位于棋盘内侧双星位 (E5 / J10)，节奏紧凑对抗激烈。',
    boardSize: 14,
    maxSeats: 2,
    colors: [1, 3], // Blue vs Red
    seatColors: { 1: [1], 2: [3] },
    starts: {
      1: [4, 4],
      3: [9, 9],
    },
  },
  classic2p: {
    id: 'classic2p',
    name: '经典双人双色 (20×20)',
    shortName: '双人双色 20×20',
    desc: '官方 2 人大棋盘规则：20×20 棋盘，每人执对角双色（玩家一执蓝+红，玩家二执金+绿），按蓝→金→红→绿轮流落子，总分相加决胜。',
    boardSize: 20,
    maxSeats: 2,
    colors: [1, 2, 3, 4],
    seatColors: { 1: [1, 3], 2: [2, 4] },
    starts: {
      1: [0, 0],
      2: [0, 19],
      3: [19, 19],
      4: [19, 0],
    },
  },
  classic4p: {
    id: 'classic4p',
    name: '经典四人混战 (20×20)',
    shortName: '四人 20×20',
    desc: '官方 4 人原版角斗士：20×20 棋盘，蓝→金→红→绿从四角出发合纵连横；支持 2–4 人局域网联机，空位可随时由 AI 补齐开战。',
    boardSize: 20,
    maxSeats: 4,
    colors: [1, 2, 3, 4],
    seatColors: { 1: [1], 2: [2], 3: [3], 4: [4] },
    starts: {
      1: [0, 0],
      2: [0, 19],
      3: [19, 19],
      4: [19, 0],
    },
  },
};

export function getModeConfig(modeId) {
  return MODE_CONFIGS[modeId] || MODE_CONFIGS.duo;
}

// ============================================================
// All 21 Official Blokus Polyominoes (Total: 89 squares)
// ============================================================
const RAW_PIECES = [
  // Pentominoes (12 pieces, 60 squares)
  { id: 'I5', name: '五格长条', cells: [[0,0],[0,1],[0,2],[0,3],[0,4]] },
  { id: 'L5', name: '大L型',    cells: [[0,0],[1,0],[2,0],[3,0],[3,1]] },
  { id: 'Y5', name: 'Y型',      cells: [[0,1],[1,0],[1,1],[2,1],[3,1]] },
  { id: 'N5', name: 'N型',      cells: [[0,1],[1,1],[2,0],[2,1],[3,0]] },
  { id: 'P5', name: 'P型',      cells: [[0,0],[0,1],[1,0],[1,1],[2,0]] },
  { id: 'U5', name: 'U型凹槽',  cells: [[0,0],[0,2],[1,0],[1,1],[1,2]] },
  { id: 'V5', name: '大直角V',  cells: [[0,0],[1,0],[2,0],[2,1],[2,2]] },
  { id: 'W5', name: '阶梯W',    cells: [[0,0],[1,0],[1,1],[2,1],[2,2]] },
  { id: 'Z5', name: '大Z型',    cells: [[0,0],[0,1],[1,1],[2,1],[2,2]] },
  { id: 'T5', name: '大T型',    cells: [[0,0],[0,1],[0,2],[1,1],[2,1]] },
  { id: 'F5', name: 'F型',      cells: [[0,1],[0,2],[1,0],[1,1],[2,1]] },
  { id: 'X5', name: '十字X',    cells: [[0,1],[1,0],[1,1],[1,2],[2,1]] },
  // Tetrominoes (5 pieces, 20 squares)
  { id: 'I4', name: '四格长条', cells: [[0,0],[0,1],[0,2],[0,3]] },
  { id: 'L4', name: '四格L',    cells: [[0,0],[1,0],[2,0],[2,1]] },
  { id: 'T4', name: '四格T',    cells: [[0,0],[0,1],[0,2],[1,1]] },
  { id: 'Z4', name: '四格Z',    cells: [[0,0],[0,1],[1,1],[1,2]] },
  { id: 'O4', name: '四格方块', cells: [[0,0],[0,1],[1,0],[1,1]] },
  // Trominoes (2 pieces, 6 squares)
  { id: 'I3', name: '三格条',   cells: [[0,0],[0,1],[0,2]] },
  { id: 'V3', name: '三格角',   cells: [[0,0],[1,0],[1,1]] },
  // Domino (1 piece, 2 squares)
  { id: 'I2', name: '双格条',   cells: [[0,0],[0,1]] },
  // Monomino (1 piece, 1 square)
  { id: 'I1', name: '单格珠',   cells: [[0,0]] },
];

export function normalizeCells(cells) {
  let minR = Infinity;
  let minC = Infinity;
  for (const [r, c] of cells) {
    if (r < minR) minR = r;
    if (c < minC) minC = c;
  }
  const norm = cells.map(([r, c]) => [r - minR, c - minC]);
  norm.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return norm;
}

export function cellsSignature(cells) {
  return cells.map(([r, c]) => `${r},${c}`).join(';');
}

export function transformCells(cells, rot = 0, flip = false) {
  const rSteps = ((rot % 4) + 4) % 4;
  const out = cells.map(([r, c]) => {
    let nr = r;
    let nc = flip ? -c : c;
    for (let i = 0; i < rSteps; i++) {
      const tmp = nr;
      nr = nc;
      nc = -tmp;
    }
    return [nr, nc];
  });
  return normalizeCells(out);
}

// Precompute all unique dihedral orientations for every piece (for ultra-fast legality & AI checks)
export const PIECES = RAW_PIECES.map((raw) => {
  const base = normalizeCells(raw.cells);
  const seen = new Set();
  const orientations = [];
  for (const flip of [false, true]) {
    for (let rot = 0; rot < 4; rot++) {
      const cells = transformCells(base, rot, flip);
      const sig = cellsSignature(cells);
      if (!seen.has(sig)) {
        seen.add(sig);
        let maxR = 0;
        let maxC = 0;
        for (const [r, c] of cells) {
          if (r > maxR) maxR = r;
          if (c > maxC) maxC = c;
        }
        orientations.push({
          rot,
          flip,
          cells,
          height: maxR + 1,
          width: maxC + 1,
        });
      }
    }
  }
  return {
    id: raw.id,
    name: raw.name,
    size: base.length,
    cells: base,
    orientations,
  };
});

export const PIECE_MAP = new Map(PIECES.map((p) => [p.id, p]));
export const ALL_PIECE_IDS = PIECES.map((p) => p.id);

export function getOrientedCells(pieceId, rot = 0, flip = false) {
  const piece = PIECE_MAP.get(pieceId);
  if (!piece) return [];
  return transformCells(piece.cells, rot, flip);
}

// ============================================================
// Board & Placement Validation
// ============================================================
const ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const DIAG  = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

export function createBoard(size) {
  return Array.from({ length: size }, () => new Array(size).fill(0));
}

export function cloneBoard(board) {
  return board.map((row) => row.slice());
}

export function inBounds(size, r, c) {
  return r >= 0 && r < size && c >= 0 && c < size;
}

export function getStartPoints(modeId, duoStart = 'star') {
  if (modeId === 'duo' && duoStart === 'corner') {
    return { 1: [0, 0], 3: [13, 13] };
  }
  return getModeConfig(modeId).starts;
}

// Validate placing `cells` (normalized local coords) with top-left offset (anchorR, anchorC)
// for `color` on `state`. Returns { ok, reason, absCells }.
export function validatePlacement(state, color, pieceId, rot, flip, anchorR, anchorC) {
  const cfg = getModeConfig(state.modeId);
  const size = cfg.boardSize;

  if (!state.remaining[color] || !state.remaining[color].includes(pieceId)) {
    return { ok: false, reason: '该棋子已使用', absCells: [] };
  }

  const localCells = getOrientedCells(pieceId, rot, flip);
  const absCells = localCells.map(([dr, dc]) => [anchorR + dr, anchorC + dc]);

  // 1. Bounds & overlap
  for (const [r, c] of absCells) {
    if (!inBounds(size, r, c)) {
      return { ok: false, reason: '超出棋盘边界', absCells };
    }
    if (state.board[r][c] !== 0) {
      return { ok: false, reason: '与已有棋子重叠', absCells };
    }
  }

  const isFirstMove = state.remaining[color].length === 21;

  // 2. First move must cover starting square
  if (isFirstMove) {
    const starts = state.starts || getStartPoints(state.modeId, state.duoStart);
    const [sr, sc] = starts[color];
    const coversStart = absCells.some(([r, c]) => r === sr && c === sc);
    if (!coversStart) {
      const label = state.modeId === 'duo' && state.duoStart !== 'corner' ? '起始星位' : '本方起始角落';
      return { ok: false, reason: `首枚棋子必须覆盖${label}`, absCells };
    }
    return { ok: true, reason: '', absCells };
  }

  // 3. Subsequent moves: NO orthogonal edge contact with same color, AND >= 1 diagonal corner contact!
  let hasDiagCorner = false;
  for (const [r, c] of absCells) {
    for (const [dr, dc] of ORTHO) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(size, nr, nc) && state.board[nr][nc] === color) {
        return { ok: false, reason: '同色棋子不可边对边接触', absCells };
      }
    }
    for (const [dr, dc] of DIAG) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(size, nr, nc) && state.board[nr][nc] === color) {
        hasDiagCorner = true;
      }
    }
  }

  if (!hasDiagCorner) {
    return { ok: false, reason: '必须与同色已有棋子角对角相连', absCells };
  }

  return { ok: true, reason: '', absCells };
}

// Find all empty cells that are valid diagonal anchor points for `color`
// (i.e. empty, diagonally adjacent to `color`, and NOT orthogonally adjacent to `color`!)
export function getCornerAnchors(state, color) {
  const cfg = getModeConfig(state.modeId);
  const size = cfg.boardSize;

  if (state.remaining[color].length === 21) {
    const starts = state.starts || getStartPoints(state.modeId, state.duoStart);
    const [sr, sc] = starts[color];
    return state.board[sr][sc] === 0 ? [[sr, sc]] : [];
  }

  const anchors = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (state.board[r][c] !== 0) continue;

      let touchesEdge = false;
      for (const [dr, dc] of ORTHO) {
        const nr = r + dr;
        const nc = c + dc;
        if (inBounds(size, nr, nc) && state.board[nr][nc] === color) {
          touchesEdge = true;
          break;
        }
      }
      if (touchesEdge) continue;

      let touchesCorner = false;
      for (const [dr, dc] of DIAG) {
        const nr = r + dr;
        const nc = c + dc;
        if (inBounds(size, nr, nc) && state.board[nr][nc] === color) {
          touchesCorner = true;
          break;
        }
      }
      if (touchesCorner) anchors.push([r, c]);
    }
  }
  return anchors;
}

// Fast exact check: does `color` have at least ONE legal move left?
export function hasAnyLegalMove(state, color) {
  const rem = state.remaining[color];
  if (!rem || rem.length === 0) return false;

  const anchors = getCornerAnchors(state, color);
  if (anchors.length === 0) return false;

  // Check smallest pieces first (e.g. I1/I2/I3) for instantaneous early-exit when alive!
  for (let i = rem.length - 1; i >= 0; i--) {
    const piece = PIECE_MAP.get(rem[i]);
    for (const [ar, ac] of anchors) {
      for (const ori of piece.orientations) {
        for (const [dr, dc] of ori.cells) {
          const anchorR = ar - dr;
          const anchorC = ac - dc;
          if (validatePlacement(state, color, piece.id, ori.rot, ori.flip, anchorR, anchorC).ok) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

// ============================================================
// Official Mattel Scoring
// ============================================================
export function computeColorScore(state, color) {
  const rem = state.remaining[color] || [];
  let unplacedSquares = 0;
  for (const pid of rem) {
    unplacedSquares += PIECE_MAP.get(pid)?.size || 0;
  }

  let score = -unplacedSquares;
  let bonusLabel = '';
  if (rem.length === 0) {
    score = 15;
    bonusLabel = '清盘 +15';
    if (state.lastPieceByColor[color] === 'I1') {
      score = 20;
      bonusLabel = '单格收官 +20';
    }
  }
  return {
    color,
    score,
    unplacedSquares,
    placedSquares: 89 - unplacedSquares,
    remainingCount: rem.length,
    bonusLabel,
  };
}

export function computeStandings(state) {
  const cfg = getModeConfig(state.modeId);
  const colorScores = {};
  for (const c of cfg.colors) {
    colorScores[c] = computeColorScore(state, c);
  }

  const seatScores = [];
  for (const [seatStr, cols] of Object.entries(cfg.seatColors)) {
    const seat = Number(seatStr);
    const total = cols.reduce((acc, c) => acc + colorScores[c].score, 0);
    const placed = cols.reduce((acc, c) => acc + colorScores[c].placedSquares, 0);
    seatScores.push({ seat, colors: cols, score: total, placedSquares: placed });
  }
  seatScores.sort((a, b) => b.score - a.score || b.placedSquares - a.placedSquares);

  const topScore = seatScores[0].score;
  const winners = seatScores.filter((s) => s.score === topScore).map((s) => s.seat);

  return { colorScores, seatScores, winners };
}

// ============================================================
// Game State Lifecycle
// ============================================================
export function createMatchState(modeId = 'duo', options = {}) {
  const cfg = getModeConfig(modeId);
  const duoStart = cfg.id === 'duo' && options.duoStart === 'corner' ? 'corner' : 'star';
  const starts = getStartPoints(cfg.id, duoStart);
  const remaining = {};
  const blocked = {};
  const lastPieceByColor = {};
  for (const c of cfg.colors) {
    remaining[c] = ALL_PIECE_IDS.slice();
    blocked[c] = false;
    lastPieceByColor[c] = null;
  }

  return {
    modeId: cfg.id,
    duoStart,
    starts,
    boardSize: cfg.boardSize,
    board: createBoard(cfg.boardSize),
    // Stores move index (1-based) per cell so renderer draws crisp tile boundaries between separate pieces!
    tileBoard: createBoard(cfg.boardSize),
    colorsOrder: cfg.colors.slice(),
    turnIdx: 0,
    remaining,
    blocked,
    lastPieceByColor,
    moves: [], // [{ color, pieceId, rot, flip, anchorR, anchorC, cells, moveNum }]
    finished: false,
    standings: null,
  };
}

export function getCurrentColor(state) {
  if (state.finished) return 0;
  return state.colorsOrder[state.turnIdx];
}

export function getSeatForColor(modeId, color) {
  const cfg = getModeConfig(modeId);
  for (const [seatStr, cols] of Object.entries(cfg.seatColors)) {
    if (cols.includes(color)) return Number(seatStr);
  }
  return 1;
}

export function getActiveSeat(state) {
  if (state.finished) return null;
  return getSeatForColor(state.modeId, getCurrentColor(state));
}

export function cloneMatchState(s) {
  const remaining = {};
  for (const [k, arr] of Object.entries(s.remaining)) remaining[k] = arr.slice();
  return {
    ...s,
    board: cloneBoard(s.board),
    tileBoard: cloneBoard(s.tileBoard),
    colorsOrder: s.colorsOrder.slice(),
    remaining,
    blocked: { ...s.blocked },
    lastPieceByColor: { ...s.lastPieceByColor },
    moves: s.moves.map((m) => ({ ...m, cells: m.cells.map((p) => p.slice()) })),
    standings: s.standings ? structuredClone(s.standings) : null,
  };
}

export function applyPlacement(prevState, pieceId, rot, flip, anchorR, anchorC, actingSeat = null) {
  if (prevState.finished) return { ok: false, error: '对局已结束' };

  const color = getCurrentColor(prevState);
  const activeSeat = getActiveSeat(prevState);
  if (actingSeat && actingSeat !== activeSeat) {
    return { ok: false, error: '现在不是你的回合' };
  }

  const check = validatePlacement(prevState, color, pieceId, rot, flip, anchorR, anchorC);
  if (!check.ok) {
    return { ok: false, error: check.reason };
  }

  const next = cloneMatchState(prevState);
  const moveNum = next.moves.length + 1;
  for (const [r, c] of check.absCells) {
    next.board[r][c] = color;
    next.tileBoard[r][c] = moveNum;
  }

  next.remaining[color] = next.remaining[color].filter((id) => id !== pieceId);
  next.lastPieceByColor[color] = pieceId;
  next.moves.push({
    color,
    pieceId,
    rot: ((rot % 4) + 4) % 4,
    flip: Boolean(flip),
    anchorR,
    anchorC,
    cells: check.absCells,
    moveNum,
  });

  // Update blocked status for all colors & advance to next playable color
  const n = next.colorsOrder.length;
  const newlyBlocked = [];
  for (const c of next.colorsOrder) {
    if (!next.blocked[c] && !hasAnyLegalMove(next, c)) {
      next.blocked[c] = true;
      newlyBlocked.push(c);
    }
  }

  let foundNext = false;
  for (let step = 1; step <= n; step++) {
    const idx = (next.turnIdx + step) % n;
    const candColor = next.colorsOrder[idx];
    if (!next.blocked[candColor]) {
      next.turnIdx = idx;
      foundNext = true;
      break;
    }
  }

  if (!foundNext) {
    next.finished = true;
    next.standings = computeStandings(next);
  }

  return {
    ok: true,
    state: next,
    move: next.moves[next.moves.length - 1],
    newlyBlocked,
  };
}

// ============================================================
// Smart Blokus AI (Territory expansion + large pieces first + corner control + Monomino-last)
// ============================================================
export function chooseAiMove(state, difficulty = 'intermediate') {
  if (state.finished) return null;
  const color = getCurrentColor(state);
  const rem = state.remaining[color];
  if (!rem || rem.length === 0) return null;

  const anchors = getCornerAnchors(state, color);
  if (anchors.length === 0) return null;

  const size = state.boardSize;
  const center = (size - 1) / 2;
  const turnCount = state.moves.length;

  // Precompute opponent corner anchors so AI can reward blocking them!
  const oppAnchorSet = new Set();
  for (const c of state.colorsOrder) {
    if (c === color || state.blocked[c]) continue;
    for (const [r, col] of getCornerAnchors(state, c)) {
      oppAnchorSet.add(r * size + col);
    }
  }

  // Collect legal placements (deduplicated by occupied footprint)
  const candidates = [];
  const seenMoves = new Set();

  // Prioritize checking larger pieces first (capped if enormous branching to keep AI instant < 60ms)
  for (const pid of rem) {
    const piece = PIECE_MAP.get(pid);
    for (const [ar, ac] of anchors) {
      for (const ori of piece.orientations) {
        for (const [dr, dc] of ori.cells) {
          const anchorR = ar - dr;
          const anchorC = ac - dc;
          const key = `${pid}|${ori.rot}|${ori.flip ? 1 : 0}|${anchorR}|${anchorC}`;
          if (seenMoves.has(key)) continue;
          seenMoves.add(key);

          const check = validatePlacement(state, color, pid, ori.rot, ori.flip, anchorR, anchorC);
          if (!check.ok) continue;

          // Score this placement
          let score = piece.size * 18;

          // Strongly save the 1-square Monomino (I1) for the very end (+20 bonus!)
          if (pid === 'I1' && rem.length > 2) score -= 28;
          if (pid === 'I1' && rem.length === 1) score += 60;

          // Advance toward center in early/mid game to claim territory
          let avgDist = 0;
          let blockedOppCorners = 0;
          let newOwnCorners = 0;
          const tempSet = new Set(check.absCells.map(([r, c]) => r * size + c));

          for (const [r, c] of check.absCells) {
            avgDist += Math.hypot(r - center, c - center);
            if (oppAnchorSet.has(r * size + c)) blockedOppCorners++;

            // Count fresh open diagonal corners created by this piece
            for (const [ddr, ddc] of DIAG) {
              const nr = r + ddr;
              const nc = c + ddc;
              if (!inBounds(size, nr, nc) || state.board[nr][nc] !== 0 || tempSet.has(nr * size + nc)) {
                continue;
              }
              let edgeBlocked = false;
              for (const [odr, odc] of ORTHO) {
                const er = nr + odr;
                const ec = nc + odc;
                if (inBounds(size, er, ec) && (state.board[er][ec] === color || tempSet.has(er * size + ec))) {
                  edgeBlocked = true;
                  break;
                }
              }
              if (!edgeBlocked) newOwnCorners++;
            }
          }
          avgDist /= piece.size;

          const centerWeight = turnCount < 24 ? 3.2 : 1.0;
          score -= avgDist * centerWeight;
          score += newOwnCorners * 2.8;
          score += blockedOppCorners * (difficulty === 'master' ? 14 : 7);

          // Tiny jitter for organic variety
          score += Math.random() * (difficulty === 'beginner' ? 24 : 2.2);

          candidates.push({ pieceId: pid, rot: ori.rot, flip: ori.flip, anchorR, anchorC, score });
        }
      }
    }
    // Performance safeguard: once we have plenty of high-size pentomino moves in early game, cap search
    if (candidates.length > 420 && piece.size <= 3) break;
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0];
}
