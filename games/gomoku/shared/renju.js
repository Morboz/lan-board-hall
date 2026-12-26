// Professional Gomoku & RIF Renju Engine (五子棋 & 专业连珠规则引擎)
// Supports: Freestyle, Standard Exact-5, Renju Forbidden (3-3 / 4-4 / Overline with recursive false-3),
// 26 Canonical Renju Openings Recognition, Swap1 (三手交换), RIF 5-N (五手两打/三打), Swap2, and 3-tier AI.
// Compatible with both Node.js ESM and Browser ESM.

export const BOARD_SIZE = 15;
export const CENTER = 7; // H8 (7, 7)
export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = 2;

export const AXES = [
  [0, 1],  // Horizontal
  [1, 0],  // Vertical
  [1, 1],  // Diagonal \
  [1, -1], // Anti-diagonal /
];

export const COL_LABELS = 'ABCDEFGHIJKLMNO';

export function coordLabel(r, c) {
  return `${COL_LABELS[c]}${BOARD_SIZE - r}`;
}

export function inBounds(r, c) {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

export function createEmptyBoard() {
  return Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(EMPTY));
}

export function cloneBoard(board) {
  return board.map((row) => row.slice());
}

// ============================================================
// Rule Presets (From Beginner to Master)
// ============================================================
export const RULE_PRESETS = {
  freestyle: {
    id: 'freestyle',
    tier: '入门',
    name: '自由无禁手',
    shortName: '自由五子棋',
    desc: '任意位置落子，无禁手，五连及长连均算胜，适合新手轻松上手。',
    forbidden: false,
    exactFiveBlack: false,
    exactFiveWhite: false,
    opening: 'free', // free | swap1 | rif5n | swap2
    fifthCandidates: 0,
  },
  standard: {
    id: 'standard',
    tier: '标准',
    name: '精确五连',
    shortName: '标准无禁手',
    desc: '无禁手，但双方必须形成「精确五连」才算胜，六连及以上不算赢。',
    forbidden: false,
    exactFiveBlack: true,
    exactFiveWhite: true,
    opening: 'free',
    fifthCandidates: 0,
  },
  renju: {
    id: 'renju',
    tier: '进阶',
    name: '有禁手连珠',
    shortName: '禁手连珠',
    desc: '黑棋受三三、四四、长连禁手限制（五连优先），白棋无禁手；自由开局。',
    forbidden: true,
    exactFiveBlack: true,
    exactFiveWhite: false,
    opening: 'free',
    fifthCandidates: 0,
  },
  swap1: {
    id: 'swap1',
    tier: '专业',
    name: '三手可交换',
    shortName: '三手交换',
    desc: '26种标准连珠开局（黑1天元、白2近邻、黑3 5×5内）+ 三手后白方可选交换黑白 + 全套禁手。',
    forbidden: true,
    exactFiveBlack: true,
    exactFiveWhite: false,
    opening: 'swap1',
    fifthCandidates: 0,
  },
  rif5n: {
    id: 'rif5n',
    tier: '大师',
    name: '五手两打 (RIF)',
    shortName: '五手两打',
    desc: '国际连珠竞赛制：26种标准开局 + 三手可交换 + 黑5提出2个打点由白方择一保留 + 全套禁手。',
    forbidden: true,
    exactFiveBlack: true,
    exactFiveWhite: false,
    opening: 'rif5n',
    fifthCandidates: 2,
  },
  swap2: {
    id: 'swap2',
    tier: '国际',
    name: 'Swap2 世锦赛',
    shortName: 'Swap2无禁',
    desc: '国际无禁手锦标赛规则：先手全盘任摆3子，对手可选执黑/执白/再摆2子交回选色；精确五连胜。',
    forbidden: false,
    exactFiveBlack: true,
    exactFiveWhite: true,
    opening: 'swap2',
    fifthCandidates: 0,
  },
};

export function getPreset(id) {
  return RULE_PRESETS[id] || RULE_PRESETS.renju;
}

// ============================================================
// Win & Line Detection
// ============================================================
export function getConsecutiveLine(board, r, c, dr, dc, color) {
  const cells = [[r, c]];
  let nr = r + dr;
  let nc = c + dc;
  while (inBounds(nr, nc) && board[nr][nc] === color) {
    cells.push([nr, nc]);
    nr += dr;
    nc += dc;
  }
  nr = r - dr;
  nc = c - dc;
  while (inBounds(nr, nc) && board[nr][nc] === color) {
    cells.unshift([nr, nc]);
    nr -= dr;
    nc -= dc;
  }
  return cells;
}

export function checkWinAt(board, r, c, color, exactFive = false) {
  if (!inBounds(r, c) || board[r][c] !== color) return null;
  for (const [dr, dc] of AXES) {
    const line = getConsecutiveLine(board, r, c, dr, dc, color);
    if (exactFive ? line.length === 5 : line.length >= 5) {
      return line;
    }
  }
  return null;
}

export function hasExactFive(board, r, c, color) {
  for (const [dr, dc] of AXES) {
    if (getConsecutiveLine(board, r, c, dr, dc, color).length === 5) return true;
  }
  return false;
}

export function hasOverline(board, r, c, color) {
  for (const [dr, dc] of AXES) {
    if (getConsecutiveLine(board, r, c, dr, dc, color).length >= 6) return true;
  }
  return false;
}

// ============================================================
// Rigorous RIF Renju Forbidden Move Analyzer (黑棋禁手判定)
// Handles:
//   - Five-in-a-row priority (exact 5 overrides 3-3 & 4-4!)
//   - Overline (长连禁手: 6+ consecutive black stones)
//   - Double-Four (四四禁手: >= 2 fours including split fours & single-line double-four)
//   - Double-Three (三三禁手: >= 2 true open threes with recursive false-3 filtering)
// ============================================================

// Check if playing at (er, ec) by BLACK creates an exact 5 along axis (dr, dc)
function makesExactFiveAlongAxis(board, er, ec, dr, dc) {
  if (!inBounds(er, ec) || board[er][ec] !== EMPTY) return false;
  let count = 1;
  let r = er + dr;
  let c = ec + dc;
  while (inBounds(r, c) && board[r][c] === BLACK) {
    count++;
    r += dr;
    c += dc;
  }
  r = er - dr;
  c = ec - dc;
  while (inBounds(r, c) && board[r][c] === BLACK) {
    count++;
    r -= dr;
    c -= dc;
  }
  return count === 5;
}

// Given board ALREADY has board[r][c] = BLACK:
// Count how many distinct "Fours" (四, both 活四 and 冲四) pass through (r, c) on axis (dr, dc).
// A "Four" is a threat where placing ONE black stone at some empty cell on this axis within [-4..+4]
// creates an EXACT 5 containing (r, c).
// Note: A Straight Four (_XXXX_) has TWO five-making cells, yet counts as ONE four (not two)!
// Meanwhile a single-line Double-Four like X_XXX_X (with center X) has two five-making cells whose
// resulting 5-in-a-row segments are NOT both inside a single straight-4 — it counts as TWO fours!
function analyzeAxisFours(board, r, c, dr, dc) {
  const fivePoints = [];
  for (let d = -4; d <= 4; d++) {
    if (d === 0) continue;
    const tr = r + dr * d;
    const tc = c + dc * d;
    if (!inBounds(tr, tc) || board[tr][tc] !== EMPTY) continue;

    // Temporarily place at (tr, tc) and check if the exact-5 segment covers (r, c)
    board[tr][tc] = BLACK;
    const line = getConsecutiveLine(board, tr, tc, dr, dc, BLACK);
    board[tr][tc] = EMPTY;

    if (line.length === 5) {
      const includesOrigin = line.some(([lr, lc]) => lr === r && lc === c);
      if (includesOrigin) {
        fivePoints.push({ r: tr, c: tc, d });
      }
    }
  }

  if (fivePoints.length === 0) return { fourCount: 0, isStraightFour: false, fivePoints };
  if (fivePoints.length === 1) return { fourCount: 1, isStraightFour: false, fivePoints };

  // Two or more five-making empty points on the SAME axis!
  // Check if they are simply the two ends of a single Straight Four (_XXXX_):
  // That happens iff there are exactly 2 five-points and they are separated by distance 5
  // with 4 consecutive BLACK stones strictly between them!
  if (fivePoints.length === 2) {
    const a = fivePoints[0];
    const b = fivePoints[1];
    if (Math.abs(b.d - a.d) === 5) {
      const minD = Math.min(a.d, b.d);
      let allBlackBetween = true;
      for (let k = minD + 1; k < minD + 5; k++) {
        if (board[r + dr * k][c + dc * k] !== BLACK) {
          allBlackBetween = false;
          break;
        }
      }
      if (allBlackBetween) {
        return { fourCount: 1, isStraightFour: true, fivePoints };
      }
    }
  }

  // Otherwise (e.g., X_XXX_X or XX_X_XX or X_XX_X_X), this single line itself creates >= 2 distinct fours!
  return { fourCount: fivePoints.length, isStraightFour: false, fivePoints };
}

// Check if board (which ALREADY has board[r][c] = BLACK) forms a TRUE Open Three (真活三)
// along axis (dr, dc) passing through (r, c).
// Definition (RIF Renju):
//   An Open Three along axis (dr, dc) exists iff:
//   1. It is NOT already a Four on this axis.
//   2. There exists at least one empty cell (er, ec) on this axis (within [-3..+3]) such that:
//      a) Placing BLACK at (er, ec) creates a Straight Four (活四, _XXXX_) on this axis covering (r, c)
//      b) (er, ec) itself is NOT a forbidden move for BLACK (recursive check! Filters 假活三!)
function hasTrueOpenThreeOnAxis(board, r, c, dr, dc, depth = 0) {
  if (depth > 4) return false;

  // If this axis already has a Four through (r, c), it's a Four, not an Open Three
  if (analyzeAxisFours(board, r, c, dr, dc).fourCount > 0) return false;

  for (let d = -3; d <= 3; d++) {
    if (d === 0) continue;
    const er = r + dr * d;
    const ec = c + dc * d;
    if (!inBounds(er, ec) || board[er][ec] !== EMPTY) continue;

    // Test placing BLACK at (er, ec)
    board[er][ec] = BLACK;
    const axisRes = analyzeAxisFours(board, er, ec, dr, dc);
    let formsStraightFourCoveringOrigin = false;

    if (axisRes.isStraightFour) {
      // Check that the 4-stone straight-four segment includes (r, c)
      const a = axisRes.fivePoints[0];
      const b = axisRes.fivePoints[1];
      const minR = Math.min(a.r, b.r);
      const maxR = Math.max(a.r, b.r);
      const minC = Math.min(a.c, b.c);
      const maxC = Math.max(a.c, b.c);
      if (r >= minR && r <= maxR && c >= minC && c <= maxC) {
        formsStraightFourCoveringOrigin = true;
      }
    }
    board[er][ec] = EMPTY;

    if (formsStraightFourCoveringOrigin) {
      // Crucial RIF rule: (er, ec) must be a LEGAL (non-forbidden) move for Black!
      const check = analyzeBlackForbidden(board, er, ec, depth + 1);
      if (!check.forbidden) {
        return true;
      }
    }
  }
  return false;
}

// Main RIF Forbidden Move Entry Point for an EMPTY cell (r, c) when Black considers playing there.
// Returns { forbidden: boolean, type: null | 'overline' | 'double-four' | 'double-three', label: string }
export function analyzeBlackForbidden(board, r, c, depth = 0) {
  if (!inBounds(r, c) || board[r][c] !== EMPTY) {
    return { forbidden: false, type: null, label: '' };
  }

  board[r][c] = BLACK;

  // Rule 1: Exact 5 ALWAYS wins for Black, overriding 3-3 and 4-4!
  if (hasExactFive(board, r, c, BLACK)) {
    board[r][c] = EMPTY;
    return { forbidden: false, type: null, label: '' };
  }

  // Rule 2: Overline (6+ consecutive stones) is forbidden!
  if (hasOverline(board, r, c, BLACK)) {
    board[r][c] = EMPTY;
    return { forbidden: true, type: 'overline', label: '长连禁手' };
  }

  // Rule 3: Double-Four (四四禁手)
  let totalFours = 0;
  for (const [dr, dc] of AXES) {
    totalFours += analyzeAxisFours(board, r, c, dr, dc).fourCount;
    if (totalFours >= 2) {
      board[r][c] = EMPTY;
      return { forbidden: true, type: 'double-four', label: '四四禁手' };
    }
  }

  // Rule 4: Double-Three (三三禁手) with recursive false-open-three filtering
  let openThrees = 0;
  for (const [dr, dc] of AXES) {
    if (hasTrueOpenThreeOnAxis(board, r, c, dr, dc, depth)) {
      openThrees++;
      if (openThrees >= 2) {
        board[r][c] = EMPTY;
        return { forbidden: true, type: 'double-three', label: '三三禁手' };
      }
    }
  }

  board[r][c] = EMPTY;
  return { forbidden: false, type: null, label: '' };
}

// Compute map of all currently forbidden intersections for Black ("r,c" -> { type, label })
export function getAllForbiddenPoints(board) {
  const map = new Map();
  // Optimization: a forbidden move can only occur within Chebyshev distance 2 of at least two black stones
  const blackStones = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] === BLACK) blackStones.push([r, c]);
    }
  }
  if (blackStones.length < 4) return map; // Impossible to form 3-3, 4-4, or 6-in-a-row with < 4 stones

  const candidates = new Set();
  for (const [br, bc] of blackStones) {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const nr = br + dr;
        const nc = bc + dc;
        if (inBounds(nr, nc) && board[nr][nc] === EMPTY) {
          candidates.add(nr * BOARD_SIZE + nc);
        }
      }
    }
  }

  for (const idx of candidates) {
    const r = Math.floor(idx / BOARD_SIZE);
    const c = idx % BOARD_SIZE;
    const res = analyzeBlackForbidden(board, r, c);
    if (res.forbidden) {
      map.set(`${r},${c}`, res);
    }
  }
  return map;
}

// ============================================================
// 26 Standard Renju Openings Recognizer (26种标准连珠开局)
// Normalized under all 8 board symmetries:
//   Move 1 = (0, 0) at Tian Yuan (7,7)
//   Direct (直指): Move 2 normalized to (0, 1) -> right of center (or up in Japanese diagrams: (-1,0))
//   Indirect (斜指): Move 2 normalized to (-1, 1) -> top-right diagonal
// Let's use standard Renju orientation:
//   Direct (直指): m1=(0,0), m2=(0,-1) [i.e. dr=-1, dc=0, directly ABOVE Tian Yuan], m3 has dc >= 0!
//   Indirect (斜指): m1=(0,0), m2=(-1,1) [up-right], m3 normalized to upper-left half (dr + dc <= 0)!
// ============================================================
// Coordinates below are (dr, dc) relative to H8=(7,7), where dr = r - 7 (negative = UP), dc = c - 7 (positive = RIGHT)
const DIRECT_OPENINGS = {
  // m2 = (-1, 0) [H9], m3 has dc >= 0 (13 direct openings)
  '-2,0': { name: '寒星', type: '直指', eval: '经典平衡，变化深邃' },
  '-2,1': { name: '溪月', type: '直指', eval: '黑方犀利，常见强攻局' },
  '-2,2': { name: '疏星', type: '直指', eval: '大开大合，白方易防' },
  '-1,1': { name: '花月', type: '直指', eval: '著名黑必胜开局（蒲月姐妹局）' },
  '-1,2': { name: '残月', type: '直指', eval: '黑方攻势紧凑' },
  '0,1':  { name: '雨月', type: '直指', eval: '变化丰富，攻防均衡' },
  '0,2':  { name: '金星', type: '直指', eval: '外势开阔，中盘较量' },
  '1,0':  { name: '松月', type: '直指', eval: '黑方强攻，定式繁多' },
  '1,1':  { name: '丘月', type: '直指', eval: '双方均势，流行竞技局' },
  '1,2':  { name: '新月', type: '直指', eval: '黑方稳健，易成大阵' },
  '2,0':  { name: '瑞星', type: '直指', eval: '经典对称，攻守兼备' },
  '2,1':  { name: '山月', type: '直指', eval: '灵活多变，战术精彩' },
  '2,2':  { name: '游星', type: '直指', eval: '罕见奇局，白方稍优' },
};

const INDIRECT_OPENINGS = {
  // m2 = (-1, 1) [I9], m3 normalized across main anti-diagonal (dr <= -dc, i.e., dr + dc <= 0)
  // Wait: axis of symmetry of (0,0) and (-1,1) is the line dr = -dc (x + y = 0).
  // Reflection across dr = -dc maps (dr, dc) -> (-dc, -dr)!
  // Let's normalize so that dr <= -dc (i.e. dr + dc <= 0)!
  '-2,2':  { name: '长星', type: '斜指', eval: '一线延展，白方较易应付' },
  '-2,1':  { name: '峡月', type: '斜指', eval: '黑方凌厉，经典强攻局' },
  '-2,0':  { name: '恒星', type: '斜指', eval: '稳健平衡，名家常用' },
  '-2,-1': { name: '水月', type: '斜指', eval: '变化诡谲，黑方主动' },
  '-2,-2': { name: '流星', type: '斜指', eval: '空间广阔，白方从容' },
  '-1,0':  { name: '云月', type: '斜指', eval: '四大名局之一，极其均衡' },
  '-1,-1': { name: '浦月', type: '斜指', eval: '著名黑必胜开局，杀招犀利' },
  '-1,-2': { name: '岚月', type: '斜指', eval: '黑方攻势强劲，定式经典' },
  '0,-1':  { name: '银月', type: '斜指', eval: '双方均势，布局优雅' },
  '0,-2':  { name: '明星', type: '斜指', eval: '战术明快，攻防激烈' },
  '1,-1':  { name: '斜月', type: '斜指', eval: '著名斜指名局，变化精妙' },
  '1,-2':  { name: '名月', type: '斜指', eval: '黑方稳健有力' },
  '2,-2':  { name: '彗星', type: '斜指', eval: '斜线对峙，白方易反击' },
};

export function identifyOpening(moves) {
  if (!moves || moves.length < 3) return null;
  const m1 = moves[0];
  const m2 = moves[1];
  const m3 = moves[2];
  if (m1.r !== CENTER || m1.c !== CENTER) return null;

  const d2r = m2.r - CENTER;
  const d2c = m2.c - CENTER;
  const d3r = m3.r - CENTER;
  const d3c = m3.c - CENTER;

  if (Math.max(Math.abs(d2r), Math.abs(d2c)) !== 1) return null;
  if (Math.max(Math.abs(d3r), Math.abs(d3c)) > 2) return null;

  // All 8 dihedral symmetries of the square
  const transforms = [
    (r, c) => [r, c],
    (r, c) => [c, -r],
    (r, c) => [-r, -c],
    (r, c) => [-c, r],
    (r, c) => [r, -c],
    (r, c) => [-r, c],
    (r, c) => [c, r],
    (r, c) => [-c, -r],
  ];

  const isDirect = d2r === 0 || d2c === 0;
  for (const tf of transforms) {
    const [t2r, t2c] = tf(d2r, d2c);
    const [t3r, t3c] = tf(d3r, d3c);
    if (isDirect) {
      if (t2r === -1 && t2c === 0 && t3c >= 0) {
        const found = DIRECT_OPENINGS[`${t3r},${t3c}`];
        if (found) return found;
      }
    } else {
      if (t2r === -1 && t2c === 1 && t3r + t3c <= 0) {
        const found = INDIRECT_OPENINGS[`${t3r},${t3c}`];
        if (found) return found;
      }
    }
  }
  return null;
}

// ============================================================
// Complete Game & Opening State Machine
// ============================================================
// Phases:
//   'play'                - Normal alternating play (or moves 1..3/4 before opening decisions)
//   'swap1_decide'        - After move 3 in Swap1/RIF5N: original White seat chooses keep White or swap to Black
//   'swap2_decide'        - After move 3 in Swap2: seat 2 chooses Black, White, or Place 2 more stones
//   'swap2_extra'         - Seat 2 places white-4 and black-5
//   'swap2_final_decide'  - Seat 1 chooses Black or White after seeing 5 stones
//   'rif5n_propose'       - Black places N candidate spots for move 5
//   'rif5n_choose'        - White picks 1 candidate spot to keep as actual move 5
//   'finished'            - Game over
//
// Seat mapping:
//   seatRoles = { 1: BLACK | WHITE, 2: BLACK | WHITE }
//   This allows players to SWAP colors mid-opening cleanly while keeping their seat/nickname!

export function createMatchState(presetId = 'renju', options = {}) {
  const preset = getPreset(presetId);
  const fifthCount =
    preset.opening === 'rif5n'
      ? Math.max(2, Math.min(3, Number(options.fifthCandidates) || preset.fifthCandidates || 2))
      : 0;

  return {
    presetId: preset.id,
    forbiddenMode: options.forbiddenMode === 'lose' ? 'lose' : 'block', // 'block' (软禁) | 'lose' (抓禁判负)
    fifthCount,
    board: createEmptyBoard(),
    moves: [], // [{ r, c, color, moveNum }]
    phase: 'play',
    turnColor: BLACK, // whose stone color is to move when in 'play'
    decisionSeat: null, // seat 1 or 2 who needs to make an opening decision
    seatRoles: { 1: BLACK, 2: WHITE }, // seat -> BLACK(1) or WHITE(2)
    candidates: [], // [{ r, c, label }] during rif5n_propose / rif5n_choose
    openingInfo: null, // recognized 26-opening metadata
    winnerColor: 0, // 0, BLACK, WHITE, or -1 (draw)
    winReason: '',
    winLine: null, // [[r,c], ...]
    forbiddenMoveAt: null, // { r, c, label } if lost by forbidden move
    swapHistory: [], // human-readable opening log
  };
}

export function getSeatForColor(state, color) {
  return state.seatRoles[1] === color ? 1 : 2;
}

export function getActiveSeat(state) {
  if (state.phase === 'finished') return null;
  if (state.decisionSeat) return state.decisionSeat;
  if (state.phase === 'rif5n_propose') return getSeatForColor(state, BLACK);
  if (state.phase === 'rif5n_choose') return getSeatForColor(state, WHITE);
  return getSeatForColor(state, state.turnColor);
}

// Returns geometric placement restriction for the current board click (if any)
export function getOpeningZone(state) {
  const preset = getPreset(state.presetId);
  const n = state.moves.length;

  if (state.phase === 'play' && (preset.opening === 'swap1' || preset.opening === 'rif5n')) {
    if (n === 0) return { minR: 7, maxR: 7, minC: 7, maxC: 7, hint: '黑1 须落于天元 (H8)' };
    if (n === 1) return { minR: 6, maxR: 8, minC: 6, maxC: 8, hint: '白2 须落于天元 3×3 近邻内（直指或斜指）' };
    if (n === 2) return { minR: 5, maxR: 9, minC: 5, maxC: 9, hint: '黑3 须落于天元 5×5 范围内（构成26种标准开局）' };
  }
  return null;
}

export function isCellInZone(r, c, zone) {
  if (!zone) return true;
  return r >= zone.minR && r <= zone.maxR && c >= zone.minC && c <= zone.maxC;
}

// Validate & apply a board placement (normal play, swap2_extra, or rif5n_propose)
export function applyBoardClick(prevState, r, c, actingSeat) {
  if (!inBounds(r, c)) return { ok: false, error: '超出棋盘范围' };
  if (prevState.phase === 'finished') return { ok: false, error: '对局已结束' };

  const activeSeat = getActiveSeat(prevState);
  if (actingSeat && actingSeat !== activeSeat) {
    return { ok: false, error: '当前不是你的操作回合' };
  }

  const preset = getPreset(prevState.presetId);

  // Case A: White choosing one of Black's 5-N candidate stones
  if (prevState.phase === 'rif5n_choose') {
    const picked = prevState.candidates.find((pt) => pt.r === r && pt.c === c);
    if (!picked) {
      return { ok: false, error: '请点击棋盘上带有字母标记的金色打点来保留黑5' };
    }
    const next = structuredCloneState(prevState);
    next.board[r][c] = BLACK;
    next.moves.push({ r, c, color: BLACK, moveNum: next.moves.length + 1 });
    next.candidates = [];
    next.phase = 'play';
    next.turnColor = WHITE;
    next.decisionSeat = null;
    next.swapHistory.push(`五手打点：白方保留 ${picked.label} (${coordLabel(r, c)})`);
    return { ok: true, state: next, action: 'rif5n_picked', lastPoint: { r, c, color: BLACK } };
  }

  // Case B: Black proposing 5-N candidate spots (toggleable before confirmation or auto-advance)
  if (prevState.phase === 'rif5n_propose') {
    if (prevState.board[r][c] !== EMPTY) return { ok: false, error: '此处已有棋子' };

    const next = structuredCloneState(prevState);
    const existingIdx = next.candidates.findIndex((pt) => pt.r === r && pt.c === c);
    if (existingIdx >= 0) {
      // Remove candidate if clicked again
      next.candidates.splice(existingIdx, 1);
      next.candidates.forEach((pt, i) => (pt.label = String.fromCharCode(65 + i)));
      return { ok: true, state: next, action: 'candidate_removed' };
    }

    if (next.candidates.length >= next.fifthCount) {
      return { ok: false, error: `已选满 ${next.fifthCount} 个打点，请点击「确认打点」或点击已有打点取消` };
    }

    if (preset.forbidden) {
      const fb = analyzeBlackForbidden(next.board, r, c);
      if (fb.forbidden) {
        return { ok: false, error: `打点不能设在禁手位置（${fb.label}）` };
      }
    }

    next.candidates.push({
      r,
      c,
      label: String.fromCharCode(65 + next.candidates.length),
    });
    return { ok: true, state: next, action: 'candidate_added' };
  }

  // Case C: Swap2 extra 2 stones (White 4, then Black 5) placed by seat 2
  if (prevState.phase === 'swap2_extra') {
    if (prevState.board[r][c] !== EMPTY) return { ok: false, error: '此处已有棋子' };
    const next = structuredCloneState(prevState);
    const color = next.moves.length === 3 ? WHITE : BLACK;
    next.board[r][c] = color;
    next.moves.push({ r, c, color, moveNum: next.moves.length + 1 });

    if (next.moves.length === 4) {
      next.turnColor = BLACK;
      // Still seat 2 placing black 5
      next.decisionSeat = prevState.decisionSeat;
    } else if (next.moves.length === 5) {
      next.phase = 'swap2_final_decide';
      // Hand choice back to original seat 1!
      next.decisionSeat = prevState.decisionSeat === 2 ? 1 : 2;
      next.turnColor = WHITE;
      next.swapHistory.push('后手方补摆第4、5手，请先手方选色');
    }
    return { ok: true, state: next, action: 'move', lastPoint: { r, c, color } };
  }

  // Case D: Normal play (or opening moves 1..4)
  if (prevState.phase !== 'play') {
    return { ok: false, error: '当前处于开局决策阶段，请先完成开局选择' };
  }
  if (prevState.board[r][c] !== EMPTY) return { ok: false, error: '此处已有棋子' };

  const zone = getOpeningZone(prevState);
  if (!isCellInZone(r, c, zone)) {
    return { ok: false, error: zone.hint };
  }

  const color = prevState.turnColor;

  // Check Renju forbidden moves for Black
  if (preset.forbidden && color === BLACK) {
    const fb = analyzeBlackForbidden(prevState.board, r, c);
    if (fb.forbidden) {
      if (prevState.forbiddenMode === 'block') {
        return { ok: false, error: `黑棋禁手（${fb.label}），无法落子`, forbiddenHit: fb };
      }
      // Professional strict mode: playing a forbidden move immediately loses!
      const next = structuredCloneState(prevState);
      next.board[r][c] = BLACK;
      next.moves.push({ r, c, color: BLACK, moveNum: next.moves.length + 1, forbidden: fb.label });
      next.phase = 'finished';
      next.winnerColor = WHITE;
      next.winReason = `黑棋走入${fb.label}，判白棋胜！`;
      next.forbiddenMoveAt = { r, c, label: fb.label };
      return { ok: true, state: next, action: 'forbidden_loss', lastPoint: { r, c, color: BLACK } };
    }
  }

  const next = structuredCloneState(prevState);
  next.board[r][c] = color;
  next.moves.push({ r, c, color, moveNum: next.moves.length + 1 });

  // Identify 26-opening after move 3
  if (next.moves.length === 3) {
    next.openingInfo = identifyOpening(next.moves);
  }

  // Check victory
  const exactFive = color === BLACK ? preset.exactFiveBlack : preset.exactFiveWhite;
  const winLine = checkWinAt(next.board, r, c, color, exactFive);
  if (winLine) {
    next.phase = 'finished';
    next.winnerColor = color;
    next.winLine = winLine;
    next.winReason = color === BLACK ? '黑棋五连获胜！' : '白棋五连获胜！';
    return { ok: true, state: next, action: 'win', lastPoint: { r, c, color } };
  }

  // Check full-board draw
  if (next.moves.length >= BOARD_SIZE * BOARD_SIZE) {
    next.phase = 'finished';
    next.winnerColor = -1;
    next.winReason = '棋盘已满，双方和棋！';
    return { ok: true, state: next, action: 'draw', lastPoint: { r, c, color } };
  }

  // Opening Phase Transitions!
  const moveCount = next.moves.length;

  // 1) Swap1 or RIF5N: Provisional Black places moves 1, 2, 3 to specify one of the 26 openings,
  //    then Provisional White decides whether to swap!
  const provBlackSeat = getSeatForColor(next, BLACK);
  const provWhiteSeat = getSeatForColor(next, WHITE);
  if ((preset.opening === 'swap1' || preset.opening === 'rif5n') && moveCount < 3) {
    next.turnColor = color === BLACK ? WHITE : BLACK;
    next.decisionSeat = provBlackSeat;
    return { ok: true, state: next, action: 'move', lastPoint: { r, c, color } };
  }
  if ((preset.opening === 'swap1' || preset.opening === 'rif5n') && moveCount === 3) {
    next.phase = 'swap1_decide';
    next.decisionSeat = provWhiteSeat;
    next.turnColor = WHITE;
    return { ok: true, state: next, action: 'move', lastPoint: { r, c, color } };
  }

  // 2) RIF5N after Move 4 -> Black proposes N candidate spots for Move 5!
  if (preset.opening === 'rif5n' && moveCount === 4) {
    next.phase = 'rif5n_propose';
    next.decisionSeat = null;
    next.turnColor = BLACK;
    next.candidates = [];
    return { ok: true, state: next, action: 'move', lastPoint: { r, c, color } };
  }

  // 3) Swap2: Provisional Black places moves 1, 2, 3 consecutively, then Provisional White decides!
  if (preset.opening === 'swap2' && moveCount < 3) {
    next.turnColor = color === BLACK ? WHITE : BLACK;
    next.decisionSeat = provBlackSeat;
    return { ok: true, state: next, action: 'move', lastPoint: { r, c, color } };
  }
  if (preset.opening === 'swap2' && moveCount === 3) {
    next.phase = 'swap2_decide';
    next.decisionSeat = provWhiteSeat;
    next.turnColor = WHITE;
    return { ok: true, state: next, action: 'move', lastPoint: { r, c, color } };
  }

  // Normal turn alternation
  next.turnColor = color === BLACK ? WHITE : BLACK;
  next.decisionSeat = null;
  return { ok: true, state: next, action: 'move', lastPoint: { r, c, color } };
}

// Confirm Black's 5-N candidates -> hand choice to White
export function confirmRif5Candidates(prevState, actingSeat) {
  if (prevState.phase !== 'rif5n_propose') return { ok: false, error: '当前不是五手打点阶段' };
  const blackSeat = getSeatForColor(prevState, BLACK);
  if (actingSeat && actingSeat !== blackSeat) return { ok: false, error: '当前由黑方提交打点' };
  if (prevState.candidates.length !== prevState.fifthCount) {
    return { ok: false, error: `请先在棋盘上选满 ${prevState.fifthCount} 个打点` };
  }

  const next = structuredCloneState(prevState);
  next.phase = 'rif5n_choose';
  next.decisionSeat = getSeatForColor(next, WHITE);
  next.swapHistory.push(
    `黑5打点：${next.candidates.map((pt) => `${pt.label}(${coordLabel(pt.r, pt.c)})`).join(' / ')}`
  );
  return { ok: true, state: next, action: 'candidates_submitted' };
}

// Handle Swap1 / Swap2 opening decisions
// choice:
//   For 'swap1_decide': 'keep' | 'swap'
//   For 'swap2_decide': 'choose_black' | 'choose_white' | 'place_two'
//   For 'swap2_final_decide': 'choose_black' | 'choose_white'
export function applyOpeningDecision(prevState, choice, actingSeat) {
  if (actingSeat && prevState.decisionSeat !== actingSeat) {
    return { ok: false, error: '当前不是你的决策回合' };
  }

  const next = structuredCloneState(prevState);

  if (prevState.phase === 'swap1_decide') {
    if (choice === 'swap') {
      const old1 = next.seatRoles[1];
      next.seatRoles[1] = next.seatRoles[2];
      next.seatRoles[2] = old1;
      next.swapHistory.push('三手交换：原白方选择交换执黑！');
    } else if (choice === 'keep') {
      next.swapHistory.push('三手交换：白方选择不交换，继续执白');
    } else {
      return { ok: false, error: '无效选择' };
    }
    next.phase = 'play';
    next.turnColor = WHITE;
    next.decisionSeat = null;
    return { ok: true, state: next, action: 'swap_decided', swapped: choice === 'swap' };
  }

  if (prevState.phase === 'swap2_decide') {
    const decider = prevState.decisionSeat; // seat 2
    const other = decider === 2 ? 1 : 2;
    if (choice === 'choose_black') {
      next.seatRoles[decider] = BLACK;
      next.seatRoles[other] = WHITE;
      next.phase = 'play';
      next.turnColor = WHITE;
      next.decisionSeat = null;
      next.swapHistory.push('Swap2：后手方选择执黑');
      return { ok: true, state: next, action: 'swap_decided', swapped: true };
    }
    if (choice === 'choose_white') {
      next.seatRoles[decider] = WHITE;
      next.seatRoles[other] = BLACK;
      next.phase = 'play';
      next.turnColor = WHITE;
      next.decisionSeat = null;
      next.swapHistory.push('Swap2：后手方选择执白');
      return { ok: true, state: next, action: 'swap_decided', swapped: false };
    }
    if (choice === 'place_two') {
      next.phase = 'swap2_extra';
      next.decisionSeat = decider;
      next.turnColor = WHITE;
      next.swapHistory.push('Swap2：后手方选择补摆两子（白4、黑5）');
      return { ok: true, state: next, action: 'swap2_extra_start' };
    }
    return { ok: false, error: '无效选择' };
  }

  if (prevState.phase === 'swap2_final_decide') {
    const decider = prevState.decisionSeat; // seat 1
    const other = decider === 1 ? 2 : 1;
    if (choice === 'choose_black') {
      next.seatRoles[decider] = BLACK;
      next.seatRoles[other] = WHITE;
      next.phase = 'play';
      next.turnColor = WHITE;
      next.decisionSeat = null;
      next.swapHistory.push('Swap2 终选：先手方选择执黑');
      return { ok: true, state: next, action: 'swap_decided', swapped: false };
    }
    if (choice === 'choose_white') {
      next.seatRoles[decider] = WHITE;
      next.seatRoles[other] = BLACK;
      next.phase = 'play';
      next.turnColor = WHITE;
      next.decisionSeat = null;
      next.swapHistory.push('Swap2 终选：先手方选择执白');
      return { ok: true, state: next, action: 'swap_decided', swapped: true };
    }
    return { ok: false, error: '无效选择' };
  }

  return { ok: false, error: '当前不在开局决策阶段' };
}

export function structuredCloneState(s) {
  return {
    ...s,
    board: cloneBoard(s.board),
    moves: s.moves.map((m) => ({ ...m })),
    seatRoles: { ...s.seatRoles },
    candidates: s.candidates.map((pt) => ({ ...pt })),
    openingInfo: s.openingInfo ? { ...s.openingInfo } : null,
    winLine: s.winLine ? s.winLine.map((p) => p.slice()) : null,
    forbiddenMoveAt: s.forbiddenMoveAt ? { ...s.forbiddenMoveAt } : null,
    swapHistory: s.swapHistory.slice(),
  };
}

// ============================================================
// Smart Multi-Difficulty Gomoku / Renju AI
// Levels: 'beginner' | 'intermediate' | 'master'
// Handles forbidden move avoidance, opening zones, swap decisions, 5-N candidate selection!
// ============================================================

function scoreLinePattern(count, openEnds, isExactFive) {
  if (count >= 5) {
    if (isExactFive && count > 5) return 0;
    return 1000000;
  }
  if (openEnds === 0) return 0;
  if (count === 4) return openEnds === 2 ? 120000 : 18000;
  if (count === 3) return openEnds === 2 ? 14000 : 1200;
  if (count === 2) return openEnds === 2 ? 900 : 140;
  if (count === 1) return openEnds === 2 ? 40 : 8;
  return 0;
}

// Evaluate tactical value of placing `color` at empty cell (r, c)
function evaluateCellMove(board, r, c, color, exactFive) {
  board[r][c] = color;
  let score = 0;
  let openThrees = 0;
  let fours = 0;

  for (const [dr, dc] of AXES) {
    // Scan contiguous + 1-gap pattern along this axis
    let count = 1;
    let openEnds = 0;

    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc) && board[nr][nc] === color) {
      count++;
      nr += dr;
      nc += dc;
    }
    let gapRight = 0;
    if (inBounds(nr, nc) && board[nr][nc] === EMPTY) {
      openEnds++;
      // Check one-space jump extension (e.g. XX_X)
      let jr = nr + dr;
      let jc = nc + dc;
      while (inBounds(jr, jc) && board[jr][jc] === color) {
        gapRight++;
        jr += dr;
        jc += dc;
      }
    }

    nr = r - dr;
    nc = c - dc;
    while (inBounds(nr, nc) && board[nr][nc] === color) {
      count++;
      nr -= dr;
      nc -= dc;
    }
    let gapLeft = 0;
    if (inBounds(nr, nc) && board[nr][nc] === EMPTY) {
      openEnds++;
      let jr = nr - dr;
      let jc = nc - dc;
      while (inBounds(jr, jc) && board[jr][jc] === color) {
        gapLeft++;
        jr -= dr;
        jc -= dc;
      }
    }

    score += scoreLinePattern(count, openEnds, exactFive);

    // Bonus for jump threats (跳三 / 跳冲四)
    const maxJump = Math.max(gapLeft, gapRight);
    if (maxJump > 0 && count + maxJump >= 4) {
      score += 12000;
      fours++;
    } else if (maxJump > 0 && count + maxJump === 3 && openEnds === 2) {
      score += 4500;
      openThrees++;
    }

    if (count === 4 && openEnds >= 1) fours++;
    if (count === 3 && openEnds === 2) openThrees++;
  }

  // Fork bonuses (4-3, 3-3, 4-4)
  if (fours >= 2) score += 85000;
  else if (fours >= 1 && openThrees >= 1) score += 75000;
  else if (openThrees >= 2) score += 32000;

  // Center proximity tie-breaker
  const distCenter = Math.hypot(r - CENTER, c - CENTER);
  score += Math.max(0, 28 - distCenter * 3.5);

  board[r][c] = EMPTY;
  return score;
}

function getCandidateCells(board, zone = null) {
  const set = new Set();
  let hasAny = false;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c] !== EMPTY) {
        hasAny = true;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const nr = r + dr;
            const nc = c + dc;
            if (inBounds(nr, nc) && board[nr][nc] === EMPTY && isCellInZone(nr, nc, zone)) {
              set.add(nr * BOARD_SIZE + nc);
            }
          }
        }
      }
    }
  }
  if (!hasAny) return [[CENTER, CENTER]];

  const list = [];
  for (const idx of set) {
    list.push([Math.floor(idx / BOARD_SIZE), idx % BOARD_SIZE]);
  }
  return list;
}

function rankMovesForColor(state, color, zone = null) {
  const preset = getPreset(state.presetId);
  const opp = color === BLACK ? WHITE : BLACK;
  const exactSelf = color === BLACK ? preset.exactFiveBlack : preset.exactFiveWhite;
  const exactOpp = opp === BLACK ? preset.exactFiveBlack : preset.exactFiveWhite;
  const cells = getCandidateCells(state.board, zone);
  const ranked = [];

  for (const [r, c] of cells) {
    if (preset.forbidden && color === BLACK) {
      if (analyzeBlackForbidden(state.board, r, c).forbidden) continue;
    }

    const attack = evaluateCellMove(state.board, r, c, color, exactSelf);
    // Defense: don't over-defend a point that's forbidden for Black opponent!
    let defend = 0;
    if (!(preset.forbidden && opp === BLACK && analyzeBlackForbidden(state.board, r, c).forbidden)) {
      defend = evaluateCellMove(state.board, r, c, opp, exactOpp);
    }

    // Immediate winning move gets absolute top priority
    const total = attack >= 900000 ? 5000000 : defend >= 900000 ? 3000000 : attack * 1.08 + defend * 0.96;
    ranked.push({ r, c, total, attack, defend });
  }

  ranked.sort((a, b) => b.total - a.total);
  return ranked;
}

export function chooseAiAction(state, difficulty = 'intermediate') {
  const preset = getPreset(state.presetId);

  // 1. Opening Decisions
  if (state.phase === 'swap1_decide') {
    const opening = state.openingInfo;
    // Swap on famously strong Black openings like 花月 / 浦月 / 峡月 / 溪月 / 松月
    const strongBlack = opening && ['花月', '浦月', '峡月', '溪月', '松月', '岚月'].includes(opening.name);
    const choice = strongBlack ? 'swap' : Math.random() < 0.25 ? 'swap' : 'keep';
    return { type: 'decision', choice };
  }

  if (state.phase === 'swap2_decide') {
    const r = Math.random();
    return { type: 'decision', choice: r < 0.45 ? 'choose_white' : r < 0.78 ? 'choose_black' : 'place_two' };
  }

  if (state.phase === 'swap2_final_decide') {
    return { type: 'decision', choice: Math.random() < 0.5 ? 'choose_black' : 'choose_white' };
  }

  // 2. RIF 5-N: Black proposes N balanced candidate spots
  if (state.phase === 'rif5n_propose') {
    const ranked = rankMovesForColor(state, BLACK);
    // Pick top N distinct candidates
    const chosen = ranked.slice(0, state.fifthCount).map((m) => ({ r: m.r, c: m.c }));
    return { type: 'rif5n_propose_all', points: chosen };
  }

  // 3. RIF 5-N: White chooses the candidate that is LEAST threatening for Black!
  if (state.phase === 'rif5n_choose') {
    let bestPick = state.candidates[0];
    let lowestBlackThreat = Infinity;
    for (const pt of state.candidates) {
      const threat = evaluateCellMove(state.board, pt.r, pt.c, BLACK, preset.exactFiveBlack);
      if (threat < lowestBlackThreat) {
        lowestBlackThreat = threat;
        bestPick = pt;
      }
    }
    return { type: 'click', r: bestPick.r, c: bestPick.c };
  }

  // 4. Normal Board Placement (including swap2_extra)
  const color = state.phase === 'swap2_extra'
    ? (state.moves.length === 3 ? WHITE : BLACK)
    : state.turnColor;
  const zone = getOpeningZone(state);

  // Move 1 on empty board
  if (state.moves.length === 0) {
    return { type: 'click', r: CENTER, c: CENTER };
  }

  const ranked = rankMovesForColor(state, color, zone);
  if (ranked.length === 0) {
    // Fallback to any legal empty cell
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (state.board[r][c] === EMPTY && isCellInZone(r, c, zone)) {
          return { type: 'click', r, c };
        }
      }
    }
    return null;
  }

  // Beginner: occasional human-like sub-optimal choice unless urgent win/block
  if (difficulty === 'beginner') {
    if (ranked[0].total >= 100000) return { type: 'click', r: ranked[0].r, c: ranked[0].c };
    const pool = ranked.slice(0, Math.min(5, ranked.length));
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return { type: 'click', r: pick.r, c: pick.c };
  }

  // Intermediate: direct tactical heuristic with slight tie variety
  if (difficulty === 'intermediate' || ranked[0].total >= 1500000) {
    const topScore = ranked[0].total;
    const nearTop = ranked.filter((m) => m.total >= topScore * 0.94).slice(0, 3);
    const pick = nearTop[Math.floor(Math.random() * nearTop.length)];
    return { type: 'click', r: pick.r, c: pick.c };
  }

  // Master: 2-ply minimax lookahead over top 9 candidates to spot forks & counter-threats!
  const opp = color === BLACK ? WHITE : BLACK;
  const topCandidates = ranked.slice(0, Math.min(9, ranked.length));
  let bestMove = topCandidates[0];
  let bestVal = -Infinity;

  for (const cand of topCandidates) {
    state.board[cand.r][cand.c] = color;
    const oppReplies = rankMovesForColor(state, opp);
    const worstOpp = oppReplies.length > 0 ? oppReplies[0].attack : 0;
    // Check if our move forces an unblockable win or lets opponent create an immediate 5/open-4
    let val = cand.total - worstOpp * 0.72;
    if (worstOpp >= 900000) val -= 2000000;
    else if (worstOpp >= 110000) val -= 180000;
    state.board[cand.r][cand.c] = EMPTY;

    if (val > bestVal) {
      bestVal = val;
      bestMove = cand;
    }
  }

  return { type: 'click', r: bestMove.r, c: bestMove.c };
}
