import {
  CAMP_META,
  normalizePlayerCount,
  getSlotCamps,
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
  emoteBubble: $('emote-bubble'),

  playersList: $('players-list'),
  btnFillAi: $('btn-fill-ai'),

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
  victoryRanks: $('victory-ranks'),
  btnRematch: $('btn-rematch'),
  btnVictoryLobby: $('btn-victory-lobby'),

  toast: $('toast'),
};

const ALL_COLOR_IDS = Object.keys(MARBLE_STYLES);

const app = {
  mode: 'idle', // 'idle' | 'lan' | 'local' | 'ai'
  lanBaseUrl: window.location.origin,

  // Lobby form state
  createCount: 2,
  createColor: 'ruby',
  createSuperJump: false,
  joinColor: 'sapphire',
  localCount: 2,
  localSuperJump: false,

  // Active match state
  roomCode: null,
  maxPlayers: 2,
  ready: true,
  mySlot: 1,
  token: sessionStorage.getItem('cc_token') || '',
  superJump: false,
  players: {
    1: { slot: 1, name: '玩家一', color: 'ruby', connected: true, isAi: false },
    2: { slot: 2, name: '玩家二', color: 'sapphire', connected: true, isAi: false },
  },
  pieces: createInitialPieces(2),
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
  rotationDeg: 0,
  showHints: true,
  inviteManuallyOpen: false,
  lastAnimatedMoveId: 0,
  aiTimer: null,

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

let emoteTimer = null;
function showEmoteBubble(senderName, text) {
  els.emoteBubble.textContent = `${senderName}：${text}`;
  els.emoteBubble.classList.remove('hidden');
  clearTimeout(emoteTimer);
  emoteTimer = setTimeout(() => els.emoteBubble.classList.add('hidden'), 2600);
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

function resizeBoard() {
  const rect = boardWrap.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) renderer.resize(rect.width, rect.height);
}
new ResizeObserver(resizeBoard).observe(boardWrap);
window.addEventListener('resize', resizeBoard);

function canUserActNow() {
  if (app.isAnimating || app.winner !== 0 || app.mode === 'idle') return false;
  if (app.mode === 'lan') return app.ready && app.turn === app.mySlot;
  if (app.mode === 'local') return true;
  if (app.mode === 'ai') return app.turn === 1;
  return false;
}

function syncRenderer() {
  const { homeCamp } = getSlotCamps(app.maxPlayers);
  const slotColors = {};
  const campColors = {};
  for (let s = 1; s <= app.maxPlayers; s++) {
    const campId = homeCamp[s];
    const col = app.players[s]?.color || CAMP_META[campId]?.defaultColor || ALL_COLOR_IDS[(s - 1) % 6];
    slotColors[s] = col;
    if (campId) campColors[campId] = col;
  }

  renderer.setPlayerColors(slotColors, campColors);
  renderer.setRotation(app.rotationDeg);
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
  els.invitePanel.classList.toggle('hidden', !(!app.ready || app.inviteManuallyOpen));

  const inviteUrl = `${app.lanBaseUrl}${BASE_PATH}/?room=${app.roomCode}`;
  els.inviteCode.textContent = app.roomCode;
  els.inviteUrl.value = inviteUrl;
  try {
    els.qrBox.innerHTML = renderQrSvg(inviteUrl, { fg: '#23170e', bg: '#fffaf0', size: 130 });
  } catch {
    els.qrBox.innerHTML = '';
  }
}

function syncHud() {
  const { homeCamp } = getSlotCamps(app.maxPlayers);

  // Render dynamic player list (2 / 3 / 4 / 6 seats)
  els.playersList.innerHTML = '';
  for (let s = 1; s <= app.maxPlayers; s++) {
    const p = app.players[s];
    const campId = homeCamp[s];
    const colId = p?.color || CAMP_META[campId]?.defaultColor || ALL_COLOR_IDS[(s - 1) % 6];
    const style = MARBLE_STYLES[colId] || MARBLE_STYLES.ruby;
    const inTarget = countInTarget(app.pieces, s, app.maxPlayers);
    const isMe = app.mode === 'lan' ? s === app.mySlot : app.mode === 'ai' ? s === 1 : false;
    const isTurn = app.mode !== 'idle' && app.ready && app.winner === 0 && app.turn === s;

    const row = document.createElement('div');
    row.className = `p-row${isTurn ? ' active-turn' : ''}`;

    const label = p
      ? `${p.name}${isMe ? ' (我)' : ''}${p.isAi ? ' [AI]' : ''}`
      : `空位 ${s}（等待加入…）`;

    row.innerHTML = `
      <div class="p-row-top">
        <div class="marble-badge" style="background:${marbleGradientCss(colId)}"></div>
        <div class="player-meta">
          <div class="player-name-row">
            <span class="player-name">${label}</span>
            <span class="conn-dot ${p ? (p.connected ? 'online' : 'waiting') : 'waiting'}"></span>
          </div>
        </div>
        ${isTurn ? `<span class="turn-tag">${isMe || app.mode === 'local' ? '请落子' : '思考中'}</span>` : ''}
      </div>
      <div class="progress-row">
        <div class="progress-track">
          <div class="progress-fill" style="width:${inTarget * 10}%;background:linear-gradient(90deg,${style.mid},${style.bright})"></div>
        </div>
        <span class="progress-num">${inTarget}/10</span>
      </div>
    `;
    els.playersList.appendChild(row);
  }

  // Host AI-fill button for multi-player LAN rooms when seats are open
  const canFillAi = app.mode === 'lan' && !app.ready && app.mySlot === 1;
  els.btnFillAi.classList.toggle('hidden', !canFillAi);

  // Room pill & banner
  if (app.mode === 'idle') {
    els.roomPill.classList.add('hidden');
    els.turnBanner.classList.add('hidden');
    els.emoteBar.classList.add('hidden');
  } else {
    els.roomPill.classList.remove('hidden');
    els.turnBanner.classList.remove('hidden');

    if (app.mode === 'lan') {
      els.roomPillText.textContent = `房间 ${app.roomCode} · ${app.maxPlayers}人`;
      els.emoteBar.classList.remove('hidden');
    } else if (app.mode === 'local') {
      els.roomPillText.textContent = `同屏 ${app.maxPlayers}人`;
      els.emoteBar.classList.add('hidden');
    } else {
      els.roomPillText.textContent = `人机 ${app.maxPlayers}人`;
      els.emoteBar.classList.add('hidden');
    }

    const activeP = app.players[app.turn];
    const activeCol = activeP?.color || ALL_COLOR_IDS[(app.turn - 1) % 6];
    els.turnDot.style.background = marbleGradientCss(activeCol);

    if (app.mode === 'lan' && !app.ready) {
      els.turnText.textContent = `等待玩家加入房间 ${app.roomCode}…`;
    } else if (app.winner) {
      els.turnText.textContent = `${app.players[app.winner]?.name || `玩家${app.winner}`} 率先归位获胜！`;
    } else if (canUserActNow()) {
      els.turnText.textContent =
        app.mode === 'local'
          ? `轮到 ${activeP?.name || `玩家${app.turn}`} 走棋`
          : '轮到你走棋 · 点击琉璃珠';
    } else {
      els.turnText.textContent = `等待 ${activeP?.name || `玩家${app.turn}`} 走棋…`;
    }
  }

  els.statRule.textContent = app.superJump ? '对称长跳' : '经典跳';
  els.statMoves.textContent = String(app.moveCount);
  els.statMode.textContent = `${app.maxPlayers} 人局`;

  if (app.mode === 'lan') {
    els.btnUndo.disabled = !app.canUndo || app.winner !== 0;
    els.btnUndo.textContent = '↶ 请求悔棋';
    els.btnRestart.textContent = '↻ 申请重开';
  } else {
    els.btnUndo.disabled = app.history.length === 0 || app.winner !== 0 || app.isAnimating;
    els.btnUndo.textContent = '↶ 悔棋';
    els.btnRestart.textContent = '↻ 重开';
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
  els.victoryTitle.textContent = `${wp?.name || `玩家${app.winner}`} 夺冠！`;
  els.victorySub.textContent = '率先将全部 10 颗琉璃珠移入对角阵营';
  els.victoryStats.textContent = `${app.maxPlayers} 人局 · 共计 ${app.moveCount} 手 · ${app.superJump ? '对称长跳' : '经典跳'}`;

  // Ranked standings across all players
  const rows = [];
  for (let s = 1; s <= app.maxPlayers; s++) {
    rows.push({
      slot: s,
      name: app.players[s]?.name || `玩家${s}`,
      inTarget: countInTarget(app.pieces, s, app.maxPlayers),
    });
  }
  rows.sort((a, b) => (b.slot === app.winner ? 99 : b.inTarget) - (a.slot === app.winner ? 99 : a.inTarget));
  els.victoryRanks.innerHTML = rows
    .map(
      (r, idx) =>
        `<div class="rank-row${idx === 0 ? ' first' : ''}"><span>#${idx + 1} ${r.name}</span><span>已归位 ${r.inTarget}/10</span></div>`
    )
    .join('');

  if (app.mode === 'lan' && app.rematchVotes.includes(app.mySlot)) {
    els.btnRematch.textContent = '已发起再来一局，等待确认…';
  } else {
    els.btnRematch.textContent = '再来一局';
  }
  els.victoryOverlay.classList.remove('hidden');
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

function connectWebSocket() {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${window.location.host}${BASE_PATH}/ws`);
  app.ws = ws;

  ws.addEventListener('open', () => {
    app.wsReady = true;
    while (app.wsQueue.length > 0) ws.send(JSON.stringify(app.wsQueue.shift()));
    if (app.mode === 'lan' && app.roomCode && app.token) {
      wsSend({ type: 'join_room', code: app.roomCode, token: app.token });
    }
  });

  ws.addEventListener('message', (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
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
    const maxP = r.maxPlayers || 2;
    row.innerHTML = `
      <div class="room-row-info">
        <span class="room-row-title">房间 ${r.code} · ${r.hostName}</span>
        <span class="room-row-sub">${maxP}人局 · ${r.superJump ? '对称长跳' : '经典跳'} · ${r.playersCount}/${maxP} 人</span>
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
  app.maxPlayers = state.maxPlayers || 2;
  app.ready = state.ready !== undefined ? state.ready : true;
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

  if (state.undoRequest && state.undoRequest.bySlot !== app.mySlot) {
    const reqName = state.players[state.undoRequest.bySlot]?.name || '对手';
    els.undoToastText.textContent = `${reqName} 请求悔棋一步`;
    els.undoToast.classList.remove('hidden');
  } else {
    els.undoToast.classList.add('hidden');
  }

  if (event?.kind === 'player_joined' && event.slot !== app.mySlot) {
    sound.playJoin();
    if (state.ready) app.inviteManuallyOpen = false;
    showToast(`${state.players[event.slot]?.name || '玩家'} 已加入房间！`);
  } else if (event?.kind === 'ai_filled') {
    sound.playJoin();
    app.inviteManuallyOpen = false;
    showToast('AI 已补位，全员就绪开战！');
  } else if (event?.kind === 'undo_accepted') {
    showToast('已同意悔棋');
  } else if (event?.kind === 'undo_declined') {
    showToast('对方婉拒了悔棋请求');
  } else if (event?.kind === 'rematch_started') {
    app.lastAnimatedMoveId = 0;
    els.victoryOverlay.classList.add('hidden');
    sound.playJoin();
    showToast('新一局开始，先手已轮换！');
  } else if (event?.kind === 'rematch_voted' && event.bySlot !== app.mySlot) {
    showToast('队友/对手发起再来一局');
  } else if (event?.kind === 'emote') {
    sound.playEmote();
    showEmoteBubble(state.players[event.slot]?.name || '棋友', event.text);
  }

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
  if (app.winner) showVictoryModal();
  else els.victoryOverlay.classList.add('hidden');
}

function handleServerMessage(msg) {
  switch (msg.type) {
    case 'welcome':
    case 'rooms_list':
      renderRoomsList(msg.rooms);
      break;
    case 'joined_room': {
      app.token = msg.token;
      sessionStorage.setItem('cc_token', msg.token);
      sessionStorage.setItem('cc_room', msg.code);
      // Automatically rotate board so YOUR camp sits cleanly at the bottom (6 o'clock)!
      const maxP = msg.state.maxPlayers || 2;
      const { homeCamp } = getSlotCamps(maxP);
      const myCamp = homeCamp[msg.slot] || 'bottom';
      app.rotationDeg = CAMP_META[myCamp]?.rotateToBottomDeg || 0;
      app.lastAnimatedMoveId = msg.state.lastMove?.id || 0;
      els.lobbyOverlay.classList.add('hidden');
      applyRoomState(msg.state, null);
      window.history.replaceState({}, '', `${BASE_PATH}/?room=${msg.code}`);
      break;
    }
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
// Local Multi-Player & Solo vs AI Engine (2 / 3 / 4 / 6 Players)
// ============================================================
function startLocalGame(vsAi) {
  clearTimeout(app.aiTimer);
  if (app.mode === 'lan') wsSend({ type: 'leave_room' });

  const count = normalizePlayerCount(app.localCount);
  const { homeCamp } = getSlotCamps(count);

  app.mode = vsAi ? 'ai' : 'local';
  app.roomCode = null;
  app.maxPlayers = count;
  app.ready = true;
  app.mySlot = 1;
  app.rotationDeg = CAMP_META[homeCamp[1]]?.rotateToBottomDeg || 0;
  app.superJump = app.localSuperJump;
  app.pieces = createInitialPieces(count);
  app.turn = 1;
  app.winner = 0;
  app.moveCount = 0;
  app.lastMove = null;
  app.history = [];
  app.selectedKey = null;
  app.validMoves = new Map();
  app.isAnimating = false;

  const aiNames = ['星盘 AI', '琉璃 AI', '流光 AI', '星耀 AI', '巧跃 AI'];
  const players = {};
  for (let s = 1; s <= count; s++) {
    const camp = homeCamp[s];
    const color = CAMP_META[camp]?.defaultColor || ALL_COLOR_IDS[(s - 1) % 6];
    const isAi = vsAi && s > 1;
    players[s] = {
      slot: s,
      name: vsAi ? (s === 1 ? '你' : aiNames[(s - 2) % aiNames.length]) : `玩家 ${s}`,
      color,
      isAi,
      connected: true,
    };
  }
  app.players = players;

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

  const winner = checkWinner(app.pieces, app.maxPlayers);
  if (winner) app.winner = winner;
  else app.turn = (app.turn % app.maxPlayers) + 1;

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
      if (app.mode === 'ai' && app.players[app.turn]?.isAi) {
        scheduleAiTurn();
      }
    },
  });
}

function scheduleAiTurn() {
  clearTimeout(app.aiTimer);
  app.aiTimer = setTimeout(() => {
    if (app.mode !== 'ai' || app.winner !== 0 || !app.players[app.turn]?.isAi) return;
    const recent = app.history.map((h) => h.lastMove).filter(Boolean);
    const best = chooseBestAiMove(app.pieces, app.turn, app.superJump, recent, app.maxPlayers);
    if (!best) return;
    executeLocalMove(best.from, best.to, {
      path: best.path,
      isJump: best.isJump,
      hops: best.path.length - 1,
    });
  }, 380);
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

canvas.addEventListener('pointerleave', () => renderer.setHoverKey(null));

canvas.addEventListener('pointerdown', (e) => {
  if (!canUserActNow()) return;
  const key = renderer.hitTest(e.clientX, e.clientY);
  if (!key) {
    app.selectedKey = null;
    app.validMoves = new Map();
    syncRenderer();
    return;
  }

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

  if (app.selectedKey && !app.showHints && !app.pieces[key]) {
    showToast('该位置无法一步或连跳到达', 1200);
    return;
  }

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
    playerCount: app.createCount,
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

function wireCountSeg(containerId, onChange) {
  $(containerId).querySelectorAll('.count-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $(containerId).querySelectorAll('.count-btn').forEach((b) => b.classList.toggle('active', b === btn));
      onChange(Number(btn.dataset.count));
    });
  });
}
wireCountSeg('create-count-seg', (n) => (app.createCount = n));
wireCountSeg('local-count-seg', (n) => (app.localCount = n));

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

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('active', p.id === `pane-${tab}`));
    if (tab === 'join') wsSend({ type: 'list_rooms' });
  });
});

document.querySelectorAll('#pane-create .rule-opt[data-super]').forEach((btn) => {
  btn.addEventListener('click', () => {
    app.createSuperJump = btn.dataset.super === 'true';
    document.querySelectorAll('#pane-create .rule-opt[data-super]').forEach((b) =>
      b.classList.toggle('active', b === btn)
    );
  });
});

document.querySelectorAll('#local-rule-toggle .rule-opt[data-super]').forEach((btn) => {
  btn.addEventListener('click', () => {
    app.localSuperJump = btn.dataset.super === 'true';
    document.querySelectorAll('#local-rule-toggle .rule-opt[data-super]').forEach((b) =>
      b.classList.toggle('active', b === btn)
    );
  });
});

els.btnCreateRoom.addEventListener('click', createLanRoom);
els.btnJoinRoom.addEventListener('click', () => joinLanRoom());
els.btnRefreshRooms.addEventListener('click', () => wsSend({ type: 'list_rooms' }));
els.btnStartLocal2P.addEventListener('click', () => startLocalGame(false));
els.btnStartAi.addEventListener('click', () => startLocalGame(true));
els.btnFillAi.addEventListener('click', () => wsSend({ type: 'fill_ai' }));

els.joinCode.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinLanRoom();
});

function applyHintsPreference(enabled, notify = false) {
  app.showHints = Boolean(enabled);
  localStorage.setItem('cc_hints', app.showHints ? 'true' : 'false');
  els.btnHints.classList.toggle('active', app.showHints);
  els.btnHintsLbl.textContent = app.showHints ? '提示' : '无提示';
  document.querySelectorAll('[data-hints-group] .rule-opt').forEach((b) => {
    b.classList.toggle('active', (b.dataset.hints === 'true') === app.showHints);
  });
  syncRenderer();
  if (notify) showToast(app.showHints ? '已开启落点与路径提示' : '已关闭提示（盲算模式）', 1600);
}

document.querySelectorAll('[data-hints-group] .rule-opt').forEach((btn) => {
  btn.addEventListener('click', () => applyHintsPreference(btn.dataset.hints === 'true', false));
});

els.btnHints.addEventListener('click', () => applyHintsPreference(!app.showHints, true));

els.btnFlip.addEventListener('click', () => {
  const step = app.maxPlayers === 2 ? 180 : 60;
  app.rotationDeg = (app.rotationDeg + step) % 360;
  syncRenderer();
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

els.btnUndo.addEventListener('click', () => {
  if (app.mode === 'lan') {
    wsSend({ type: 'request_undo' });
    showToast('已发送悔棋请求…');
    return;
  }
  if (app.history.length === 0 || app.isAnimating) return;
  clearTimeout(app.aiTimer);
  if (app.mode === 'ai') {
    while (app.history.length > 0) {
      const snap = app.history.pop();
      app.pieces = snap.pieces;
      app.turn = snap.turn;
      app.moveCount = snap.moveCount;
      app.lastMove = snap.lastMove;
      if (app.turn === 1) break;
    }
  } else {
    const snap = app.history.pop();
    if (snap) {
      app.pieces = snap.pieces;
      app.turn = snap.turn;
      app.moveCount = snap.moveCount;
      app.lastMove = snap.lastMove;
    }
  }
  app.winner = 0;
  app.selectedKey = null;
  app.validMoves = new Map();
  syncHud();
  showToast('已悔棋');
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
    showToast('已发起重新开局，等待确认…');
  } else if (app.mode === 'local') {
    startLocalGame(false);
  } else if (app.mode === 'ai') {
    startLocalGame(true);
  }
});

els.btnRematch.addEventListener('click', () => {
  if (app.mode === 'lan') {
    wsSend({ type: 'request_rematch' });
    els.btnRematch.textContent = '已发起再来一局，等待确认…';
  } else if (app.mode === 'local') {
    startLocalGame(false);
  } else if (app.mode === 'ai') {
    startLocalGame(true);
  }
});

els.btnVictoryLobby.addEventListener('click', () => els.btnLobby.click());

document.querySelectorAll('.emote-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (app.mode === 'lan') wsSend({ type: 'emote', text: btn.dataset.emote });
  });
});

async function init() {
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
    els.lanFooterText.textContent = `当前访问地址: ${window.location.origin}${BASE_PATH}/`;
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
    if (sessionStorage.getItem('cc_room') === urlRoom && app.token) {
      wsSend({ type: 'join_room', code: urlRoom, token: app.token });
    } else {
      showToast(`已填入房间号 ${urlRoom}，填写昵称即可加入！`, 3200);
    }
  }
}

init();
