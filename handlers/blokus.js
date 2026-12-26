import crypto from 'node:crypto';
import {
  MODE_CONFIGS,
  getModeConfig,
  createMatchState,
  cloneMatchState,
  getActiveSeat,
  applyPlacement,
  chooseAiMove,
} from '../games/blokus/shared/blokus.js';
import { sanitizeName, generateRoomCode } from '../ws-core.js';

export function createBlokusHandler(onRoomsChange) {
  const clients = new Set();
  const rooms = new Map();

  function isRoomReady(room) {
    const cfg = getModeConfig(room.modeId);
    for (let s = 1; s <= cfg.maxSeats; s++) if (!room.seats[s]) return false;
    return true;
  }

  function getHumanSeats(room) {
    const cfg = getModeConfig(room.modeId);
    const res = [];
    for (let s = 1; s <= cfg.maxSeats; s++) if (room.seats[s] && !room.seats[s].isAi) res.push(s);
    return res;
  }

  function getPublicRoomList() {
    const list = [];
    for (const room of rooms.values()) {
      const cfg = getModeConfig(room.modeId);
      let connectedHumans = 0;
      let filledSeats = 0;
      for (let s = 1; s <= cfg.maxSeats; s++) {
        const p = room.seats[s];
        if (p) {
          filledSeats++;
          if (!p.isAi && p.connected) connectedHumans++;
        }
      }
      if (connectedHumans === 0) continue;
      const startTag = room.modeId === 'duo' && room.duoStart === 'corner' ? ' · 对角开局' : '';
      list.push({
        gameId: 'blokus',
        gameName: '琉璃角斗士 · Blokus',
        path: '/blokus/',
        code: room.code,
        hostName: room.seats[1]?.name || '房主',
        subtitle: `${cfg.shortName}${startTag}`,
        modeId: room.modeId,
        modeName: `${cfg.shortName}${startTag}`,
        filledSeats,
        playersCount: filledSeats,
        maxSeats: cfg.maxSeats,
        maxPlayers: cfg.maxSeats,
        isFull: filledSeats >= cfg.maxSeats,
        createdAt: room.createdAt,
      });
    }
    list.sort((a, b) => b.createdAt - a.createdAt);
    return list;
  }

  function broadcastLobbyRooms() {
    const payload = { type: 'rooms_list', rooms: getPublicRoomList() };
    for (const c of clients) {
      if (!c.roomCode) c.sendJSON(payload);
    }
    if (onRoomsChange) onRoomsChange();
  }

  function serializeRoom(room, forSeat) {
    const cfg = getModeConfig(room.modeId);
    const seats = {};
    for (let s = 1; s <= cfg.maxSeats; s++) {
      const p = room.seats[s];
      seats[s] = p
        ? { seat: s, name: p.name, isAi: Boolean(p.isAi), connected: p.isAi ? true : Boolean(p.connected), colors: cfg.seatColors[s] }
        : null;
    }
    return {
      code: room.code,
      modeId: room.modeId,
      maxSeats: cfg.maxSeats,
      ready: isRoomReady(room),
      mySeat: forSeat,
      seats,
      game: room.game,
      canUndo: room.history.length > 0 && !room.game.finished && getHumanSeats(room).length <= 2,
      undoRequest: room.undoRequest,
      rematchVotes: Array.from(room.rematchVotes),
    };
  }

  function broadcastRoomState(room, extraEvent = null) {
    const cfg = getModeConfig(room.modeId);
    for (let s = 1; s <= cfg.maxSeats; s++) {
      const p = room.seats[s];
      if (p && !p.isAi && p.ws && !p.ws.closed) {
        p.ws.sendJSON({ type: 'room_state', state: serializeRoom(room, s), event: extraEvent });
      }
    }
  }

  function scheduleRoomAiIfNeeded(room) {
    if (room.aiTimer) { clearTimeout(room.aiTimer); room.aiTimer = null; }
    if (!isRoomReady(room) || room.game.finished) return;
    const activeSeat = getActiveSeat(room.game);
    if (!room.seats[activeSeat]?.isAi) return;

    room.aiTimer = setTimeout(() => {
      room.aiTimer = null;
      if (!rooms.has(room.code) || room.game.finished) return;
      const curSeat = getActiveSeat(room.game);
      if (!room.seats[curSeat]?.isAi) return;
      const mv = chooseAiMove(room.game, 'intermediate');
      if (!mv) return;
      const res = applyPlacement(room.game, mv.pieceId, mv.rot, mv.flip, mv.anchorR, mv.anchorC, curSeat);
      if (!res.ok) return;
      room.game = res.state;
      broadcastRoomState(room, { kind: 'placed', move: res.move, newlyBlocked: res.newlyBlocked, seat: curSeat });
      scheduleRoomAiIfNeeded(room);
    }, 560);
  }

  function detach(client, permanent = false) {
    if (!client.roomCode) return;
    const room = rooms.get(client.roomCode);
    const seat = client.seat;
    client.roomCode = null;
    client.seat = null;
    if (!room || !seat) return;

    const p = room.seats[seat];
    if (p && p.ws === client) { p.ws = null; p.connected = false; }
    if (permanent && room.seats[seat]?.token === client.token) room.seats[seat] = null;

    const humans = getHumanSeats(room);
    const anyHumanConn = humans.some((s) => room.seats[s]?.connected);
    if (humans.length === 0) {
      if (room.aiTimer) clearTimeout(room.aiTimer);
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      rooms.delete(room.code);
    } else {
      broadcastRoomState(room, { kind: permanent ? 'player_left' : 'player_disconnected', seat });
      if (!anyHumanConn) {
        if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
        room.cleanupTimer = setTimeout(() => {
          if (getHumanSeats(room).every((s) => !room.seats[s]?.connected)) {
            if (room.aiTimer) clearTimeout(room.aiTimer);
            rooms.delete(room.code);
            broadcastLobbyRooms();
          }
        }, 5 * 60 * 1000);
      }
    }
    broadcastLobbyRooms();
  }

  function handleMessage(client, msg) {
    if (!msg || typeof msg.type !== 'string') return;
    switch (msg.type) {
      case 'list_rooms':
        client.sendJSON({ type: 'rooms_list', rooms: getPublicRoomList() });
        break;
      case 'create_room': {
        detach(client, true);
        const code = generateRoomCode(rooms);
        const token = msg.token || crypto.randomBytes(12).toString('hex');
        const modeId = MODE_CONFIGS[msg.modeId] ? msg.modeId : 'duo';
        const duoStart = modeId === 'duo' && msg.duoStart === 'corner' ? 'corner' : 'star';
        const cfg = getModeConfig(modeId);
        const name = sanitizeName(msg.name, '角斗士1号');
        const seats = {};
        for (let s = 1; s <= cfg.maxSeats; s++) seats[s] = null;
        seats[1] = { seat: 1, name, token, isAi: false, connected: true, ws: client };

        const room = {
          code,
          modeId,
          duoStart,
          createdAt: Date.now(),
          seats,
          game: createMatchState(modeId, { duoStart }),
          history: [],
          undoRequest: null,
          rematchVotes: new Set(),
          aiTimer: null,
          cleanupTimer: null,
        };
        rooms.set(code, room);
        client.roomCode = code;
        client.seat = 1;
        client.token = token;
        client.sendJSON({ type: 'joined_room', code, seat: 1, token, state: serializeRoom(room, 1) });
        broadcastLobbyRooms();
        break;
      }
      case 'join_room': {
        const code = String(msg.code || '').trim();
        const room = rooms.get(code);
        if (!room) { client.sendJSON({ type: 'error', message: `房间 ${code} 不存在或已关闭` }); return; }
        const cfg = getModeConfig(room.modeId);
        const token = msg.token || crypto.randomBytes(12).toString('hex');
        for (let s = 1; s <= cfg.maxSeats; s++) {
          const p = room.seats[s];
          if (p && !p.isAi && p.token === token) {
            if (room.cleanupTimer) { clearTimeout(room.cleanupTimer); room.cleanupTimer = null; }
            if (p.ws && p.ws !== client) { p.ws.roomCode = null; p.ws.seat = null; }
            p.ws = client;
            p.connected = true;
            client.roomCode = code;
            client.seat = s;
            client.token = token;
            client.sendJSON({ type: 'joined_room', code, seat: s, token, state: serializeRoom(room, s) });
            broadcastRoomState(room, { kind: 'player_reconnected', seat: s });
            broadcastLobbyRooms();
            return;
          }
        }
        let targetSeat = null;
        for (let s = 1; s <= cfg.maxSeats; s++) if (!room.seats[s]) { targetSeat = s; break; }
        if (!targetSeat) { client.sendJSON({ type: 'error', message: `房间 ${code} 已满` }); return; }
        detach(client, true);
        if (room.cleanupTimer) { clearTimeout(room.cleanupTimer); room.cleanupTimer = null; }
        const name = sanitizeName(msg.name, `角斗士${targetSeat}号`);
        room.seats[targetSeat] = { seat: targetSeat, name, token, isAi: false, connected: true, ws: client };
        client.roomCode = code;
        client.seat = targetSeat;
        client.token = token;
        client.sendJSON({ type: 'joined_room', code, seat: targetSeat, token, state: serializeRoom(room, targetSeat) });
        broadcastRoomState(room, { kind: 'player_joined', seat: targetSeat });
        broadcastLobbyRooms();
        scheduleRoomAiIfNeeded(room);
        break;
      }
      case 'fill_ai': {
        const room = rooms.get(client.roomCode);
        if (!room || client.seat !== 1) return;
        const cfg = getModeConfig(room.modeId);
        const aiNames = ['AI 智将', 'AI 谋士', 'AI 铁骑', 'AI 奇兵'];
        for (let s = 1; s <= cfg.maxSeats; s++) {
          if (!room.seats[s]) {
            room.seats[s] = { seat: s, name: aiNames[(s - 1) % aiNames.length], token: null, isAi: true, connected: true, ws: null };
          }
        }
        broadcastRoomState(room, { kind: 'ai_filled' });
        broadcastLobbyRooms();
        scheduleRoomAiIfNeeded(room);
        break;
      }
      case 'leave_room':
        detach(client, true);
        client.sendJSON({ type: 'left_room' });
        break;
      case 'place_piece': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.seat) return;
        if (!isRoomReady(room)) {
          client.sendJSON({ type: 'error', message: '请等待其他玩家加入（四人房房主可点「AI补位开战」）' });
          return;
        }
        const snap = cloneMatchState(room.game);
        const res = applyPlacement(room.game, msg.pieceId, Number(msg.rot) || 0, Boolean(msg.flip), Number(msg.anchorR), Number(msg.anchorC), client.seat);
        if (!res.ok) { client.sendJSON({ type: 'error', message: res.error }); return; }
        room.history.push(snap);
        if (room.history.length > 50) room.history.shift();
        room.game = res.state;
        room.undoRequest = null;
        broadcastRoomState(room, { kind: 'placed', move: res.move, newlyBlocked: res.newlyBlocked, seat: client.seat });
        scheduleRoomAiIfNeeded(room);
        break;
      }
      case 'request_undo': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.seat || room.game.finished || room.history.length === 0) return;
        const humans = getHumanSeats(room);
        if (humans.length === 1) {
          room.game = room.history.pop();
          broadcastRoomState(room, { kind: 'undo_accepted' });
          return;
        }
        if (humans.length > 2) return;
        room.undoRequest = { bySeat: client.seat };
        broadcastRoomState(room, { kind: 'undo_requested', bySeat: client.seat });
        break;
      }
      case 'respond_undo': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.seat || !room.undoRequest || room.undoRequest.bySeat === client.seat) return;
        room.undoRequest = null;
        if (msg.accept && room.history.length > 0) {
          room.game = room.history.pop();
          broadcastRoomState(room, { kind: 'undo_accepted' });
        } else {
          broadcastRoomState(room, { kind: 'undo_declined' });
        }
        break;
      }
      case 'request_rematch': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.seat) return;
        room.rematchVotes.add(client.seat);
        if (getHumanSeats(room).every((s) => room.rematchVotes.has(s))) {
          if (room.aiTimer) clearTimeout(room.aiTimer);
          room.game = createMatchState(room.modeId, { duoStart: room.duoStart });
          room.history = [];
          room.undoRequest = null;
          room.rematchVotes.clear();
          broadcastRoomState(room, { kind: 'rematch_started' });
          scheduleRoomAiIfNeeded(room);
        } else {
          broadcastRoomState(room, { kind: 'rematch_voted', bySeat: client.seat });
        }
        break;
      }
      case 'emote': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.seat) return;
        const text = String(msg.text || '').trim().slice(0, 20);
        if (!text) return;
        broadcastRoomState(room, { kind: 'emote', seat: client.seat, text, ts: Date.now() });
        break;
      }
    }
  }

  return {
    attachClient(client) {
      clients.add(client);
      client.on('message', (msg) => handleMessage(client, msg));
      client.on('close', () => {
        clients.delete(client);
        detach(client, false);
      });
      client.sendJSON({ type: 'welcome', id: client.id, rooms: getPublicRoomList() });
    },
    getPublicRoomList,
    heartbeat() {
      for (const c of clients) {
        if (!c.alive) c.close();
        else { c.alive = false; c.ping(); }
      }
    },
  };
}
