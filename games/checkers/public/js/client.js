import {
  createInitialPieces,
  getValidMoves,
  applyMove,
  checkWinner,
  countInTarget,
  chooseBestAiMove,
} from '../shared/rules.js';
import { BoardRenderer, MARBLE_STYLES } from './renderer.js';
import { sound } from './audio.js';
import { renderQrSvg } from './qrcode.js';

const BASE_PATH = window.location.pathname.replace(/\/index\.html$/, '').replace(/\/$/, '');

// ============================================================
// DOM References
// ============================================================
const $ = (id) => document.getElementById(id);

const canvas = $('board-canvas');
const boardWrap = $('board-wrap');
const renderer = new BoardRenderer(canvas);

const els = {
  roomPill: $('room-pill'),
  roomPillText: $('room-pill-text'),
  btnInviteToggle: $('btn-invite-toggle'),
  btnHints: $('btn-hints'),
  btnHintsLbl: $('btn-hints-lbl'),
  btnFlip: $('btn-flip'),
  btnSound: $('btn-sound'),
  btnLobby: $('btn-lobby'),

  turnBanner: $('turn-banner'),
  turnDot: $('turn-dot'),
  turnText: $('turn-text'),
  emoteTop: $('emote-top'),
  emoteBottom: $('emote-bottom'),

  cardTop: $('card-top'),
  badgeTop: $('badge-top'),
  nameTop: $('name-top'),
  connTop: $('conn-top'),
  roleTop: $('role-top'),
  tagTop: $('tag-top'),
  progTop: $('prog-top'),
  scoreTop: $('score-top'),

  cardBottom: $('card-bottom'),
  badgeBottom: $('badge-bottom'),
  nameBottom: $('name-bottom'),
  connBottom: $('conn-bottom'),
  roleBottom: $('role-bottom'),
  tagBottom: $('tag-bottom'),
  progBottom: $('prog-bottom'),
  scoreBottom: $('score-bottom'),

  invitePanel: $('invite-panel'),
  inviteCode: $('invite-code'),
  qrBox: $('qr-box'),
  inviteUrl: $('invite-url'),
  btnCopyUrl: $('btn-copy-url'),

  statRule: $('stat-rule'),
  statMoves: $('stat-moves'),
  statMode: $('stat-mode'),
  btnUndo: $('btn-undo'),
  btnRestart: $('btn-restart'),
  emoteBar: $('emote-bar'),

  lobbyOverlay: $('lobby-overlay'),
  createName: $('create-name'),
  createColors: $('create-colors'),
  btnCreateRoom: $('btn-create-room'),

  joinName: $('join-name'),
  joinCode: $('join-code'),
  joinColors: $('join-colors'),
  btnJoinRoom: $('btn-join-room'),
  btnRefreshRooms: $('btn-refresh-rooms'),
  roomsList: $('rooms-list'),

  btnStartLocal2P: $('btn-start-local-2p'),
  btnStartAi: $('btn-start-ai'),
  lanFooterText: $('lan-footer-text'),

  undoToast: $('undo-toast'),
  undoToastText: $('undo-toast-text'),
  btnUndoAccept: $('btn-undo-accept'),
  btnUndoDecline: $('btn-undo-decline'),

  victoryOverlay: $('victory-overlay'),
  victoryTitle: $('victory-title'),
  victorySub: $('victory-sub'),
  victoryStats: $('victory-stats'),
  btnRematch: $('btn-rematch'),
  btnVictoryLobby: $('btn-victory-lobby'),

  toast: $('toast'),
};

// ============================================================
// Application State
// ============================================================
const app = {
  mode: 'idle', // 'idle' | 'lan' | 'local2p' | 'ai'
  lanBaseUrl: window.location.origin,
  lanUrls: [],

  // Lobby form state
  createColor: 'ruby',
  createSuperJump: false,
  joinColor: 'sapphire',
  localSuperJump: false,

  // Active match state
  roomCode: null,
  mySlot: 1,
  token: sessionStorage.getItem('cc_token') || '',
  superJump: false,
  players: {
    1: { slot: 1, name: '玩家一', color: 'ruby', connected: true, inTarget: 0 },
    2: { slot: 2, name: '玩家二', color: 'sapphire', connected: true, inTarget: 0 },
  },
  pieces: createInitialPieces(),
  turn: 1,
  winner: 0,
  moveCount: 0,
  lastMove: null,
  history: [],
  canUndo: false,
  rematchVotes: [],

  // Interaction state
  selectedKey: null,
  validMoves: new Map(),
  isAnimating: false,
  flipped: false,
  showHints: true,
  inviteManuallyOpen: false,
  lastAnimatedMoveId: 0,
  aiTimer: null,

  // WebSocket
  ws: null,
  wsReady: false,
  wsQueue: [],
};

// ============================================================
// Helpers & UI Feedback
// ============================================================
let toastTimer = null;
function showToast(msg, duration = 2400) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), duration);
}

const emoteTimers = { top: null, bottom: null };
function showEmoteBubble(position, text) {
  const el = position === 'top' ? els.emoteTop : els.emoteBottom;
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(emoteTimers[position]);
  emoteTimers[position] = setTimeout(() => el.classList.add('hidden'), 2600);
}

function marbleGradientCss(colorId) {
  const s = MARBLE_STYLES[colorId] || MARBLE_STYLES.ruby;
  return `radial-gradient(circle at 32% 28%, ${s.caustic} 0%, ${s.bright} 28%, ${s.mid} 66%, ${s.deep} 100%)`;
}

function buildColorPicker(container, selectedId, onChange) {
  container.innerHTML = '';
  for (const style of Object.values(MARBLE_STYLES)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `color-swatch${style.id === selectedId ? ' selected' : ''}`;
    btn.innerHTML = `
      <span class="swatch-orb" style="background:${marbleGradientCss(style.id)}"></span>
      <span class="swatch-lbl">${style.label}</span>
    `;
    btn.addEventListener('click', () => {
      for (const child of container.children) child.classList.remove('selected');
      btn.classList.add('selected');
      onChange(style.id);
    });
    container.appendChild(btn);
  }
}

// ============================================================
// Board Resize & Renderer Sync
// ============================================================
function resizeBoard() {
  const rect = boardWrap.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    renderer.resize(rect.width, rect.height);
  }
}

const resizeObserver = new ResizeObserver(() => resizeBoard());
resizeObserver.observe(boardWrap);
window.addEventListener('resize', resizeBoard);

function canUserActNow() {
  if (app.isAnimating || app.winner !== 0) return false;
  if (app.mode === 'lan') {
    return Boolean(app.players[1] && app.players[2] && app.turn === app.mySlot);
  }
  if (app.mode === 'local2p') return true;
  if (app.mode === 'ai') return app.turn === 1;
  return false;
}

function syncRenderer() {
  const p1Color = app.players[1]?.color || 'ruby';
  const p2Color = app.players[2]?.color || 'sapphire';
  renderer.setPlayerColors(p1Color, p2Color);
  renderer.setFlipped(app.flipped);
  renderer.setState({
    pieces: app.pieces,
    selectedKey: app.selectedKey,
    validMoves: app.validMoves,
    lastMove: app.lastMove,
    activeTurn: app.turn,
    canInteract: canUserActNow(),
    showHints: app.showHints,
  });
}

function updateInvitePanel() {
  if (app.mode !== 'lan' || !app.roomCode) {
    els.invitePanel.classList.add('hidden');
    els.btnInviteToggle.classList.add('hidden');
    return;
  }

  els.btnInviteToggle.classList.remove('hidden');
  const waitingForOpponent = !app.players[1] || !app.players[2];
  const shouldShow = waitingForOpponent || app.inviteManuallyOpen;
  els.invitePanel.classList.toggle('hidden', !shouldShow);

  const inviteUrl = `${app.lanBaseUrl}${BASE_PATH}/?room=${app.roomCode}`;
  els.inviteCode.textContent = app.roomCode;
  els.inviteUrl.value = inviteUrl;

  try {
    els.qrBox.innerHTML = renderQrSvg(inviteUrl, {
      fg: '#23170e',
      bg: '#fffaf0',
      size: 136,
    });
  } catch {
    els.qrBox.innerHTML = '';
  }
}

function syncHud() {
  // Decide which player goes on bottom vs top card based on board flip
  // When not flipped: P1 is bottom, P2 is top. When flipped: P2 is bottom, P1 is top.
  const bottomSlot = app.flipped ? 2 : 1;
  const topSlot = app.flipped ? 1 : 2;

  const renderPlayerCard = (slot, isTop) => {
    const p = app.players[slot];
    const card = isTop ? els.cardTop : els.cardBottom;
    const badge = isTop ? els.badgeTop : els.badgeBottom;
    const nameEl = isTop ? els.nameTop : els.nameBottom;
    const connEl = isTop ? els.connTop : els.connBottom;
    const roleEl = isTop ? els.roleTop : els.roleBottom;
    const tagEl = isTop ? els.tagTop : els.tagBottom;
    const progEl = isTop ? els.progTop : els.progBottom;
    const scoreEl = isTop ? els.scoreTop : els.scoreBottom;

    const fallbackColor = slot === 1 ? 'ruby' : 'sapphire';
    const colorId = p?.color || fallbackColor;
    const style = MARBLE_STYLES[colorId] || MARBLE_STYLES.ruby;

    badge.style.background = marbleGradientCss(colorId);
    progEl.style.background = `linear-gradient(90deg, ${style.mid}, ${style.bright})`;

    if (!p) {
      nameEl.textContent = '等待对手加入…';
      connEl.className = 'conn-dot waiting';
      roleEl.textContent = isTop ? '上方阵营 · 待加入' : '下方阵营 · 待加入';
      tagEl.classList.add('hidden');
      progEl.style.width = '0%';
      scoreEl.textContent = '0/10';
      card.classList.remove('active-turn');
      return;
    }

    const inTarget = countInTarget(app.pieces, slot);
    const isMe = app.mode === 'lan' && slot === app.mySlot;
    nameEl.textContent = isMe ? `${p.name} (我)` : p.name;
    connEl.className = `conn-dot ${p.connected ? 'online' : 'waiting'}`;
    roleEl.textContent = `${isTop ? '上方阵营' : '下方阵营'} · ${style.label}`;
    progEl.style.width = `${inTarget * 10}%`;
    scoreEl.textContent = `${inTarget}/10`;

    const isTurn = app.mode !== 'idle' && app.winner === 0 && app.turn === slot && Boolean(app.players[1] && app.players[2]);
    card.classList.toggle('active-turn', isTurn);
    tagEl.classList.toggle('hidden', !isTurn);
    tagEl.textContent = isMe || app.mode === 'local2p' ? '请落子' : '思考中';
  };

  renderPlayerCard(topSlot, true);
  renderPlayerCard(bottomSlot, false);

  // Room pill & Match Stats
  if (app.mode === 'idle') {
    els.roomPill.classList.add('hidden');
    els.turnBanner.classList.add('hidden');
    els.emoteBar.classList.add('hidden');
    els.statMode.textContent = '大厅';
  } else {
    els.roomPill.classList.remove('hidden');
    els.turnBanner.classList.remove('hidden');

    if (app.mode === 'lan') {
      els.roomPillText.textContent = `房间 ${app.roomCode}`;
      els.statMode.textContent = '局域网联机';
      els.emoteBar.classList.remove('hidden');
    } else if (app.mode === 'local2p') {
      els.roomPillText.textContent = '同屏双人';
      els.statMode.textContent = '本地双人';
      els.emoteBar.classList.add('hidden');
    } else if (app.mode === 'ai') {
      els.roomPillText.textContent = '人机对弈';
      els.statMode.textContent = '人机练习';
      els.emoteBar.classList.add('hidden');
    }

    // Floating turn banner
    const activePlayer = app.players[app.turn];
    const activeColor = activePlayer?.color || (app.turn === 1 ? 'ruby' : 'sapphire');
    els.turnDot.style.background = marbleGradientCss(activeColor);

    if (app.mode === 'lan' && (!app.players[1] || !app.players[2])) {
      els.turnText.textContent = `等待对手加入房间 ${app.roomCode}…`;
    } else if (app.winner) {
      const wp = app.players[app.winner];
      els.turnText.textContent = `${wp ? wp.name : `玩家${app.winner}`} 获胜！`;
    } else if (app.mode === 'lan') {
      els.turnText.textContent =
        app.turn === app.mySlot
          ? '轮到你走棋 · 点击琉璃珠'
          : `等待 ${activePlayer?.name || '对手'} 走棋…`;
    } else if (app.mode === 'ai') {
      els.turnText.textContent = app.turn === 1 ? '轮到你走棋' : 'AI 正在思考…';
    } else {
      els.turnText.textContent = `轮到 ${activePlayer?.name || `玩家${app.turn}`} 走棋`;
    }
  }

  els.statRule.textContent = app.superJump ? '对称长跳' : '经典跳';
  els.statMoves.textContent = String(app.moveCount);

  if (app.mode === 'lan') {
    els.btnUndo.disabled = !app.canUndo || app.winner !== 0;
    els.btnUndo.textContent = '↶ 请求悔棋';
    els.btnRestart.textContent = '↻ 申请重开';
  } else {
    els.btnUndo.disabled = app.history.length === 0 || app.winner !== 0 || app.isAnimating;
    els.btnUndo.textContent = '↶ 悔棋';
    els.btnRestart.textContent = '↻ 重新开始';
  }

  updateInvitePanel();
  syncRenderer();
}

function showVictoryModal() {
  if (!app.winner) {
    els.victoryOverlay.classList.add('hidden');
    return;
  }
  const wp = app.players[app.winner];
  const isMe = app.mode === 'lan' ? app.winner === app.mySlot : app.mode === 'ai' ? app.winner === 1 : true;
  els.victoryTitle.textContent = isMe ? `${wp?.name || '你'} 赢了！` : `${wp?.name || '对手'} 获胜`;
  els.victorySub.textContent = '全部 10 颗琉璃珠已优雅归位';
  els.victoryStats.textContent = `本局共计 ${app.moveCount} 手 · ${app.superJump ? '对称长跳' : '经典跳'}`;

  if (app.mode === 'lan' && app.rematchVotes.includes(app.mySlot)) {
    els.btnRematch.textContent = '已发起再来一局，等待对手确认…';
  } else {
    els.btnRematch.textContent = '再来一局';
  }
  els.victoryOverlay.classList.remove('hidden');
}

// ============================================================
// WebSocket Connection & LAN Protocol
// ============================================================
function wsSend(obj) {
  if (app.ws && app.ws.readyState === WebSocket.OPEN) {
    app.ws.send(JSON.stringify(obj));
  } else {
    app.wsQueue.push(obj);
  }
}

function connectWebSocket() {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${window.location.host}${BASE_PATH}/ws`);
  app.ws = ws;

  ws.addEventListener('open', () => {
    app.wsReady = true;
    while (app.wsQueue.length > 0) {
      ws.send(JSON.stringify(app.wsQueue.shift()));
    }
    // Auto-rejoin if we were in a room and lost connection briefly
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
    app.wsReady = false;
    setTimeout(connectWebSocket, 1800);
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
        <span class="room-row-sub">${r.superJump ? '对称长跳' : '经典跳'} · ${r.playersCount}/2 人</span>
      </div>
    `;
    const btn = document.createElement('button');
    btn.className = r.isFull ? 'btn-glass-sm' : 'btn-gold-sm';
    btn.textContent = r.isFull ? '已满' : '加入';
    btn.disabled = r.isFull;
    btn.addEventListener('click', () => {
      joinLanRoom(r.code);
    });
    row.appendChild(btn);
    els.roomsList.appendChild(row);
  }
}

function applyRoomState(state, event = null) {
  app.mode = 'lan';
  app.roomCode = state.code;
  app.mySlot = state.mySlot;
  app.superJump = state.superJump;
  app.players = state.players;
  app.turn = state.turn;
  app.winner = state.winner;
  app.moveCount = state.moveCount;
  app.lastMove = state.lastMove;
  app.canUndo = state.canUndo;
  app.rematchVotes = state.rematchVotes || [];
  app.selectedKey = null;
  app.validMoves = new Map();

  // Undo request toast handling
  if (state.undoRequest && state.undoRequest.bySlot !== app.mySlot) {
    const reqName = state.players[state.undoRequest.bySlot]?.name || '对手';
    els.undoToastText.textContent = `${reqName} 请求悔棋一步`;
    els.undoToast.classList.remove('hidden');
  } else {
    els.undoToast.classList.add('hidden');
  }

  // Handle events
  if (event?.kind === 'player_joined' && event.slot !== app.mySlot) {
    sound.playJoin();
    app.inviteManuallyOpen = false;
    showToast(`${state.players[event.slot]?.name || '对手'} 已加入房间，对局开始！`);
  } else if (event?.kind === 'player_reconnected' && event.slot !== app.mySlot) {
    showToast(`${state.players[event.slot]?.name || '对手'} 已重新连接`);
  } else if (event?.kind === 'player_disconnected' && event.slot !== app.mySlot) {
    showToast('对手暂时断开连接，等待重连…');
  } else if (event?.kind === 'player_left' && event.slot !== app.mySlot) {
    showToast('对手离开了房间');
  } else if (event?.kind === 'undo_accepted') {
    showToast('已同意悔棋，恢复上一步');
  } else if (event?.kind === 'undo_declined') {
    showToast('对方婉拒了悔棋请求');
  } else if (event?.kind === 'rematch_started') {
    app.lastAnimatedMoveId = 0;
    els.victoryOverlay.classList.add('hidden');
    sound.playJoin();
    showToast('新一局开始！先手已轮换');
  } else if (event?.kind === 'rematch_voted' && event.bySlot !== app.mySlot) {
    showToast('对手请求再来一局！');
  } else if (event?.kind === 'emote') {
    sound.playEmote();
    const bottomSlot = app.flipped ? 2 : 1;
    const pos = event.slot === bottomSlot ? 'bottom' : 'top';
    showEmoteBubble(pos, event.text);
  }

  // Animate new move smoothly if not yet animated
  if (event?.kind === 'move' && event.move && event.move.id !== app.lastAnimatedMoveId) {
    app.lastAnimatedMoveId = event.move.id;
    app.pieces = state.pieces;
    app.isAnimating = true;
    syncHud();
    renderer.animateMove({
      path: event.move.path,
      player: event.move.player,
      isJump: event.move.isJump,
      onHop: (idx, isJump) => sound.playHop(idx, isJump),
      onDone: () => {
        app.isAnimating = false;
        syncHud();
        if (app.winner) {
          sound.playVictory();
          showVictoryModal();
        }
      },
    });
    return;
  }

  app.pieces = state.pieces;
  syncHud();
  if (app.winner) {
    showVictoryModal();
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
      sessionStorage.setItem('cc_token', msg.token);
      sessionStorage.setItem('cc_room', msg.code);
      // Automatically orient board so YOUR pieces start at the bottom!
      app.flipped = msg.slot === 2;
      app.lastAnimatedMoveId = msg.state.lastMove?.id || 0;
      els.lobbyOverlay.classList.add('hidden');
      applyRoomState(msg.state, null);
      // Update URL cleanly without reload so refresh keeps room
      window.history.replaceState({}, '', `${BASE_PATH}/?room=${msg.code}`);
      break;

    case 'room_state':
      applyRoomState(msg.state, msg.event);
      break;

    case 'left_room':
      app.mode = 'idle';
      app.roomCode = null;
      sessionStorage.removeItem('cc_room');
      window.history.replaceState({}, '', `${BASE_PATH}/`);
      els.victoryOverlay.classList.add('hidden');
      els.lobbyOverlay.classList.remove('hidden');
      syncHud();
      break;

    case 'error':
      showToast(msg.message || '操作失败', 2800);
      break;
  }
}

// ============================================================
// Local 2P & AI Match Engine
// ============================================================
function startLocalGame(vsAi) {
  clearTimeout(app.aiTimer);
  if (app.mode === 'lan') wsSend({ type: 'leave_room' });

  app.mode = vsAi ? 'ai' : 'local2p';
  app.roomCode = null;
  app.mySlot = 1;
  app.flipped = false;
  app.superJump = app.localSuperJump;
  app.pieces = createInitialPieces();
  app.turn = 1;
  app.winner = 0;
  app.moveCount = 0;
  app.lastMove = null;
  app.history = [];
  app.selectedKey = null;
  app.validMoves = new Map();
  app.isAnimating = false;
  app.players = {
    1: { slot: 1, name: vsAi ? '你' : '红方玩家', color: 'ruby', connected: true, inTarget: 0 },
    2: { slot: 2, name: vsAi ? '星盘 AI' : '蓝方玩家', color: 'sapphire', connected: true, inTarget: 0 },
  };

  els.lobbyOverlay.classList.add('hidden');
  els.victoryOverlay.classList.add('hidden');
  els.undoToast.classList.add('hidden');
  sound.playJoin();
  syncHud();
}

function executeLocalMove(fromKey, toKey, moveInfo) {
  const player = app.turn;
  app.history.push({
    pieces: { ...app.pieces },
    turn: app.turn,
    moveCount: app.moveCount,
    lastMove: app.lastMove,
  });

  app.pieces = applyMove(app.pieces, fromKey, toKey);
  app.moveCount += 1;
  app.lastMove = {
    player,
    from: fromKey,
    to: toKey,
    path: moveInfo.path,
    isJump: moveInfo.isJump,
    hops: moveInfo.hops,
    id: app.moveCount,
  };
  app.selectedKey = null;
  app.validMoves = new Map();
  app.isAnimating = true;

  const winner = checkWinner(app.pieces);
  if (winner) {
    app.winner = winner;
  } else {
    app.turn = app.turn === 1 ? 2 : 1;
  }

  syncHud();

  renderer.animateMove({
    path: moveInfo.path,
    player,
    isJump: moveInfo.isJump,
    onHop: (idx, isJump) => sound.playHop(idx, isJump),
    onDone: () => {
      app.isAnimating = false;
      syncHud();
      if (app.winner) {
        sound.playVictory();
        showVictoryModal();
        return;
      }
      if (app.mode === 'ai' && app.turn === 2) {
        scheduleAiTurn();
      }
    },
  });
}

function scheduleAiTurn() {
  clearTimeout(app.aiTimer);
  app.aiTimer = setTimeout(() => {
    if (app.mode !== 'ai' || app.turn !== 2 || app.winner !== 0) return;
    const recent = app.history.map((h) => h.lastMove).filter(Boolean);
    const best = chooseBestAiMove(app.pieces, 2, app.superJump, recent);
    if (!best) return;
    executeLocalMove(best.from, best.to, {
      path: best.path,
      isJump: best.isJump,
      hops: best.path.length - 1,
    });
  }, 420);
}

// ============================================================
// Canvas Pointer Interaction
// ============================================================
canvas.addEventListener('pointermove', (e) => {
  const key = renderer.hitTest(e.clientX, e.clientY);
  renderer.setHoverKey(key);

  if (!canUserActNow() || !key) {
    canvas.style.cursor = 'default';
    return;
  }

  const isOwnMarble = app.pieces[key] === app.turn;
  const isEmptyHole = !app.pieces[key];
  const isValidDest = app.selectedKey && (app.showHints ? app.validMoves.has(key) : isEmptyHole);
  canvas.style.cursor = isOwnMarble || isValidDest ? 'pointer' : 'default';
});

canvas.addEventListener('pointerleave', () => {
  renderer.setHoverKey(null);
});

canvas.addEventListener('pointerdown', (e) => {
  if (!canUserActNow()) return;
  const key = renderer.hitTest(e.clientX, e.clientY);
  if (!key) {
    app.selectedKey = null;
    app.validMoves = new Map();
    syncRenderer();
    return;
  }

  // Clicking a valid destination moves the selected marble
  if (app.selectedKey && app.validMoves.has(key)) {
    const moveInfo = app.validMoves.get(key);
    const fromKey = app.selectedKey;

    if (app.mode === 'lan') {
      app.selectedKey = null;
      app.validMoves = new Map();
      syncRenderer();
      wsSend({ type: 'make_move', from: fromKey, to: key });
    } else {
      executeLocalMove(fromKey, key, moveInfo);
    }
    return;
  }

  // Clicking one of the active player's marbles selects/toggles it
  if (app.pieces[key] === app.turn) {
    if (app.selectedKey === key) {
      app.selectedKey = null;
      app.validMoves = new Map();
    } else {
      app.selectedKey = key;
      app.validMoves = getValidMoves(app.pieces, key, app.superJump);
      sound.playSelect();
    }
    syncRenderer();
    return;
  }

  // In no-hints mode, clicking an unreachable empty hole keeps the piece selected and gives subtle feedback
  if (app.selectedKey && !app.showHints && !app.pieces[key]) {
    showToast('该位置无法一步或连跳到达', 1200);
    return;
  }

  // Clicking elsewhere clears selection
  if (app.selectedKey) {
    app.selectedKey = null;
    app.validMoves = new Map();
    syncRenderer();
  }
});

// ============================================================
// Lobby & Controls Wiring
// ============================================================
function createLanRoom() {
  const name = els.createName.value.trim() || '棋友甲';
  localStorage.setItem('cc_nick', name);
  wsSend({
    type: 'create_room',
    name,
    color: app.createColor,
    superJump: app.createSuperJump,
    token: app.token || undefined,
  });
}

function joinLanRoom(codeOverride) {
  const code = (codeOverride || els.joinCode.value).trim();
  if (!/^\d{4}$/.test(code)) {
    showToast('请输入 4 位数字房间号');
    return;
  }
  const name = els.joinName.value.trim() || '棋友乙';
  localStorage.setItem('cc_nick', name);
  wsSend({
    type: 'join_room',
    code,
    name,
    color: app.joinColor,
    token: app.token || undefined,
  });
}

// Theme buttons
document.querySelectorAll('[data-theme-pick]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const themeId = btn.dataset.themePick;
    document.documentElement.setAttribute('data-theme', themeId);
    renderer.setTheme(themeId);
    localStorage.setItem('cc_theme', themeId);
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
    document.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('active', p.id === `pane-${tab}`));
    if (tab === 'join') wsSend({ type: 'list_rooms' });
  });
});

// Rule Toggles
document.querySelectorAll('#pane-create .rule-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    app.createSuperJump = btn.dataset.super === 'true';
    document.querySelectorAll('#pane-create .rule-opt').forEach((b) =>
      b.classList.toggle('active', b === btn)
    );
  });
});

document.querySelectorAll('#local-rule-toggle .rule-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    app.localSuperJump = btn.dataset.super === 'true';
    document.querySelectorAll('#local-rule-toggle .rule-opt').forEach((b) =>
      b.classList.toggle('active', b === btn)
    );
  });
});

els.btnCreateRoom.addEventListener('click', createLanRoom);
els.btnJoinRoom.addEventListener('click', () => joinLanRoom());
els.btnRefreshRooms.addEventListener('click', () => wsSend({ type: 'list_rooms' }));
els.btnStartLocal2P.addEventListener('click', () => startLocalGame(false));
els.btnStartAi.addEventListener('click', () => startLocalGame(true));

els.joinCode.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinLanRoom();
});

// Topbar controls
function applyHintsPreference(enabled, notify = false) {
  app.showHints = Boolean(enabled);
  localStorage.setItem('cc_hints', app.showHints ? 'true' : 'false');
  els.btnHints.classList.toggle('active', app.showHints);
  els.btnHintsLbl.textContent = app.showHints ? '提示' : '无提示';
  document.querySelectorAll('[data-hints-group] .rule-opt').forEach((b) => {
    b.classList.toggle('active', (b.dataset.hints === 'true') === app.showHints);
  });
  syncRenderer();
  if (notify) {
    showToast(app.showHints ? '已开启落点与路径提示' : '已关闭提示（盲算模式）', 1600);
  }
}

document.querySelectorAll('[data-hints-group] .rule-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    applyHintsPreference(btn.dataset.hints === 'true', false);
  });
});

els.btnHints.addEventListener('click', () => {
  applyHintsPreference(!app.showHints, true);
});

els.btnFlip.addEventListener('click', () => {
  app.flipped = !app.flipped;
  syncHud();
});

els.btnSound.addEventListener('click', () => {
  const next = !sound.enabled;
  sound.setEnabled(next);
  els.btnSound.classList.toggle('active', next);
  showToast(next ? '已开启琉璃音效' : '已静音', 1400);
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

// Copy LAN Invite Link
els.btnCopyUrl.addEventListener('click', async () => {
  const text = els.inviteUrl.value;
  try {
    await navigator.clipboard.writeText(text);
    showToast('已复制局域网邀请链接！');
  } catch {
    els.inviteUrl.select();
    document.execCommand('copy');
    showToast('已复制局域网邀请链接！');
  }
});

// Undo & Restart
els.btnUndo.addEventListener('click', () => {
  if (app.mode === 'lan') {
    wsSend({ type: 'request_undo' });
    showToast('已向对手发送悔棋请求…');
    return;
  }
  if (app.history.length === 0 || app.isAnimating) return;
  clearTimeout(app.aiTimer);
  // In AI mode, undo both AI's reply and user's move if possible
  const steps = app.mode === 'ai' && app.turn === 1 && app.history.length >= 2 ? 2 : 1;
  let snap;
  for (let i = 0; i < steps; i++) snap = app.history.pop();
  if (snap) {
    app.pieces = snap.pieces;
    app.turn = snap.turn;
    app.moveCount = snap.moveCount;
    app.lastMove = snap.lastMove;
    app.winner = 0;
    app.selectedKey = null;
    app.validMoves = new Map();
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

els.btnVictoryLobby.addEventListener('click', () => {
  els.btnLobby.click();
});

// Quick Emotes
document.querySelectorAll('.emote-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (app.mode !== 'lan') return;
    wsSend({ type: 'emote', text: btn.dataset.emote });
  });
});

// ============================================================
// Initialization
// ============================================================
async function init() {
  // Restore saved nickname & theme
  const savedNick = localStorage.getItem('cc_nick') || '';
  if (savedNick) {
    els.createName.value = savedNick;
    els.joinName.value = savedNick;
  }

  const savedTheme = localStorage.getItem('cc_theme');
  if (savedTheme && ['walnut', 'celadon', 'obsidian'].includes(savedTheme)) {
    document.documentElement.setAttribute('data-theme', savedTheme);
    renderer.setTheme(savedTheme);
    document.querySelectorAll('[data-theme-pick]').forEach((b) =>
      b.classList.toggle('active', b.dataset.themePick === savedTheme)
    );
  }

  const savedHints = localStorage.getItem('cc_hints');
  applyHintsPreference(savedHints !== 'false', false);

  buildColorPicker(els.createColors, app.createColor, (c) => (app.createColor = c));
  buildColorPicker(els.joinColors, app.joinColor, (c) => (app.joinColor = c));

  resizeBoard();
  syncHud();
  connectWebSocket();

  // Fetch LAN IP info from server
  try {
    const res = await fetch(`${BASE_PATH}/api/info`);
    const info = await res.json();
    app.lanUrls = info.urls || [];
    if (app.lanUrls.length > 0) {
      app.lanBaseUrl = app.lanUrls[0].url;
      els.lanFooterText.textContent = `局域网联机地址: ${app.lanBaseUrl}${BASE_PATH}/`;
    } else {
      app.lanBaseUrl = window.location.origin;
      els.lanFooterText.textContent = `当前访问地址: ${app.lanBaseUrl}${BASE_PATH}/`;
    }
    updateInvitePanel();
  } catch {
    els.lanFooterText.textContent = `当前访问地址: ${window.location.origin}`;
  }

  // If opened with ?room=XXXX link (e.g. from QR code or shared LAN link), jump straight to Join tab!
  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('room');
  if (urlRoom && /^\d{4}$/.test(urlRoom)) {
    els.joinCode.value = urlRoom;
    // Switch to join tab
    document.querySelectorAll('.tab-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.tab === 'join')
    );
    document.querySelectorAll('.tab-pane').forEach((p) =>
      p.classList.toggle('active', p.id === 'pane-join')
    );
    // If same session token already belongs to this room, auto-reconnect immediately
    if (sessionStorage.getItem('cc_room') === urlRoom && app.token) {
      wsSend({ type: 'join_room', code: urlRoom, token: app.token });
    } else {
      showToast(`已填入房间号 ${urlRoom}，填写昵称即可加入！`, 3200);
    }
  }
}

init();
