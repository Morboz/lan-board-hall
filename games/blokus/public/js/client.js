import {
  COLOR_META,
  MODE_CONFIGS,
  PIECES,
  PIECE_MAP,
  getModeConfig,
  getOrientedCells,
  createMatchState,
  cloneMatchState,
  getCurrentColor,
  getActiveSeat,
  getCornerAnchors,
  computeColorScore,
  applyPlacement,
  chooseAiMove,
} from '../shared/blokus.js';
import { BlokusRenderer } from './renderer.js';
import { sound } from './audio.js';
import { renderQrSvg } from './qrcode.js';

const BASE_PATH = window.location.pathname.replace(/\/index\.html$/, '').replace(/\/$/, '');

const $ = (id) => document.getElementById(id);

const canvas = $('board-canvas');
const boardWrap = $('board-wrap');
const renderer = new BlokusRenderer(canvas);

const els = {
  roomPill: $('room-pill'),
  roomPillText: $('room-pill-text'),
  btnInviteToggle: $('btn-invite-toggle'),
  btnAnchors: $('btn-anchors'),
  btnAnchorsLbl: $('btn-anchors-lbl'),
  btnSound: $('btn-sound'),
  btnLobby: $('btn-lobby'),

  trayColorDot: $('tray-color-dot'),
  trayTitle: $('tray-title'),
  trayCount: $('tray-count'),
  trayColorTabs: $('tray-color-tabs'),
  selectedPreview: $('selected-preview'),
  selectedName: $('selected-name'),
  btnRotate: $('btn-rotate'),
  btnFlip: $('btn-flip'),
  piecesGrid: $('pieces-grid'),

  emoteBubble: $('emote-bubble'),
  touchBar: $('touch-bar'),
  btnTouchRotate: $('btn-touch-rotate'),
  btnTouchFlip: $('btn-touch-flip'),
  btnTouchConfirm: $('btn-touch-confirm'),

  turnDot: $('turn-dot'),
  turnText: $('turn-text'),
  seatsList: $('seats-list'),
  btnFillAi: $('btn-fill-ai'),

  invitePanel: $('invite-panel'),
  inviteCode: $('invite-code'),
  qrBox: $('qr-box'),
  inviteUrl: $('invite-url'),
  btnCopyUrl: $('btn-copy-url'),

  btnUndo: $('btn-undo'),
  btnRestart: $('btn-restart'),
  emoteBar: $('emote-bar'),

  lobbyOverlay: $('lobby-overlay'),
  createName: $('create-name'),
  createModes: $('create-modes'),
  btnCreateRoom: $('btn-create-room'),

  joinName: $('join-name'),
  joinCode: $('join-code'),
  btnJoinRoom: $('btn-join-room'),
  btnRefreshRooms: $('btn-refresh-rooms'),
  roomsList: $('rooms-list'),

  localModes: $('local-modes'),
  btnStartLocal: $('btn-start-local'),
  btnStartAi: $('btn-start-ai'),
  lanFooterText: $('lan-footer-text'),

  undoToast: $('undo-toast'),
  undoToastText: $('undo-toast-text'),
  btnUndoAccept: $('btn-undo-accept'),
  btnUndoDecline: $('btn-undo-decline'),

  victoryOverlay: $('victory-overlay'),
  victoryTitle: $('victory-title'),
  victorySub: $('victory-sub'),
  victoryStandings: $('victory-standings'),
  btnRematch: $('btn-rematch'),
  btnInspectBoard: $('btn-inspect-board'),
  btnVictoryLobby: $('btn-victory-lobby'),

  toast: $('toast'),
};

const app = {
  mode: 'idle', // 'idle' | 'lan' | 'local' | 'ai'
  lanBaseUrl: window.location.origin,

  createModeId: 'duo',
  createDuoStart: 'star',
  localModeId: 'duo',
  localDuoStart: 'star',
  aiDifficulty: 'intermediate',

  // Active match
  roomCode: null,
  mySeat: 1,
  token: sessionStorage.getItem('blokus_token') || '',
  ready: true,
  seats: {},
  game: createMatchState('duo'),
  history: [],
  canUndo: false,
  rematchVotes: [],

  // Piece selection & transform
  trayViewColor: 1,
  selectedPieceId: 'F5',
  rot: 0,
  flip: false,
  hoverCell: null,

  // Preferences
  showAnchors: localStorage.getItem('bk_anchors') !== 'false',
  inviteManuallyOpen: false,
  victoryDismissed: false,
  aiTimer: null,

  ws: null,
  wsQueue: [],
};

// ============================================================
// Helpers & SVG Mini Polyomino Builder
// ============================================================
let toastTimer = null;
function showToast(msg, ms = 2200) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), ms);
}

let emoteTimer = null;
function showEmote(senderName, text) {
  els.emoteBubble.textContent = `${senderName}：${text}`;
  els.emoteBubble.classList.remove('hidden');
  clearTimeout(emoteTimer);
  emoteTimer = setTimeout(() => els.emoteBubble.classList.add('hidden'), 2600);
}

function renderMiniPolyominoSvg(cells, colorId, boxPx = 44) {
  const meta = COLOR_META[colorId] || COLOR_META[1];
  let maxR = 0;
  let maxC = 0;
  for (const [r, c] of cells) {
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
  }
  const rows = maxR + 1;
  const cols = maxC + 1;
  const maxDim = Math.max(rows, cols, 3);
  const unit = 10;
  const gap = 1.2;
  const totalW = maxDim * unit;
  const offX = ((maxDim - cols) * unit) / 2;
  const offY = ((maxDim - rows) * unit) / 2;

  let rects = '';
  for (const [r, c] of cells) {
    const x = offX + c * unit + gap * 0.5;
    const y = offY + r * unit + gap * 0.5;
    const s = unit - gap;
    rects += `
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${s.toFixed(1)}" height="${s.toFixed(1)}" rx="1.8" fill="${meta.hex}" stroke="${meta.deep}" stroke-width="0.6"/>
      <rect x="${(x + 1.1).toFixed(1)}" y="${(y + 1.1).toFixed(1)}" width="${(s - 2.2).toFixed(1)}" height="${(s - 2.2).toFixed(1)}" rx="1" fill="${meta.light}" fill-opacity="0.38"/>
    `;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalW}" width="${boxPx}" height="${boxPx}">${rects}</svg>`;
}

function resizeBoard() {
  const rect = boardWrap.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) renderer.resize(rect.width, rect.height);
}
new ResizeObserver(resizeBoard).observe(boardWrap);
window.addEventListener('resize', resizeBoard);

function canUserActNow() {
  if (app.mode === 'idle' || app.game.finished) return false;
  const activeSeat = getActiveSeat(app.game);
  if (app.mode === 'lan') return app.ready && activeSeat === app.mySeat;
  if (app.mode === 'local') return true;
  if (app.mode === 'ai') return activeSeat === 1;
  return false;
}

function ensureValidSelectionForColor(color) {
  const rem = app.game.remaining[color] || [];
  if (rem.length === 0) {
    app.selectedPieceId = null;
    return;
  }
  if (!app.selectedPieceId || !rem.includes(app.selectedPieceId)) {
    app.selectedPieceId = rem[0];
    app.rot = 0;
    app.flip = false;
  }
}

// ============================================================
// Piece Tray & HUD Rendering
// ============================================================
function syncRenderer() {
  const curColor = getCurrentColor(app.game) || app.game.colorsOrder[0];
  const interact = canUserActNow();
  const anchors = interact ? getCornerAnchors(app.game, curColor) : [];

  renderer.setShowAnchors(app.showAnchors);
  renderer.setState({
    gameState: app.game,
    activeColor: curColor,
    canInteract: interact,
    anchors,
    selectedPieceId: interact && app.trayViewColor === curColor ? app.selectedPieceId : null,
    rot: app.rot,
    flip: app.flip,
  });
}

function renderSelectedPreview() {
  const viewColor = app.trayViewColor;
  if (!app.selectedPieceId) {
    els.selectedPreview.innerHTML = '<span style="font-size:11px;color:var(--muted)">无</span>';
    els.selectedName.textContent = '暂无可用棋子';
    return;
  }
  const piece = PIECE_MAP.get(app.selectedPieceId);
  const cells = getOrientedCells(app.selectedPieceId, app.rot, app.flip);
  els.selectedPreview.innerHTML = renderMiniPolyominoSvg(cells, viewColor, 46);
  els.selectedName.textContent = `${piece.name}（${piece.size}格）`;
}

function renderTray() {
  const curColor = getCurrentColor(app.game) || app.game.colorsOrder[0];
  const viewColor = app.game.colorsOrder.includes(app.trayViewColor) ? app.trayViewColor : curColor;
  app.trayViewColor = viewColor;

  const meta = COLOR_META[viewColor];
  const rem = app.game.remaining[viewColor] || [];
  const scoreInfo = computeColorScore(app.game, viewColor);

  els.trayColorDot.style.background = `linear-gradient(135deg, ${meta.light}, ${meta.hex})`;
  els.trayTitle.textContent = `${meta.name} 棋盒`;
  els.trayCount.textContent = `剩 ${rem.length}/21 枚 · ${scoreInfo.unplacedSquares}格`;

  // Color tabs
  els.trayColorTabs.innerHTML = '';
  for (const col of app.game.colorsOrder) {
    const cm = COLOR_META[col];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tray-color-tab${col === viewColor ? ' active' : ''}`;
    btn.innerHTML = `<span class="color-dot" style="width:9px;height:9px;background:${cm.hex}"></span>${cm.name}`;
    btn.onclick = () => {
      app.trayViewColor = col;
      if (col === curColor) ensureValidSelectionForColor(col);
      renderTray();
      syncRenderer();
    };
    els.trayColorTabs.appendChild(btn);
  }

  // Pieces grid
  const isInteractiveTray = canUserActNow() && viewColor === curColor;
  els.piecesGrid.innerHTML = '';
  for (const piece of PIECES) {
    const used = !rem.includes(piece.id);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `piece-card${used ? ' used' : ''}${
      !used && isInteractiveTray && app.selectedPieceId === piece.id ? ' selected' : ''
    }`;
    card.disabled = used;
    card.title = `${piece.name} (${piece.size}格)`;
    card.innerHTML = `
      ${renderMiniPolyominoSvg(piece.cells, viewColor, 44)}
      <span class="piece-size-tag">${piece.size}</span>
    `;
    if (!used) {
      card.onclick = () => {
        if (!canUserActNow()) return;
        if (app.trayViewColor !== curColor) app.trayViewColor = curColor;
        app.selectedPieceId = piece.id;
        app.rot = 0;
        app.flip = false;
        sound.playSelect();
        renderTray();
        syncRenderer();
      };
    }
    els.piecesGrid.appendChild(card);
  }

  renderSelectedPreview();
}

function updateInvitePanel() {
  if (app.mode !== 'lan' || !app.roomCode) {
    els.invitePanel.classList.add('hidden');
    els.btnInviteToggle.classList.add('hidden');
    return;
  }
  els.btnInviteToggle.classList.remove('hidden');
  els.invitePanel.classList.toggle('hidden', !(!app.ready || app.inviteManuallyOpen));

  const url = `${app.lanBaseUrl}${BASE_PATH}/?room=${app.roomCode}`;
  els.inviteCode.textContent = app.roomCode;
  els.inviteUrl.value = url;
  try {
    els.qrBox.innerHTML = renderQrSvg(url, { fg: '#23170e', bg: '#fffaf0', size: 128 });
  } catch {
    els.qrBox.innerHTML = '';
  }
}

function syncHud() {
  const cfg = getModeConfig(app.game.modeId);
  const curColor = getCurrentColor(app.game);
  const activeSeat = getActiveSeat(app.game);

  // Auto-focus tray on active playable color whenever it's user's turn!
  if (canUserActNow() && curColor) {
    app.trayViewColor = curColor;
    ensureValidSelectionForColor(curColor);
  }

  // Room pill
  if (app.mode === 'idle') {
    els.roomPill.classList.add('hidden');
    els.emoteBar.classList.add('hidden');
  } else {
    els.roomPill.classList.remove('hidden');
    const startSuffix = app.game.modeId === 'duo' && app.game.duoStart === 'corner' ? ' · 对角' : '';
    els.roomPillText.textContent =
      app.mode === 'lan'
        ? `房间 ${app.roomCode} · ${cfg.shortName}${startSuffix}`
        : `${app.mode === 'ai' ? '人机对弈' : '同屏多人'} · ${cfg.shortName}${startSuffix}`;
    els.emoteBar.classList.toggle('hidden', app.mode !== 'lan');
  }

  // Turn banner
  if (app.mode === 'idle') {
    els.turnDot.style.background = COLOR_META[1].hex;
    els.turnText.textContent = '请在大厅选择模式开始';
  } else if (app.mode === 'lan' && !app.ready) {
    els.turnDot.style.background = '#e0a63b';
    els.turnText.textContent = `等待玩家加入房间 ${app.roomCode}…`;
  } else if (app.game.finished) {
    els.turnDot.style.background = '#26c978';
    els.turnText.textContent = '全部封盘 · 官方结算完成';
  } else {
    const cm = COLOR_META[curColor];
    const seatName = app.seats[activeSeat]?.name || `玩家${activeSeat}`;
    const isMine = canUserActNow();
    els.turnDot.style.background = `linear-gradient(135deg, ${cm.light}, ${cm.hex})`;
    els.turnText.textContent = isMine
      ? `轮到你落子 · ${cm.name}`
      : `等待 ${seatName}（${cm.name}）…`;
  }

  // AI Fill button for 4P LAN room host while waiting
  const showFillAi =
    app.mode === 'lan' && !app.ready && app.mySeat === 1 && cfg.maxSeats === 4;
  els.btnFillAi.classList.toggle('hidden', !showFillAi);

  // Seats & official scores list
  els.seatsList.innerHTML = '';
  for (let s = 1; s <= cfg.maxSeats; s++) {
    const seatObj = app.seats[s];
    const cols = cfg.seatColors[s];
    const totalScore = cols.reduce((acc, c) => acc + computeColorScore(app.game, c).score, 0);
    const isMe = app.mode === 'lan' ? s === app.mySeat : app.mode === 'ai' ? s === 1 : false;
    const isAct = app.mode !== 'idle' && !app.game.finished && app.ready && activeSeat === s;

    const card = document.createElement('div');
    card.className = `seat-card${isAct ? ' active' : ''}`;

    const displayName = seatObj
      ? `${seatObj.name}${isMe ? ' (我)' : ''}${seatObj.isAi ? ' [AI]' : ''}`
      : `空位 ${s}（等待加入…）`;

    const chipsHtml = cols
      .map((c) => {
        const cm = COLOR_META[c];
        const sc = computeColorScore(app.game, c);
        const blk = app.game.blocked[c];
        const actCol = !app.game.finished && curColor === c;
        return `
          <span class="color-chip${blk ? ' blocked' : ''}${actCol ? ' active-col' : ''}">
            <span class="color-dot" style="width:9px;height:9px;background:${cm.hex}"></span>
            ${cm.name} ${sc.placedSquares}/89${blk ? ' 封' : ''}
          </span>
        `;
      })
      .join('');

    card.innerHTML = `
      <div class="seat-top">
        <div class="seat-name-wrap">
          <span class="seat-name">${displayName}</span>
        </div>
        <span class="seat-score">${totalScore > 0 ? `+${totalScore}` : totalScore} 分</span>
      </div>
      <div class="seat-colors-row">${chipsHtml}</div>
    `;
    els.seatsList.appendChild(card);
  }

  // Undo & Restart buttons
  if (app.mode === 'lan') {
    els.btnUndo.disabled = !app.canUndo || app.game.finished;
    els.btnUndo.textContent = '↶ 请求悔棋';
    els.btnRestart.textContent = '↻ 申请重开';
  } else {
    els.btnUndo.disabled = app.history.length === 0 || app.game.finished;
    els.btnUndo.textContent = '↶ 悔棋';
    els.btnRestart.textContent = '↻ 重开';
  }

  renderTray();
  updateInvitePanel();
  syncRenderer();
}

function showVictoryModal() {
  if (!app.game.finished || !app.game.standings) {
    els.victoryOverlay.classList.add('hidden');
    return;
  }
  const { seatScores, winners, colorScores } = app.game.standings;
  const winNames = winners.map((s) => app.seats[s]?.name || `玩家${s}`).join(' & ');
  els.victoryTitle.textContent = winners.length > 1 ? `并列冠军：${winNames}` : `${winNames} 获胜！`;
  els.victorySub.textContent = `官方计分结算（共 ${app.game.moves.length} 手）`;

  els.victoryStandings.innerHTML = '';
  seatScores.forEach((row, idx) => {
    const isWin = winners.includes(row.seat);
    const pName = app.seats[row.seat]?.name || `玩家${row.seat}`;
    const bonuses = row.colors
      .map((c) => colorScores[c].bonusLabel)
      .filter(Boolean)
      .join(' · ');
    const el = document.createElement('div');
    el.className = `standing-row${isWin ? ' winner' : ''}`;
    el.innerHTML = `
      <span>#${idx + 1} ${pName}${bonuses ? ` (${bonuses})` : ''}</span>
      <span>${row.score > 0 ? `+${row.score}` : row.score} 分 · ${row.placedSquares}格</span>
    `;
    els.victoryStandings.appendChild(el);
  });

  if (app.mode === 'lan' && app.rematchVotes.includes(app.mySeat)) {
    els.btnRematch.textContent = '已发起再来一局，等待确认…';
  } else {
    els.btnRematch.textContent = '再来一局';
  }

  els.victoryOverlay.classList.remove('hidden');
}

// ============================================================
// Actions (Place, Rotate, Flip, AI Turn)
// ============================================================
function rotateSelected() {
  if (!app.selectedPieceId) return;
  app.rot = (app.rot + 1) % 4;
  sound.playRotate();
  renderSelectedPreview();
  syncRenderer();
}

function flipSelected() {
  if (!app.selectedPieceId) return;
  app.flip = !app.flip;
  sound.playRotate();
  renderSelectedPreview();
  syncRenderer();
}

function handleBoardPlacementClick(hoverCell) {
  if (!canUserActNow() || !app.selectedPieceId || !hoverCell) return;
  const curColor = getCurrentColor(app.game);
  if (app.trayViewColor !== curColor) {
    app.trayViewColor = curColor;
    ensureValidSelectionForColor(curColor);
    renderTray();
    syncRenderer();
    return;
  }

  const info = renderer.getAnchorForHover(hoverCell);
  if (!info) return;

  if (app.mode === 'lan') {
    wsSend({
      type: 'place_piece',
      pieceId: app.selectedPieceId,
      rot: app.rot,
      flip: app.flip,
      anchorR: info.anchorR,
      anchorC: info.anchorC,
    });
    return;
  }

  const snap = cloneMatchState(app.game);
  const res = applyPlacement(
    app.game,
    app.selectedPieceId,
    app.rot,
    app.flip,
    info.anchorR,
    info.anchorC,
    getActiveSeat(app.game)
  );
  if (!res.ok) {
    sound.playInvalid();
    showToast(res.error, 1800);
    return;
  }

  app.history.push(snap);
  app.game = res.state;
  app.victoryDismissed = false;
  sound.playPlace(res.move.cells.length);

  if (res.newlyBlocked.length > 0) {
    const names = res.newlyBlocked.map((c) => COLOR_META[c].name).join('、');
    showToast(`${names} 已无合法落点，自动封盘`, 2400);
  }

  syncHud();
  if (app.game.finished) {
    sound.playVictory();
    setTimeout(showVictoryModal, 420);
  } else if (app.mode === 'ai') {
    maybeScheduleLocalAi();
  }
}

function maybeScheduleLocalAi() {
  clearTimeout(app.aiTimer);
  if (app.mode !== 'ai' || app.game.finished) return;
  const activeSeat = getActiveSeat(app.game);
  if (!app.seats[activeSeat]?.isAi) return;

  app.aiTimer = setTimeout(() => {
    if (app.mode !== 'ai' || app.game.finished) return;
    const curSeat = getActiveSeat(app.game);
    if (!app.seats[curSeat]?.isAi) return;

    const mv = chooseAiMove(app.game, app.aiDifficulty);
    if (!mv) return;
    const res = applyPlacement(app.game, mv.pieceId, mv.rot, mv.flip, mv.anchorR, mv.anchorC, curSeat);
    if (!res.ok) return;

    app.game = res.state;
    sound.playPlace(res.move.cells.length);
    syncHud();

    if (app.game.finished) {
      sound.playVictory();
      setTimeout(showVictoryModal, 420);
    } else {
      maybeScheduleLocalAi();
    }
  }, 480);
}

// ============================================================
// WebSocket LAN Client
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

  ws.addEventListener('close', () => setTimeout(connectWs, 1800));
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
        <span class="room-row-sub">${r.modeName} · ${r.filledSeats}/${r.maxSeats} 人</span>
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
  app.ready = state.ready;
  app.seats = state.seats;
  app.game = state.game;
  app.canUndo = state.canUndo;
  app.rematchVotes = state.rematchVotes || [];

  if (state.undoRequest && state.undoRequest.bySeat !== app.mySeat) {
    const reqName = state.seats[state.undoRequest.bySeat]?.name || '对手';
    els.undoToastText.textContent = `${reqName} 请求悔棋一步`;
    els.undoToast.classList.remove('hidden');
  } else {
    els.undoToast.classList.add('hidden');
  }

  if (event) {
    if (event.kind === 'player_joined' && event.seat !== app.mySeat) {
      sound.playJoin();
      if (state.ready) app.inviteManuallyOpen = false;
      showToast(`${state.seats[event.seat]?.name || '玩家'} 已加入房间！`);
    } else if (event.kind === 'ai_filled') {
      sound.playJoin();
      app.inviteManuallyOpen = false;
      showToast('AI 已补位，四人角斗士开战！');
    } else if (event.kind === 'placed') {
      sound.playPlace(event.move?.cells?.length || 4);
      if (event.newlyBlocked?.length) {
        const names = event.newlyBlocked.map((c) => COLOR_META[c].name).join('、');
        showToast(`${names} 已无合法落点，自动封盘`, 2400);
      }
      if (app.game.finished) sound.playVictory();
    } else if (event.kind === 'undo_accepted') {
      showToast('已同意悔棋');
    } else if (event.kind === 'undo_declined') {
      showToast('对方婉拒了悔棋请求');
    } else if (event.kind === 'rematch_started') {
      app.victoryDismissed = false;
      els.victoryOverlay.classList.add('hidden');
      sound.playJoin();
      showToast('新一局角斗士开始！');
    } else if (event.kind === 'rematch_voted' && event.bySeat !== app.mySeat) {
      showToast('对手发起「再来一局」');
    } else if (event.kind === 'emote') {
      sound.playSelect();
      showEmote(state.seats[event.seat]?.name || '棋手', event.text);
    }
  }

  syncHud();
  if (app.game.finished && !app.victoryDismissed) {
    setTimeout(showVictoryModal, 360);
  } else if (!app.game.finished) {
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
      app.victoryDismissed = false;
      sessionStorage.setItem('blokus_token', msg.token);
      sessionStorage.setItem('blokus_room', msg.code);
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
      sessionStorage.removeItem('blokus_room');
      window.history.replaceState({}, '', `${BASE_PATH}/`);
      els.victoryOverlay.classList.add('hidden');
      els.lobbyOverlay.classList.remove('hidden');
      syncHud();
      break;
    case 'error':
      sound.playInvalid();
      showToast(msg.message || '操作失败', 2400);
      break;
  }
}

// ============================================================
// Canvas Pointer, Touch Drag/Confirm, Wheel & Keyboard Interaction
// ============================================================
let isTouchDragging = false;

function updateTouchBarVisibility() {
  const show = Boolean(app.touchMode && canUserActNow() && app.selectedPieceId && app.hoverCell);
  els.touchBar.classList.toggle('hidden', !show);
}

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') {
    if (!isTouchDragging || !canUserActNow()) return;
    e.preventDefault();
    const cell = renderer.hitTest(e.clientX, e.clientY);
    if (cell) {
      app.hoverCell = cell;
      renderer.setHoverCell(cell);
      updateTouchBarVisibility();
    }
    return;
  }
  const cell = renderer.hitTest(e.clientX, e.clientY);
  app.hoverCell = cell;
  renderer.setHoverCell(cell);
  canvas.style.cursor = cell && canUserActNow() ? 'pointer' : 'default';
});

canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'touch') return;
  app.hoverCell = null;
  renderer.setHoverCell(null);
});

canvas.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch') isTouchDragging = false;
});

canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') {
    if (!canUserActNow()) return;
    app.touchMode = true;
    isTouchDragging = true;
    const cell = renderer.hitTest(e.clientX, e.clientY);
    if (cell) {
      // Touch: tap/drag positions the live ghost preview; tap Confirm button to lock in!
      app.hoverCell = cell;
      renderer.setHoverCell(cell);
      updateTouchBarVisibility();
    }
    return;
  }
  app.touchMode = false;
  els.touchBar.classList.add('hidden');
  if (e.button === 2) {
    // Right-click rotates smoothly!
    e.preventDefault();
    rotateSelected();
    return;
  }
  if (e.button === 1) {
    e.preventDefault();
    flipSelected();
    return;
  }
  const cell = renderer.hitTest(e.clientX, e.clientY);
  if (cell) {
    app.hoverCell = cell;
    renderer.setHoverCell(cell);
    handleBoardPlacementClick(cell);
  }
});

els.btnTouchRotate.addEventListener('click', () => {
  rotateSelected();
  updateTouchBarVisibility();
});
els.btnTouchFlip.addEventListener('click', () => {
  flipSelected();
  updateTouchBarVisibility();
});
els.btnTouchConfirm.addEventListener('click', () => {
  if (!app.hoverCell) return;
  handleBoardPlacementClick(app.hoverCell);
  app.hoverCell = null;
  renderer.setHoverCell(null);
  els.touchBar.classList.add('hidden');
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener(
  'wheel',
  (e) => {
    if (!canUserActNow() || !app.selectedPieceId) return;
    e.preventDefault();
    app.rot = (app.rot + (e.deltaY > 0 ? 1 : 3)) % 4;
    sound.playRotate();
    renderSelectedPreview();
    syncRenderer();
  },
  { passive: false }
);

window.addEventListener('keydown', (e) => {
  if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  if (!canUserActNow()) return;
  const k = e.key.toLowerCase();
  if (k === 'r' || e.code === 'Space') {
    e.preventDefault();
    rotateSelected();
  } else if (k === 'f') {
    e.preventDefault();
    flipSelected();
  }
});

// ============================================================
// Lobby & Controls Wiring
// ============================================================
function buildModeSelector(container, selectedId, onChange) {
  container.innerHTML = '';
  for (const cfg of Object.values(MODE_CONFIGS)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `mode-opt${cfg.id === selectedId ? ' active' : ''}`;
    btn.innerHTML = `
      <div class="mode-opt-head">
        <strong>${cfg.name}</strong>
        <span class="mode-badge">${cfg.boardSize}×${cfg.boardSize}</span>
      </div>
      <p>${cfg.desc}</p>
    `;
    btn.onclick = () => {
      for (const child of container.children) child.classList.remove('active');
      btn.classList.add('active');
      onChange(cfg.id);
    };
    container.appendChild(btn);
  }
}

function startLocalGame(vsAi) {
  clearTimeout(app.aiTimer);
  if (app.mode === 'lan') wsSend({ type: 'leave_room' });

  const cfg = getModeConfig(app.localModeId);
  app.mode = vsAi ? 'ai' : 'local';
  app.roomCode = null;
  app.mySeat = 1;
  app.ready = true;
  app.victoryDismissed = false;
  app.history = [];
  app.game = createMatchState(cfg.id, { duoStart: app.localDuoStart });

  const aiNames = ['AI 智将', 'AI 谋士', 'AI 铁骑'];
  const seats = {};
  for (let s = 1; s <= cfg.maxSeats; s++) {
    const isAi = vsAi && s > 1;
    seats[s] = {
      seat: s,
      name: vsAi ? (s === 1 ? '你' : aiNames[(s - 2) % aiNames.length]) : `玩家 ${s}`,
      isAi,
      connected: true,
      colors: cfg.seatColors[s],
    };
  }
  app.seats = seats;
  app.trayViewColor = cfg.colors[0];
  app.selectedPieceId = 'F5';
  app.rot = 0;
  app.flip = false;

  els.lobbyOverlay.classList.add('hidden');
  els.victoryOverlay.classList.add('hidden');
  els.undoToast.classList.add('hidden');
  sound.playJoin();
  syncHud();
}

function createLanRoom() {
  const name = els.createName.value.trim() || '角斗士1号';
  localStorage.setItem('bk_nick', name);
  wsSend({
    type: 'create_room',
    name,
    modeId: app.createModeId,
    duoStart: app.createDuoStart,
    token: app.token || undefined,
  });
}

function joinLanRoom(codeOverride) {
  const code = (codeOverride || els.joinCode.value).trim();
  if (!/^\d{4}$/.test(code)) {
    showToast('请输入 4 位数字房间号');
    return;
  }
  const name = els.joinName.value.trim() || '角斗士2号';
  localStorage.setItem('bk_nick', name);
  wsSend({ type: 'join_room', code, name, token: app.token || undefined });
}

// Theme switcher
document.querySelectorAll('[data-theme-pick]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.themePick;
    document.documentElement.setAttribute('data-theme', id);
    renderer.setTheme(id);
    localStorage.setItem('bk_theme', id);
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

// AI difficulty & Duo start-position toggles
function wireSeg(id, onChange) {
  $(id).querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $(id).querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      onChange(btn.dataset.val);
    });
  });
}
wireSeg('ai-diff-seg', (v) => (app.aiDifficulty = v));
wireSeg('create-duo-start-seg', (v) => (app.createDuoStart = v));
wireSeg('local-duo-start-seg', (v) => (app.localDuoStart = v));

els.btnRotate.addEventListener('click', rotateSelected);
els.btnFlip.addEventListener('click', flipSelected);
els.btnCreateRoom.addEventListener('click', createLanRoom);
els.btnJoinRoom.addEventListener('click', () => joinLanRoom());
els.btnRefreshRooms.addEventListener('click', () => wsSend({ type: 'list_rooms' }));
els.btnStartLocal.addEventListener('click', () => startLocalGame(false));
els.btnStartAi.addEventListener('click', () => startLocalGame(true));
els.btnFillAi.addEventListener('click', () => wsSend({ type: 'fill_ai' }));

els.joinCode.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinLanRoom();
});

els.btnAnchors.addEventListener('click', () => {
  app.showAnchors = !app.showAnchors;
  localStorage.setItem('bk_anchors', String(app.showAnchors));
  els.btnAnchors.classList.toggle('active', app.showAnchors);
  els.btnAnchorsLbl.textContent = app.showAnchors ? '角点提示' : '无提示';
  syncRenderer();
  showToast(app.showAnchors ? '已开启同色角点提示' : '已关闭角点提示（盲算模式）', 1500);
});

els.btnSound.addEventListener('click', () => {
  const next = !sound.enabled;
  sound.setEnabled(next);
  els.btnSound.classList.toggle('active', next);
  showToast(next ? '已开启音效' : '已静音', 1300);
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
  try {
    await navigator.clipboard.writeText(els.inviteUrl.value);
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
  if (app.history.length === 0) return;
  clearTimeout(app.aiTimer);
  const snap = app.history.pop();
  if (snap) {
    app.game = snap;
    app.victoryDismissed = false;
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

els.btnInspectBoard.addEventListener('click', () => {
  app.victoryDismissed = true;
  els.victoryOverlay.classList.add('hidden');
});

els.btnVictoryLobby.addEventListener('click', () => els.btnLobby.click());

document.querySelectorAll('.emote-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (app.mode === 'lan') wsSend({ type: 'emote', text: btn.dataset.emote });
  });
});

// ============================================================
// Init
// ============================================================
async function init() {
  const savedNick = localStorage.getItem('bk_nick') || '';
  if (savedNick) {
    els.createName.value = savedNick;
    els.joinName.value = savedNick;
  }

  const savedTheme = localStorage.getItem('bk_theme');
  if (savedTheme && ['ivory', 'walnut', 'midnight'].includes(savedTheme)) {
    document.documentElement.setAttribute('data-theme', savedTheme);
    renderer.setTheme(savedTheme);
    document.querySelectorAll('[data-theme-pick]').forEach((b) =>
      b.classList.toggle('active', b.dataset.themePick === savedTheme)
    );
  }

  els.btnAnchors.classList.toggle('active', app.showAnchors);
  els.btnAnchorsLbl.textContent = app.showAnchors ? '角点提示' : '无提示';

  buildModeSelector(els.createModes, app.createModeId, (id) => {
    app.createModeId = id;
    $('create-duo-start-row').classList.toggle('hidden', id !== 'duo');
  });
  buildModeSelector(els.localModes, app.localModeId, (id) => {
    app.localModeId = id;
    $('local-duo-start-row').classList.toggle('hidden', id !== 'duo');
  });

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
    if (sessionStorage.getItem('blokus_room') === urlRoom && app.token) {
      wsSend({ type: 'join_room', code: urlRoom, token: app.token });
    } else {
      showToast(`已填入房间号 ${urlRoom}，填写昵称即可加入！`, 3000);
    }
  }
}

init();
