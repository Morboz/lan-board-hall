import {
  coordLabel,
  BLACK,
  WHITE,
  EMPTY,
  RULE_PRESETS,
  getPreset,
  createEmptyBoard,
  createMatchState,
  getActiveSeat,
  getSeatForColor,
  getOpeningZone,
  getAllForbiddenPoints,
  applyBoardClick,
  applyOpeningDecision,
  confirmRif5Candidates,
  structuredCloneState,
  chooseAiAction,
} from '../shared/renju.js';
import { GobanRenderer } from './renderer.js';
import { sound } from './audio.js';
import { renderQrSvg } from './qrcode.js';

const BASE_PATH = window.location.pathname.replace(/\/index\.html$/, '').replace(/\/$/, '');

const $ = (id) => document.getElementById(id);

const canvas = $('board-canvas');
const boardWrap = $('board-wrap');
const renderer = new GobanRenderer(canvas);

const els = {
  roomPill: $('room-pill'),
  roomPillText: $('room-pill-text'),
  btnInviteToggle: $('btn-invite-toggle'),
  btnNumbers: $('btn-numbers'),
  btnForbiddenHints: $('btn-forbidden-hints'),
  btnFhLbl: $('btn-fh-lbl'),
  btnSound: $('btn-sound'),
  btnLobby: $('btn-lobby'),

  openingBadge: $('opening-badge'),
  openingType: $('opening-type'),
  openingName: $('opening-name'),
  openingEval: $('opening-eval'),
  emoteTop: $('emote-top'),
  emoteBottom: $('emote-bottom'),

  cardBlack: $('card-black'),
  nameBlack: $('name-black'),
  connBlack: $('conn-black'),
  roleBlack: $('role-black'),
  tagBlack: $('tag-black'),

  cardWhite: $('card-white'),
  nameWhite: $('name-white'),
  connWhite: $('conn-white'),
  roleWhite: $('role-white'),
  tagWhite: $('tag-white'),

  phaseCard: $('phase-card'),
  phaseTitle: $('phase-title'),
  phaseDesc: $('phase-desc'),
  phaseActions: $('phase-actions'),

  invitePanel: $('invite-panel'),
  inviteCode: $('invite-code'),
  qrBox: $('qr-box'),
  inviteUrl: $('invite-url'),
  btnCopyUrl: $('btn-copy-url'),

  statRule: $('stat-rule'),
  statMoves: $('stat-moves'),
  statForbid: $('stat-forbid'),
  statusPill: $('status-pill'),
  openingLog: $('opening-log'),

  replayBar: $('replay-bar'),
  replayLabel: $('replay-label'),
  btnRepStart: $('btn-rep-start'),
  btnRepPrev: $('btn-rep-prev'),
  btnRepNext: $('btn-rep-next'),
  btnRepEnd: $('btn-rep-end'),

  btnUndo: $('btn-undo'),
  btnResign: $('btn-resign'),
  btnRestart: $('btn-restart'),
  emoteBar: $('emote-bar'),

  ruleCardTitle: $('rule-card-title'),
  ruleCardDesc: $('rule-card-desc'),

  lobbyOverlay: $('lobby-overlay'),
  createName: $('create-name'),
  createPresets: $('create-presets'),
  createPresetDesc: $('create-preset-desc'),
  createForbidRow: $('create-forbid-row'),
  createFifthRow: $('create-fifth-row'),
  btnCreateRoom: $('btn-create-room'),

  joinName: $('join-name'),
  joinCode: $('join-code'),
  btnJoinRoom: $('btn-join-room'),
  btnRefreshRooms: $('btn-refresh-rooms'),
  roomsList: $('rooms-list'),

  localPresets: $('local-presets'),
  localPresetDesc: $('local-preset-desc'),
  localForbidRow: $('local-forbid-row'),
  localFifthRow: $('local-fifth-row'),
  btnStartLocal2P: $('btn-start-local-2p'),
  btnStartAi: $('btn-start-ai'),
  lanFooterText: $('lan-footer-text'),

  undoToast: $('undo-toast'),
  undoToastText: $('undo-toast-text'),
  btnUndoAccept: $('btn-undo-accept'),
  btnUndoDecline: $('btn-undo-decline'),

  victoryOverlay: $('victory-overlay'),
  victoryIcon: $('victory-icon'),
  victoryTitle: $('victory-title'),
  victorySub: $('victory-sub'),
  victoryStats: $('victory-stats'),
  btnRematch: $('btn-rematch'),
  btnReviewBoard: $('btn-review-board'),
  btnVictoryLobby: $('btn-victory-lobby'),

  toast: $('toast'),
};

const app = {
  mode: 'idle', // 'idle' | 'lan' | 'local2p' | 'ai'
  lanBaseUrl: window.location.origin,

  // Lobby form selections
  createPreset: 'renju',
  createForbidMode: 'block',
  createFifthCount: 2,
  localPreset: 'renju',
  localForbidMode: 'block',
  localFifthCount: 2,
  aiDifficulty: 'intermediate',

  // Active match state
  roomCode: null,
  mySeat: 1,
  token: sessionStorage.getItem('gomoku_token') || '',
  seats: {
    1: { seat: 1, name: '棋手甲', connected: true },
    2: { seat: 2, name: '棋手乙', connected: true },
  },
  game: createMatchState('renju'),
  history: [],
  canUndo: false,
  rematchVotes: [],

  // UI preferences
  showNumbers: localStorage.getItem('gm_numbers') === 'true',
  showForbidden: localStorage.getItem('gm_forbid_hints') !== 'false',
  inviteManuallyOpen: false,
  replayIndex: null, // null when live; 0..moves.length when stepping through finished game
  aiTimer: null,

  ws: null,
  wsQueue: [],
};

// ============================================================
// Utilities
// ============================================================
let toastTimer = null;
function showToast(msg, ms = 2400) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), ms);
}

const emoteTimers = { top: null, bottom: null };
function showEmote(pos, text) {
  const el = pos === 'top' ? els.emoteTop : els.emoteBottom;
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(emoteTimers[pos]);
  emoteTimers[pos] = setTimeout(() => el.classList.add('hidden'), 2600);
}

function resizeBoard() {
  const rect = boardWrap.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) renderer.resize(rect.width, rect.height);
}
new ResizeObserver(resizeBoard).observe(boardWrap);
window.addEventListener('resize', resizeBoard);

function canUserActOnBoard() {
  const g = app.game;
  if (app.mode === 'idle' || g.phase === 'finished' || app.replayIndex !== null) return false;
  if (g.phase === 'swap1_decide' || g.phase === 'swap2_decide' || g.phase === 'swap2_final_decide') {
    return false;
  }
  const activeSeat = getActiveSeat(g);
  if (app.mode === 'lan') {
    return Boolean(app.seats[1] && app.seats[2] && activeSeat === app.mySeat);
  }
  if (app.mode === 'local2p') return true;
  if (app.mode === 'ai') return activeSeat === 1;
  return false;
}

function canUserDecideOpening() {
  const g = app.game;
  const activeSeat = getActiveSeat(g);
  if (app.mode === 'lan') return Boolean(app.seats[1] && app.seats[2] && activeSeat === app.mySeat);
  if (app.mode === 'local2p') return true;
  if (app.mode === 'ai') return activeSeat === 1;
  return false;
}

// ============================================================
// Render & HUD Synchronization
// ============================================================
function getDisplayBoardAndMoves() {
  const g = app.game;
  if (app.replayIndex === null || app.replayIndex >= g.moves.length) {
    return { board: g.board, moves: g.moves, isReplay: false };
  }
  const b = createEmptyBoard();
  const sliced = g.moves.slice(0, app.replayIndex);
  for (const m of sliced) b[m.r][m.c] = m.color;
  return { board: b, moves: sliced, isReplay: true };
}

function syncRenderer() {
  const g = app.game;
  const preset = getPreset(g.presetId);
  const { board, moves, isReplay } = getDisplayBoardAndMoves();
  const interact = canUserActOnBoard();

  let previewColor = g.turnColor;
  if (g.phase === 'rif5n_propose') previewColor = BLACK;
  else if (g.phase === 'swap2_extra') previewColor = g.moves.length === 3 ? WHITE : BLACK;

  // Compute forbidden map ONLY when playing live, ruleset has forbidden moves, and Black is placing!
  let forbiddenMap = new Map();
  const isBlackPlacing =
    !isReplay &&
    g.phase !== 'finished' &&
    ((g.phase === 'play' && g.turnColor === BLACK) || g.phase === 'rif5n_propose');

  if (preset.forbidden && isBlackPlacing && app.showForbidden) {
    forbiddenMap = getAllForbiddenPoints(board);
  }

  renderer.setPreferences({
    showNumbers: app.showNumbers || isReplay,
    showForbidden: app.showForbidden,
  });

  renderer.setState({
    board,
    moves,
    candidates: isReplay ? [] : g.candidates,
    forbiddenMap,
    openingZone: isReplay ? null : getOpeningZone(g),
    winLine: isReplay ? null : g.winLine,
    forbiddenMoveAt: isReplay ? null : g.forbiddenMoveAt,
    canInteract: interact,
    previewColor,
    isCandidatePhase: g.phase === 'rif5n_propose',
    isChoosePhase: g.phase === 'rif5n_choose',
  });
}

function updateInvitePanel() {
  if (app.mode !== 'lan' || !app.roomCode) {
    els.invitePanel.classList.add('hidden');
    els.btnInviteToggle.classList.add('hidden');
    return;
  }
  els.btnInviteToggle.classList.remove('hidden');
  const waiting = !app.seats[1] || !app.seats[2];
  els.invitePanel.classList.toggle('hidden', !(waiting || app.inviteManuallyOpen));

  const url = `${app.lanBaseUrl}${BASE_PATH}/?room=${app.roomCode}`;
  els.inviteCode.textContent = app.roomCode;
  els.inviteUrl.value = url;
  try {
    els.qrBox.innerHTML = renderQrSvg(url, { fg: '#23170e', bg: '#fffaf0', size: 132 });
  } catch {
    els.qrBox.innerHTML = '';
  }
}

function renderPhaseCard() {
  const g = app.game;
  const activeSeat = getActiveSeat(g);
  const myTurn = canUserDecideOpening();
  const waitingOpp = app.mode === 'lan' && (!app.seats[1] || !app.seats[2]);

  if (app.mode === 'idle' || g.phase === 'finished' || waitingOpp) {
    els.phaseCard.classList.add('hidden');
    return;
  }

  const preset = getPreset(g.presetId);
  els.phaseActions.innerHTML = '';

  // 1. Opening move guidance (Moves 1..3 in Swap1/RIF5N/Swap2)
  if (g.phase === 'play' && g.moves.length < 3 && preset.opening !== 'free') {
    const zone = getOpeningZone(g);
    const openName = app.seats[activeSeat]?.name || '先手方';
    els.phaseCard.classList.remove('hidden');
    els.phaseTitle.textContent = `开局布阵（第 ${g.moves.length + 1}/3 手）`;
    if (preset.opening === 'swap2') {
      els.phaseDesc.textContent = myTurn
        ? `请你在全盘任意位置连续摆出第 ${g.moves.length + 1} 子（共 3 子），随后交给对手选色。`
        : `等待 ${openName} 摆出开局前 3 子…`;
    } else {
      els.phaseDesc.textContent = myTurn
        ? zone.hint
        : `等待 ${openName} 摆出标准开局第 ${g.moves.length + 1} 手…`;
    }
    return;
  }

  // 2. Swap1 Decide
  if (g.phase === 'swap1_decide') {
    els.phaseCard.classList.remove('hidden');
    const opName = g.openingInfo ? `「${g.openingInfo.name} · ${g.openingInfo.type}」` : '三手开局';
    els.phaseTitle.textContent = '三手可交换阶段';
    if (myTurn) {
      els.phaseDesc.textContent = `前3手已构成 ${opName}，你可以选择保持执白（下第4手），或立即交换执黑！`;
      const btnKeep = document.createElement('button');
      btnKeep.className = 'btn-glass';
      btnKeep.textContent = '保持执白';
      btnKeep.onclick = () => sendOpeningDecision('keep');

      const btnSwap = document.createElement('button');
      btnSwap.className = 'btn-primary-gold';
      btnSwap.style.height = '35px';
      btnSwap.textContent = '交换执黑';
      btnSwap.onclick = () => sendOpeningDecision('swap');

      els.phaseActions.append(btnKeep, btnSwap);
    } else {
      els.phaseDesc.textContent = `前3手已构成 ${opName}，等待对手决定是否交换黑白…`;
    }
    return;
  }

  // 3. Swap2 Decide
  if (g.phase === 'swap2_decide') {
    els.phaseCard.classList.remove('hidden');
    els.phaseTitle.textContent = 'Swap2 三选一决策';
    if (myTurn) {
      els.phaseDesc.textContent = '对手已摆出前 3 子，请选择：直接执黑、直接执白，或补摆白4黑5后交回对手选色。';
      [
        { id: 'choose_white', label: '我执白（下第4手）', cls: 'btn-glass' },
        { id: 'choose_black', label: '我执黑', cls: 'btn-glass' },
        { id: 'place_two', label: '补摆2子再交回选色', cls: 'btn-primary-gold' },
      ].forEach((opt) => {
        const b = document.createElement('button');
        b.className = opt.cls;
        b.style.height = '35px';
        b.textContent = opt.label;
        b.onclick = () => sendOpeningDecision(opt.id);
        els.phaseActions.appendChild(b);
      });
    } else {
      els.phaseDesc.textContent = '等待对手进行 Swap2 开局选色…';
    }
    return;
  }

  // 4. Swap2 Extra 2 Stones
  if (g.phase === 'swap2_extra') {
    els.phaseCard.classList.remove('hidden');
    const step = g.moves.length === 3 ? '白4' : '黑5';
    els.phaseTitle.textContent = `Swap2 补摆两子（${step}）`;
    els.phaseDesc.textContent = myTurn
      ? `请在棋盘上补摆 ${step}，摆完两子后由对方最终选定黑白。`
      : `等待对手补摆 ${step}…`;
    return;
  }

  // 5. Swap2 Final Decide
  if (g.phase === 'swap2_final_decide') {
    els.phaseCard.classList.remove('hidden');
    els.phaseTitle.textContent = 'Swap2 最终选色';
    if (myTurn) {
      els.phaseDesc.textContent = '对方已补摆白4与黑5，请最终选择你要执黑还是执白！';
      const bW = document.createElement('button');
      bW.className = 'btn-glass';
      bW.textContent = '我执白（下第6手）';
      bW.onclick = () => sendOpeningDecision('choose_white');

      const bB = document.createElement('button');
      bB.className = 'btn-primary-gold';
      bB.style.height = '35px';
      bB.textContent = '我执黑';
      bB.onclick = () => sendOpeningDecision('choose_black');
      els.phaseActions.append(bW, bB);
    } else {
      els.phaseDesc.textContent = '等待对方做出最终选色…';
    }
    return;
  }

  // 6. RIF 5-N Propose
  if (g.phase === 'rif5n_propose') {
    els.phaseCard.classList.remove('hidden');
    els.phaseTitle.textContent = `五手${g.fifthCount === 3 ? '三' : '两'}打 · 黑方打点 (${g.candidates.length}/${g.fifthCount})`;
    if (myTurn) {
      els.phaseDesc.textContent = `请在棋盘上点击选出 ${g.fifthCount} 个合法的黑5候选点（点击已有打点可取消），选满后点击确认提交给白方挑选。`;
      const btnConfirm = document.createElement('button');
      btnConfirm.className = 'btn-primary-gold';
      btnConfirm.style.height = '36px';
      btnConfirm.disabled = g.candidates.length !== g.fifthCount;
      btnConfirm.textContent = `确认提交 ${g.candidates.length}/${g.fifthCount} 个打点`;
      btnConfirm.onclick = () => sendConfirmCandidates();
      els.phaseActions.appendChild(btnConfirm);
    } else {
      els.phaseDesc.textContent = `等待黑方在棋盘上提出 ${g.fifthCount} 个黑5打点…`;
    }
    return;
  }

  // 7. RIF 5-N Choose
  if (g.phase === 'rif5n_choose') {
    els.phaseCard.classList.remove('hidden');
    els.phaseTitle.textContent = `五手${g.fifthCount === 3 ? '三' : '两'}打 · 白方择一保留`;
    els.phaseDesc.textContent = myTurn
      ? '请直接点击棋盘上带有金色字母（A / B）的打点，选择保留哪一颗作为黑5！'
      : '等待白方从你的候选打点中挑选保留黑5…';
    return;
  }

  els.phaseCard.classList.add('hidden');
}

function syncHud() {
  const g = app.game;
  const preset = getPreset(g.presetId);
  const blackSeat = getSeatForColor(g, BLACK);
  const whiteSeat = getSeatForColor(g, WHITE);
  const activeSeat = getActiveSeat(g);
  const bothReady = app.mode !== 'lan' || Boolean(app.seats[1] && app.seats[2]);

  const updatePlayer = (color, seat, card, nameEl, connEl, roleEl, tagEl) => {
    const p = app.seats[seat];
    const isMe = app.mode === 'lan' ? seat === app.mySeat : app.mode === 'ai' ? seat === 1 : false;
    if (!p) {
      nameEl.textContent = '等待对手加入…';
      connEl.className = 'conn-dot waiting';
      roleEl.textContent = color === BLACK ? '执黑先手' : '执白后手';
      tagEl.classList.add('hidden');
      card.classList.remove('active-turn');
      return;
    }

    nameEl.textContent = isMe ? `${p.name} (我)` : p.name;
    connEl.className = `conn-dot ${p.connected ? 'online' : 'waiting'}`;
    if (color === BLACK) {
      roleEl.textContent = preset.forbidden ? '执黑 · 受禁手限制' : '执黑 · 无禁手';
    } else {
      roleEl.textContent = preset.exactFiveWhite ? '执白 · 精确五连' : '执白 · 无禁手';
    }

    const isAct = app.mode !== 'idle' && g.phase !== 'finished' && bothReady && activeSeat === seat;
    card.classList.toggle('active-turn', isAct);
    tagEl.classList.toggle('hidden', !isAct);
    tagEl.textContent = g.phase.includes('decide') ? '决策中' : isMe || app.mode === 'local2p' ? '请操作' : '思考中';
  };

  updatePlayer(BLACK, blackSeat, els.cardBlack, els.nameBlack, els.connBlack, els.roleBlack, els.tagBlack);
  updatePlayer(WHITE, whiteSeat, els.cardWhite, els.nameWhite, els.connWhite, els.roleWhite, els.tagWhite);

  // Room pill
  if (app.mode === 'idle') {
    els.roomPill.classList.add('hidden');
    els.emoteBar.classList.add('hidden');
  } else {
    els.roomPill.classList.remove('hidden');
    els.roomPillText.textContent =
      app.mode === 'lan'
        ? `房间 ${app.roomCode} · ${preset.shortName}`
        : `${app.mode === 'ai' ? '人机对弈' : '同屏双人'} · ${preset.shortName}`;
    els.emoteBar.classList.toggle('hidden', app.mode !== 'lan');
  }

  // Opening badge (26 standard openings)
  if (g.openingInfo) {
    els.openingBadge.classList.remove('hidden');
    els.openingType.textContent = g.openingInfo.type;
    els.openingName.textContent = `${g.openingInfo.name}开局`;
    els.openingEval.textContent = g.openingInfo.eval;
  } else {
    els.openingBadge.classList.add('hidden');
  }

  // Stats
  els.statRule.textContent = preset.shortName;
  els.statMoves.textContent = String(g.moves.length);
  els.statForbid.textContent = preset.forbidden
    ? g.forbiddenMode === 'lose'
      ? '走禁判负'
      : '禁止落子'
    : preset.exactFiveBlack
      ? '精确五连'
      : '无限制';

  // Rule summary card
  els.ruleCardTitle.textContent = `${preset.tier} · ${preset.name}`;
  els.ruleCardDesc.textContent = preset.desc;

  // Status pill
  if (app.mode === 'idle') {
    els.statusPill.textContent = '请在大厅选择规则开始对弈';
  } else if (!bothReady) {
    els.statusPill.textContent = `等待对手加入房间 ${app.roomCode}…`;
  } else if (g.phase === 'finished') {
    els.statusPill.textContent = g.winReason || '对局已结束';
  } else {
    const activeName = app.seats[activeSeat]?.name || (g.turnColor === BLACK ? '黑方' : '白方');
    const isMyTurn = app.mode === 'lan' ? activeSeat === app.mySeat : app.mode === 'ai' ? activeSeat === 1 : true;
    const stoneTxt = g.turnColor === BLACK ? '黑棋' : '白棋';
    if (g.phase === 'play') {
      els.statusPill.textContent = isMyTurn
        ? `轮到你落子（${stoneTxt}）`
        : `等待 ${activeName} 落子（${stoneTxt}）…`;
    } else {
      els.statusPill.textContent = isMyTurn ? '请完成上方开局操作' : `等待 ${activeName} 完成开局操作…`;
    }
  }

  // Opening log
  if (g.swapHistory.length > 0) {
    els.openingLog.classList.remove('hidden');
    els.openingLog.innerHTML = g.swapHistory.map((s) => `<div>• ${s}</div>`).join('');
  } else {
    els.openingLog.classList.add('hidden');
  }

  // Replay bar (shown when finished)
  if (g.phase === 'finished' && g.moves.length > 0) {
    els.replayBar.classList.remove('hidden');
    const cur = app.replayIndex === null ? g.moves.length : app.replayIndex;
    els.replayLabel.textContent = `复盘 ${cur} / ${g.moves.length}`;
  } else {
    els.replayBar.classList.add('hidden');
  }

  // Buttons
  if (app.mode === 'lan') {
    els.btnUndo.disabled = !app.canUndo || g.phase === 'finished';
    els.btnUndo.textContent = '↶ 请求悔棋';
    els.btnResign.disabled = !bothReady || g.phase === 'finished';
    els.btnRestart.textContent = '↻ 申请重开';
  } else {
    els.btnUndo.disabled = app.history.length === 0 || g.phase === 'finished';
    els.btnUndo.textContent = '↶ 悔棋';
    els.btnResign.disabled = app.mode === 'idle' || g.phase === 'finished';
    els.btnRestart.textContent = '↻ 重开';
  }

  renderPhaseCard();
  updateInvitePanel();
  syncRenderer();
}

function showVictoryModal() {
  const g = app.game;
  if (g.phase !== 'finished') {
    els.victoryOverlay.classList.add('hidden');
    return;
  }

  if (g.winnerColor === BLACK) {
    els.victoryIcon.className = 'victory-stone-wrap stone-black';
    const seat = getSeatForColor(g, BLACK);
    els.victoryTitle.textContent = `${app.seats[seat]?.name || '黑棋'} 获胜！`;
  } else if (g.winnerColor === WHITE) {
    els.victoryIcon.className = 'victory-stone-wrap stone-white';
    const seat = getSeatForColor(g, WHITE);
    els.victoryTitle.textContent = `${app.seats[seat]?.name || '白棋'} 获胜！`;
  } else {
    els.victoryIcon.className = 'victory-stone-wrap';
    els.victoryTitle.textContent = '双方和棋';
  }

  els.victorySub.textContent = g.winReason || '妙手收官';
  const preset = getPreset(g.presetId);
  els.victoryStats.textContent = `共 ${g.moves.length} 手 · ${preset.tier}·${preset.shortName}${
    g.openingInfo ? ` · ${g.openingInfo.name}开局` : ''
  }`;

  if (app.mode === 'lan' && app.rematchVotes.includes(app.mySeat)) {
    els.btnRematch.textContent = '已发起再来一局，等待对手确认…';
  } else {
    els.btnRematch.textContent = '再来一局（轮换先手）';
  }

  els.victoryOverlay.classList.remove('hidden');
}

// ============================================================
// Actions (Unified for LAN, Local 2P, and AI)
// ============================================================
function sendBoardClick(r, c) {
  if (app.mode === 'lan') {
    wsSend({ type: 'board_click', r, c });
    return;
  }
  const activeSeat = getActiveSeat(app.game);
  const snap = structuredCloneState(app.game);
  const res = applyBoardClick(app.game, r, c, activeSeat);
  if (!res.ok) {
    if (res.forbiddenHit) sound.playForbidden();
    showToast(res.error, 2000);
    return;
  }

  if (res.action !== 'candidate_added' && res.action !== 'candidate_removed') {
    app.history.push(snap);
  }
  app.game = res.state;
  app.replayIndex = null;

  if (res.action === 'candidate_added' || res.action === 'candidate_removed') {
    sound.playCandidate();
  } else if (res.action === 'forbidden_loss') {
    sound.playForbidden();
  } else if (res.lastPoint) {
    sound.playStone(res.lastPoint.color === WHITE);
    renderer.triggerDropEffect(res.lastPoint.r, res.lastPoint.c, res.lastPoint.color);
  }

  syncHud();
  if (app.game.phase === 'finished') {
    if (res.action !== 'forbidden_loss') sound.playVictory();
    setTimeout(showVictoryModal, 420);
  } else if (app.mode === 'ai') {
    maybeScheduleAi();
  }
}

function sendConfirmCandidates() {
  if (app.mode === 'lan') {
    wsSend({ type: 'confirm_candidates' });
    return;
  }
  const snap = structuredCloneState(app.game);
  const res = confirmRif5Candidates(app.game, getActiveSeat(app.game));
  if (!res.ok) {
    showToast(res.error);
    return;
  }
  app.history.push(snap);
  app.game = res.state;
  sound.playSwap();
  syncHud();
  if (app.mode === 'ai') maybeScheduleAi();
}

function sendOpeningDecision(choice) {
  if (app.mode === 'lan') {
    wsSend({ type: 'opening_decision', choice });
    return;
  }
  const snap = structuredCloneState(app.game);
  const res = applyOpeningDecision(app.game, choice, getActiveSeat(app.game));
  if (!res.ok) {
    showToast(res.error);
    return;
  }
  app.history.push(snap);
  app.game = res.state;
  sound.playSwap();
  if (res.swapped) showToast('双方已交换黑白！');
  syncHud();
  if (app.mode === 'ai') maybeScheduleAi();
}

function maybeScheduleAi() {
  clearTimeout(app.aiTimer);
  if (app.mode !== 'ai' || app.game.phase === 'finished') return;
  if (getActiveSeat(app.game) !== 2) return;

  app.aiTimer = setTimeout(() => {
    if (app.mode !== 'ai' || app.game.phase === 'finished' || getActiveSeat(app.game) !== 2) return;
    const act = chooseAiAction(app.game, app.aiDifficulty);
    if (!act) return;

    if (act.type === 'decision') {
      sendOpeningDecision(act.choice);
    } else if (act.type === 'rif5n_propose_all') {
      let cur = app.game;
      for (const pt of act.points) {
        const r = applyBoardClick(cur, pt.r, pt.c, 2);
        if (r.ok) cur = r.state;
      }
      const conf = confirmRif5Candidates(cur, 2);
      if (conf.ok) {
        app.history.push(structuredCloneState(app.game));
        app.game = conf.state;
        sound.playSwap();
        showToast('AI 已提交黑5候选打点，请点击棋盘保留其中一颗！', 2800);
        syncHud();
      }
    } else if (act.type === 'click') {
      sendBoardClick(act.r, act.c);
    }
  }, 420);
}

// ============================================================
// WebSocket LAN Sync
// ============================================================
function wsSend(obj) {
  if (app.ws && app.ws.readyState === WebSocket.OPEN) {
    app.ws.send(JSON.stringify(obj));
  } else {
    app.wsQueue.push(obj);
  }
}

function connectWs() {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${window.location.host}${BASE_PATH}/ws`);
  app.ws = ws;

  ws.addEventListener('open', () => {
    while (app.wsQueue.length > 0) ws.send(JSON.stringify(app.wsQueue.shift()));
    if (app.mode === 'lan' && app.roomCode && app.token) {
      wsSend({ type: 'join_room', code: app.roomCode, token: app.token });
    }
  });

  ws.addEventListener('message', (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    handleServerMessage(msg);
  });

  ws.addEventListener('close', () => {
    setTimeout(connectWs, 1800);
  });
}

function renderRoomsList(list) {
  if (!list || list.length === 0) {
    els.roomsList.innerHTML = '<div class="rooms-empty">暂无开放房间，可点击「创建联机房」开一局</div>';
    return;
  }
  els.roomsList.innerHTML = '';
  for (const r of list) {
    const row = document.createElement('div');
    row.className = 'room-row';
    row.innerHTML = `
      <div class="room-row-info">
        <span class="room-row-title">房间 ${r.code} · ${r.hostName}</span>
        <span class="room-row-sub">${r.presetName} · ${r.playersCount}/2 人</span>
      </div>
    `;
    const btn = document.createElement('button');
    btn.className = r.isFull ? 'btn-glass-sm' : 'btn-gold-sm';
    btn.textContent = r.isFull ? '已满' : '加入';
    btn.disabled = r.isFull;
    btn.onclick = () => joinLanRoom(r.code);
    row.appendChild(btn);
    els.roomsList.appendChild(row);
  }
}

function applyRoomState(state, event = null) {
  app.mode = 'lan';
  app.roomCode = state.code;
  app.mySeat = state.mySeat;
  app.seats = state.seats;
  app.game = state.game;
  app.canUndo = state.canUndo;
  app.rematchVotes = state.rematchVotes || [];
  if (app.game.phase !== 'finished') app.replayIndex = null;

  if (state.undoRequest && state.undoRequest.bySeat !== app.mySeat) {
    const reqName = state.seats[state.undoRequest.bySeat]?.name || '对手';
    els.undoToastText.textContent = `${reqName} 请求悔棋一步`;
    els.undoToast.classList.remove('hidden');
  } else {
    els.undoToast.classList.add('hidden');
  }

  if (event) {
    if (event.kind === 'player_joined' && event.seat !== app.mySeat) {
      sound.playSwap();
      app.inviteManuallyOpen = false;
      showToast(`${state.seats[event.seat]?.name || '对手'} 已加入，对弈开始！`);
    } else if (event.kind === 'player_disconnected' && event.seat !== app.mySeat) {
      showToast('对手暂时掉线，等待重连…');
    } else if (event.kind === 'player_reconnected' && event.seat !== app.mySeat) {
      showToast('对手已重新连接');
    } else if (event.kind === 'move' || event.kind === 'win' || event.kind === 'draw' || event.kind === 'rif5n_picked') {
      if (event.lastPoint) {
        sound.playStone(event.lastPoint.color === WHITE);
        renderer.triggerDropEffect(event.lastPoint.r, event.lastPoint.c, event.lastPoint.color);
      }
      if (event.kind === 'win') sound.playVictory();
    } else if (event.kind === 'forbidden_loss') {
      sound.playForbidden();
    } else if (event.kind === 'candidate_added' || event.kind === 'candidate_removed') {
      sound.playCandidate();
    } else if (event.kind === 'candidates_submitted') {
      sound.playSwap();
      showToast('黑方已提交打点，请白方选定保留黑5');
    } else if (event.kind === 'swap_decided') {
      sound.playSwap();
      showToast(event.swapped ? '已交换黑白执子！' : '双方保持原黑白执子');
    } else if (event.kind === 'undo_accepted') {
      showToast('已同意悔棋');
    } else if (event.kind === 'undo_declined') {
      showToast('对方婉拒了悔棋请求');
    } else if (event.kind === 'rematch_started') {
      app.replayIndex = null;
      els.victoryOverlay.classList.add('hidden');
      sound.playSwap();
      showToast('新一局开始，先手已轮换！');
    } else if (event.kind === 'rematch_voted' && event.bySeat !== app.mySeat) {
      showToast('对手发起「再来一局」');
    } else if (event.kind === 'emote') {
      sound.playCandidate();
      showEmote(event.seat === app.mySeat ? 'bottom' : 'top', event.text);
    }
  }

  syncHud();
  if (app.game.phase === 'finished' && app.replayIndex === null) {
    setTimeout(showVictoryModal, 360);
  } else {
    els.victoryOverlay.classList.add('hidden');
  }
}

function handleServerMessage(msg) {
  switch (msg.type) {
    case 'welcome':
    case 'rooms_list':
      renderRoomsList(msg.rooms);
      break;
    case 'joined_room':
      app.token = msg.token;
      sessionStorage.setItem('gomoku_token', msg.token);
      sessionStorage.setItem('gomoku_room', msg.code);
      els.lobbyOverlay.classList.add('hidden');
      applyRoomState(msg.state, null);
      window.history.replaceState({}, '', `${BASE_PATH}/?room=${msg.code}`);
      break;
    case 'room_state':
      applyRoomState(msg.state, msg.event);
      break;
    case 'left_room':
      app.mode = 'idle';
      app.roomCode = null;
      sessionStorage.removeItem('gomoku_room');
      window.history.replaceState({}, '', `${BASE_PATH}/`);
      els.victoryOverlay.classList.add('hidden');
      els.lobbyOverlay.classList.remove('hidden');
      syncHud();
      break;
    case 'error':
      if (msg.forbiddenHit) sound.playForbidden();
      showToast(msg.message || '操作失败', 2600);
      break;
  }
}

// ============================================================
// Canvas Pointer & Mobile Touch Aim-Then-Confirm Interaction
// ============================================================
const touchConfirmBar = $('touch-confirm-bar');
const btnGmConfirm = $('btn-gm-confirm');
const btnGmCancel = $('btn-gm-cancel');
let touchAimCell = null;

function clearTouchAim() {
  touchAimCell = null;
  touchConfirmBar.classList.add('hidden');
}

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  const cell = renderer.hitTest(e.clientX, e.clientY);
  renderer.setHoverCell(cell);
  if (!cell || !canUserActOnBoard()) {
    canvas.style.cursor = 'default';
    return;
  }
  if (app.game.phase === 'rif5n_choose') {
    const isCand = app.game.candidates.some((pt) => pt.r === cell.r && pt.c === cell.c);
    canvas.style.cursor = isCand ? 'pointer' : 'default';
    return;
  }
  canvas.style.cursor = app.game.board[cell.r][cell.c] === EMPTY ? 'pointer' : 'default';
});

canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'touch') return;
  renderer.setHoverCell(null);
});

canvas.addEventListener('pointerdown', (e) => {
  if (!canUserActOnBoard()) return;
  const cell = renderer.hitTest(e.clientX, e.clientY);
  if (!cell) {
    clearTouchAim();
    renderer.setHoverCell(null);
    return;
  }

  // On touchscreens (phone/tablet): first tap aims & previews, second tap on same point or Confirm button drops the stone!
  if (e.pointerType === 'touch' && app.game.phase !== 'rif5n_choose') {
    if (touchAimCell && touchAimCell.r === cell.r && touchAimCell.c === cell.c) {
      clearTouchAim();
      renderer.setHoverCell(null);
      sendBoardClick(cell.r, cell.c);
    } else {
      touchAimCell = cell;
      renderer.setHoverCell(cell);
      btnGmConfirm.textContent = `✓ 确认落子 (${coordLabel(cell.r, cell.c)})`;
      touchConfirmBar.classList.remove('hidden');
    }
    return;
  }

  clearTouchAim();
  sendBoardClick(cell.r, cell.c);
});

btnGmConfirm.addEventListener('click', () => {
  if (!touchAimCell) return;
  const { r, c } = touchAimCell;
  clearTouchAim();
  renderer.setHoverCell(null);
  sendBoardClick(r, c);
});

btnGmCancel.addEventListener('click', () => {
  clearTouchAim();
  renderer.setHoverCell(null);
});

// ============================================================
// Lobby Preset Grids & Controls
// ============================================================
function buildPresetGrid(container, descEl, forbidRow, fifthRow, currentId, onSelect) {
  container.innerHTML = '';
  for (const preset of Object.values(RULE_PRESETS)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `preset-btn${preset.id === currentId ? ' active' : ''}`;
    btn.innerHTML = `
      <span class="preset-tier">${preset.tier}</span>
      <span class="preset-title">${preset.shortName}</span>
    `;
    btn.onclick = () => {
      for (const child of container.children) child.classList.remove('active');
      btn.classList.add('active');
      descEl.textContent = preset.desc;
      forbidRow.classList.toggle('hidden', !preset.forbidden);
      fifthRow.classList.toggle('hidden', preset.opening !== 'rif5n');
      onSelect(preset.id);
    };
    container.appendChild(btn);
  }
  const initP = getPreset(currentId);
  descEl.textContent = initP.desc;
  forbidRow.classList.toggle('hidden', !initP.forbidden);
  fifthRow.classList.toggle('hidden', initP.opening !== 'rif5n');
}

function wireSegmented(containerId, onChange) {
  const el = $(containerId);
  el.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      el.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      onChange(btn.dataset.val);
    });
  });
}

function startLocalGame(vsAi) {
  clearTimeout(app.aiTimer);
  if (app.mode === 'lan') wsSend({ type: 'leave_room' });

  app.mode = vsAi ? 'ai' : 'local2p';
  app.roomCode = null;
  app.mySeat = 1;
  app.replayIndex = null;
  app.history = [];
  app.game = createMatchState(app.localPreset, {
    forbiddenMode: app.localForbidMode,
    fifthCandidates: app.localFifthCount,
  });

  const diffLabels = { beginner: '入门 AI', intermediate: '进阶 AI', master: '高手 AI' };
  app.seats = {
    1: { seat: 1, name: vsAi ? '你' : '棋手一', connected: true },
    2: { seat: 2, name: vsAi ? diffLabels[app.aiDifficulty] : '棋手二', connected: true },
  };

  els.lobbyOverlay.classList.add('hidden');
  els.victoryOverlay.classList.add('hidden');
  els.undoToast.classList.add('hidden');
  sound.playSwap();
  syncHud();
}

function createLanRoom() {
  const name = els.createName.value.trim() || '棋手甲';
  localStorage.setItem('gm_nick', name);
  wsSend({
    type: 'create_room',
    name,
    presetId: app.createPreset,
    forbiddenMode: app.createForbidMode,
    fifthCandidates: app.createFifthCount,
    token: app.token || undefined,
  });
}

function joinLanRoom(codeOverride) {
  const code = (codeOverride || els.joinCode.value).trim();
  if (!/^\d{4}$/.test(code)) {
    showToast('请输入 4 位数字房间号');
    return;
  }
  const name = els.joinName.value.trim() || '棋手乙';
  localStorage.setItem('gm_nick', name);
  wsSend({ type: 'join_room', code, name, token: app.token || undefined });
}

// Themes
document.querySelectorAll('[data-theme-pick]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.themePick;
    document.documentElement.setAttribute('data-theme', id);
    renderer.setTheme(id);
    localStorage.setItem('gm_theme', id);
    document.querySelectorAll('[data-theme-pick]').forEach((b) =>
      b.classList.toggle('active', b === btn)
    );
  });
});

// Lobby Tabs
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab-pane').forEach((p) =>
      p.classList.toggle('active', p.id === `pane-${tab}`)
    );
    if (tab === 'join') wsSend({ type: 'list_rooms' });
  });
});

// Topbar Toggles
els.btnNumbers.addEventListener('click', () => {
  app.showNumbers = !app.showNumbers;
  localStorage.setItem('gm_numbers', String(app.showNumbers));
  els.btnNumbers.classList.toggle('active', app.showNumbers);
  syncRenderer();
  showToast(app.showNumbers ? '已显示落子手数' : '已隐藏落子手数', 1300);
});

els.btnForbiddenHints.addEventListener('click', () => {
  app.showForbidden = !app.showForbidden;
  localStorage.setItem('gm_forbid_hints', String(app.showForbidden));
  els.btnForbiddenHints.classList.toggle('active', app.showForbidden);
  els.btnFhLbl.textContent = app.showForbidden ? '禁手提示' : '无禁提示';
  syncRenderer();
  showToast(app.showForbidden ? '已开启黑棋禁手点标注（学习模式）' : '已关闭禁手提示（专业盲算）', 1600);
});

els.btnSound.addEventListener('click', () => {
  const next = !sound.enabled;
  sound.setEnabled(next);
  els.btnSound.classList.toggle('active', next);
  showToast(next ? '已开启云子落盘声' : '已静音', 1300);
});

els.btnInviteToggle.addEventListener('click', () => {
  app.inviteManuallyOpen = !app.inviteManuallyOpen;
  updateInvitePanel();
});

els.btnLobby.addEventListener('click', () => {
  if (app.mode === 'lan') {
    wsSend({ type: 'leave_room' });
  } else {
    clearTimeout(app.aiTimer);
    app.mode = 'idle';
    els.victoryOverlay.classList.add('hidden');
    els.lobbyOverlay.classList.remove('hidden');
    syncHud();
  }
});

// Copy URL
els.btnCopyUrl.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(els.inviteUrl.value);
    showToast('已复制局域网邀请链接！');
  } catch {
    els.inviteUrl.select();
    document.execCommand('copy');
    showToast('已复制局域网邀请链接！');
  }
});

// Match Controls
els.btnUndo.addEventListener('click', () => {
  if (app.mode === 'lan') {
    wsSend({ type: 'request_undo' });
    showToast('已向对手发送悔棋请求…');
    return;
  }
  if (app.history.length === 0) return;
  clearTimeout(app.aiTimer);
  const steps = app.mode === 'ai' && getActiveSeat(app.game) === 1 && app.history.length >= 2 ? 2 : 1;
  let snap;
  for (let i = 0; i < steps; i++) snap = app.history.pop();
  if (snap) {
    app.game = snap;
    app.replayIndex = null;
    syncHud();
    showToast('已悔棋');
  }
});

els.btnUndoAccept.addEventListener('click', () => {
  wsSend({ type: 'respond_undo', accept: true });
  els.undoToast.classList.add('hidden');
});

els.btnUndoDecline.addEventListener('click', () => {
  wsSend({ type: 'respond_undo', accept: false });
  els.undoToast.classList.add('hidden');
});

els.btnResign.addEventListener('click', () => {
  if (app.game.phase === 'finished') return;
  if (app.mode === 'lan') {
    wsSend({ type: 'resign' });
  } else {
    const activeSeat = getActiveSeat(app.game) || 1;
    const myColor = app.game.seatRoles[activeSeat];
    const oppColor = myColor === BLACK ? WHITE : BLACK;
    app.game.phase = 'finished';
    app.game.winnerColor = oppColor;
    app.game.winReason = `${app.seats[activeSeat]?.name || '一方'} 认输，${oppColor === BLACK ? '黑棋' : '白棋'}胜！`;
    syncHud();
    showVictoryModal();
  }
});

els.btnRestart.addEventListener('click', () => {
  if (app.mode === 'lan') {
    wsSend({ type: 'request_rematch' });
    showToast('已发起重新开局，等待对手确认…');
  } else if (app.mode === 'local2p') {
    startLocalGame(false);
  } else if (app.mode === 'ai') {
    startLocalGame(true);
  }
});

els.btnRematch.addEventListener('click', () => {
  if (app.mode === 'lan') {
    wsSend({ type: 'request_rematch' });
    els.btnRematch.textContent = '已发起再来一局，等待对手确认…';
  } else if (app.mode === 'local2p') {
    startLocalGame(false);
  } else if (app.mode === 'ai') {
    startLocalGame(true);
  }
});

els.btnReviewBoard.addEventListener('click', () => {
  els.victoryOverlay.classList.add('hidden');
  app.replayIndex = app.game.moves.length;
  syncHud();
});

els.btnVictoryLobby.addEventListener('click', () => els.btnLobby.click());

// Post-Game Replay Scrubber
function setReplay(idx) {
  const max = app.game.moves.length;
  app.replayIndex = Math.max(0, Math.min(max, idx));
  syncHud();
}
els.btnRepStart.addEventListener('click', () => setReplay(0));
els.btnRepPrev.addEventListener('click', () => {
  const cur = app.replayIndex === null ? app.game.moves.length : app.replayIndex;
  setReplay(cur - 1);
});
els.btnRepNext.addEventListener('click', () => {
  const cur = app.replayIndex === null ? app.game.moves.length : app.replayIndex;
  setReplay(cur + 1);
});
els.btnRepEnd.addEventListener('click', () => {
  app.replayIndex = null;
  syncHud();
});

// Emotes
document.querySelectorAll('.emote-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (app.mode === 'lan') wsSend({ type: 'emote', text: btn.dataset.emote });
  });
});

// Lobby Actions
els.btnCreateRoom.addEventListener('click', createLanRoom);
els.btnJoinRoom.addEventListener('click', () => joinLanRoom());
els.btnRefreshRooms.addEventListener('click', () => wsSend({ type: 'list_rooms' }));
els.btnStartLocal2P.addEventListener('click', () => startLocalGame(false));
els.btnStartAi.addEventListener('click', () => startLocalGame(true));
els.joinCode.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinLanRoom();
});

// ============================================================
// Initialization
// ============================================================
async function init() {
  const savedNick = localStorage.getItem('gm_nick') || '';
  if (savedNick) {
    els.createName.value = savedNick;
    els.joinName.value = savedNick;
  }

  const savedTheme = localStorage.getItem('gm_theme');
  if (savedTheme && ['kaya', 'jade', 'rosewood'].includes(savedTheme)) {
    document.documentElement.setAttribute('data-theme', savedTheme);
    renderer.setTheme(savedTheme);
    document.querySelectorAll('[data-theme-pick]').forEach((b) =>
      b.classList.toggle('active', b.dataset.themePick === savedTheme)
    );
  }

  els.btnNumbers.classList.toggle('active', app.showNumbers);
  els.btnForbiddenHints.classList.toggle('active', app.showForbidden);
  els.btnFhLbl.textContent = app.showForbidden ? '禁手提示' : '无禁提示';

  buildPresetGrid(
    els.createPresets,
    els.createPresetDesc,
    els.createForbidRow,
    els.createFifthRow,
    app.createPreset,
    (id) => (app.createPreset = id)
  );
  buildPresetGrid(
    els.localPresets,
    els.localPresetDesc,
    els.localForbidRow,
    els.localFifthRow,
    app.localPreset,
    (id) => (app.localPreset = id)
  );

  wireSegmented('create-forbid-seg', (v) => (app.createForbidMode = v));
  wireSegmented('create-fifth-seg', (v) => (app.createFifthCount = Number(v)));
  wireSegmented('local-forbid-seg', (v) => (app.localForbidMode = v));
  wireSegmented('local-fifth-seg', (v) => (app.localFifthCount = Number(v)));
  wireSegmented('ai-diff-seg', (v) => (app.aiDifficulty = v));

  resizeBoard();
  syncHud();
  connectWs();

  try {
    const res = await fetch(`${BASE_PATH}/api/info`);
    const info = await res.json();
    if (info.urls && info.urls.length > 0) {
      app.lanBaseUrl = info.urls[0].url;
      els.lanFooterText.textContent = `局域网联机地址: ${app.lanBaseUrl}${BASE_PATH}/`;
    } else {
      els.lanFooterText.textContent = `当前访问地址: ${window.location.origin}${BASE_PATH}/`;
    }
    updateInvitePanel();
  } catch {
    els.lanFooterText.textContent = `当前访问地址: ${window.location.origin}`;
  }

  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('room');
  if (urlRoom && /^\d{4}$/.test(urlRoom)) {
    els.joinCode.value = urlRoom;
    document.querySelectorAll('.tab-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.tab === 'join')
    );
    document.querySelectorAll('.tab-pane').forEach((p) =>
      p.classList.toggle('active', p.id === 'pane-join')
    );
    if (sessionStorage.getItem('gomoku_room') === urlRoom && app.token) {
      wsSend({ type: 'join_room', code: urlRoom, token: app.token });
    } else {
      showToast(`已填入房间号 ${urlRoom}，填写昵称即可加入！`, 3000);
    }
  }
}

init();
