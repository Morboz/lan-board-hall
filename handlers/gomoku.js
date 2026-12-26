import crypto from 'node:crypto';
import {
  RULE_PRESETS,
  createMatchState,
  applyBoardClick,
  applyOpeningDecision,
  confirmRif5Candidates,
  structuredCloneState,
} from '../games/gomoku/shared/renju.js';
import { sanitizeName, generateRoomCode } from '../ws-core.js';

export function createGomokuHandler(onRoomsChange) {
  const clients = new Set();
  const rooms = new Map();

  function getPublicRoomList() {
    const list = [];
    for (const room of rooms.values()) {
      const p1 = room.seats[1];
      const p2 = room.seats[2];
      if ((p1?.connected ? 1 : 0) + (p2?.connected ? 1 : 0) === 0) continue;
      const preset = RULE_PRESETS[room.game.presetId] || RULE_PRESETS.renju;
      list.push({
        gameId: 'gomoku',
        gameName: '云子弈星 · 五子棋',
        path: '/gomoku/',
        code: room.code,
        hostName: p1 ? p1.name : '房主',
        subtitle: `${preset.tier}·${preset.shortName}`,
        presetId: preset.id,
        presetName: `${preset.tier}·${preset.shortName}`,
        playersCount: (p1 ? 1 : 0) + (p2 ? 1 : 0),
        maxPlayers: 2,
        isFull: Boolean(p1 && p2),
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
    const seatInfo = (seat) => {
      const p = room.seats[seat];
      if (!p) return null;
      return { seat, name: p.name, connected: p.connected, color: room.game.seatRoles[seat] };
    };
    return {
      code: room.code,
      mySeat: forSeat,
      seats: { 1: seatInfo(1), 2: seatInfo(2) },
      game: room.game,
      canUndo: room.history.length > 0 && room.game.phase !== 'finished',
      undoRequest: room.undoRequest,
      rematchVotes: Array.from(room.rematchVotes),
      roundNum: room.roundNum,
    };
  }

  function broadcastRoomState(room, extraEvent = null) {
    for (const seat of [1, 2]) {
      const p = room.seats[seat];
      if (p && p.ws && !p.ws.closed) {
        p.ws.sendJSON({ type: 'room_state', state: serializeRoom(room, seat), event: extraEvent });
      }
    }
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

    const anyConn = Boolean(room.seats[1]?.connected || room.seats[2]?.connected);
    if (!room.seats[1] && !room.seats[2]) {
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      rooms.delete(room.code);
    } else {
      broadcastRoomState(room, { kind: permanent ? 'player_left' : 'player_disconnected', seat });
      if (!anyConn) {
        if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
        room.cleanupTimer = setTimeout(() => {
          if (!room.seats[1]?.connected && !room.seats[2]?.connected) {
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
        const name = sanitizeName(msg.name, '棋手甲');
        const presetId = RULE_PRESETS[msg.presetId] ? msg.presetId : 'renju';
        const forbiddenMode = msg.forbiddenMode === 'lose' ? 'lose' : 'block';
        const fifthCandidates = Number(msg.fifthCandidates) === 3 ? 3 : 2;
        const room = {
          code,
          createdAt: Date.now(),
          roundNum: 1,
          options: { presetId, forbiddenMode, fifthCandidates },
          game: createMatchState(presetId, { forbiddenMode, fifthCandidates }),
          history: [],
          undoRequest: null,
          rematchVotes: new Set(),
          cleanupTimer: null,
          seats: { 1: { seat: 1, name, token, connected: true, ws: client }, 2: null },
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
        if (!room) {
          client.sendJSON({ type: 'error', message: `房间 ${code} 不存在或已关闭` });
          return;
        }
        const token = msg.token || crypto.randomBytes(12).toString('hex');
        for (const seat of [1, 2]) {
          const p = room.seats[seat];
          if (p && p.token === token) {
            if (room.cleanupTimer) { clearTimeout(room.cleanupTimer); room.cleanupTimer = null; }
            if (p.ws && p.ws !== client) { p.ws.roomCode = null; p.ws.seat = null; }
            p.ws = client;
            p.connected = true;
            client.roomCode = code;
            client.seat = seat;
            client.token = token;
            client.sendJSON({ type: 'joined_room', code, seat, token, state: serializeRoom(room, seat) });
            broadcastRoomState(room, { kind: 'player_reconnected', seat });
            broadcastLobbyRooms();
            return;
          }
        }
        let targetSeat = !room.seats[2] ? 2 : !room.seats[1] ? 1 : null;
        if (!targetSeat) {
          client.sendJSON({ type: 'error', message: `房间 ${code} 已满（2/2）` });
          return;
        }
        detach(client, true);
        if (room.cleanupTimer) { clearTimeout(room.cleanupTimer); room.cleanupTimer = null; }
        const name = sanitizeName(msg.name, targetSeat === 1 ? '棋手甲' : '棋手乙');
        room.seats[targetSeat] = { seat: targetSeat, name, token, connected: true, ws: client };
        client.roomCode = code;
        client.seat = targetSeat;
        client.token = token;
        client.sendJSON({ type: 'joined_room', code, seat: targetSeat, token, state: serializeRoom(room, targetSeat) });
        broadcastRoomState(room, { kind: 'player_joined', seat: targetSeat });
        broadcastLobbyRooms();
        break;
      }
      case 'leave_room':
        detach(client, true);
        client.sendJSON({ type: 'left_room' });
        break;
      case 'board_click': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.seat) return;
        if (!room.seats[1] || !room.seats[2]) {
          client.sendJSON({ type: 'error', message: '请等待对手加入房间后再开始对弈' });
          return;
        }
        const snap = structuredCloneState(room.game);
        const result = applyBoardClick(room.game, Number(msg.r), Number(msg.c), client.seat);
        if (!result.ok) {
          client.sendJSON({ type: 'error', message: result.error, forbiddenHit: result.forbiddenHit || null });
          return;
        }
        if (result.action !== 'candidate_added' && result.action !== 'candidate_removed') {
          room.history.push(snap);
          if (room.history.length > 80) room.history.shift();
        }
        room.game = result.state;
        room.undoRequest = null;
        broadcastRoomState(room, { kind: result.action, lastPoint: result.lastPoint || null, seat: client.seat });
        break;
      }
      case 'confirm_candidates': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.seat) return;
        const snap = structuredCloneState(room.game);
        const result = confirmRif5Candidates(room.game, client.seat);
        if (!result.ok) { client.sendJSON({ type: 'error', message: result.error }); return; }
        room.history.push(snap);
        room.game = result.state;
        broadcastRoomState(room, { kind: result.action, seat: client.seat });
        break;
      }
      case 'opening_decision': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.seat) return;
        const snap = structuredCloneState(room.game);
        const result = applyOpeningDecision(room.game, msg.choice, client.seat);
        if (!result.ok) { client.sendJSON({ type: 'error', message: result.error }); return; }
        room.history.push(snap);
        room.game = result.state;
        broadcastRoomState(room, { kind: result.action, swapped: Boolean(result.swapped), seat: client.seat });
        break;
      }
      case 'resign': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.seat || room.game.phase === 'finished') return;
        const myColor = room.game.seatRoles[client.seat];
        const oppColor = myColor === 1 ? 2 : 1;
        room.game.phase = 'finished';
        room.game.winnerColor = oppColor;
        room.game.winReason = `${room.seats[client.seat]?.name || '一方'} 认输，${oppColor === 1 ? '黑棋' : '白棋'}胜！`;
        room.undoRequest = null;
        broadcastRoomState(room, { kind: 'resign', seat: client.seat });
        break;
      }
      case 'request_undo': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.seat || room.game.phase === 'finished' || room.history.length === 0) return;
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
        if (room.rematchVotes.has(1) && room.rematchVotes.has(2)) {
          room.roundNum += 1;
          const nextGame = createMatchState(room.options.presetId, {
            forbiddenMode: room.options.forbiddenMode,
            fifthCandidates: room.options.fifthCandidates,
          });
          if (room.roundNum % 2 === 0) nextGame.seatRoles = { 1: 2, 2: 1 };
          room.game = nextGame;
          room.history = [];
          room.undoRequest = null;
          room.rematchVotes.clear();
          broadcastRoomState(room, { kind: 'rematch_started' });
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
