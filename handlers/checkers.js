import crypto from 'node:crypto';
import {
  createInitialPieces,
  getValidMoves,
  applyMove,
  checkWinner,
  countInTarget,
} from '../games/checkers/shared/rules.js';
import { sanitizeName, generateRoomCode } from '../ws-core.js';

const MARBLE_COLOR_IDS = ['ruby', 'sapphire', 'emerald', 'amber', 'amethyst', 'pearl'];

export function createCheckersHandler(onRoomsChange) {
  const clients = new Set();
  const rooms = new Map();

  function pickContrastingColor(taken) {
    if (taken === 'ruby') return 'sapphire';
    if (taken === 'sapphire') return 'ruby';
    return MARBLE_COLOR_IDS.find((c) => c !== taken) || 'sapphire';
  }

  function getPublicRoomList() {
    const list = [];
    for (const room of rooms.values()) {
      const p1 = room.players[1];
      const p2 = room.players[2];
      if ((p1?.connected ? 1 : 0) + (p2?.connected ? 1 : 0) === 0) continue;
      list.push({
        gameId: 'checkers',
        gameName: '琉璃星盘 · 跳棋',
        path: '/checkers/',
        code: room.code,
        hostName: p1 ? p1.name : '房主',
        subtitle: room.superJump ? '对称长跳' : '经典跳',
        superJump: room.superJump,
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

  function serializeRoom(room, forSlot) {
    const pInfo = (slot) => {
      const p = room.players[slot];
      if (!p) return null;
      return {
        slot,
        name: p.name,
        color: p.color,
        connected: p.connected,
        inTarget: countInTarget(room.pieces, slot),
      };
    };
    return {
      code: room.code,
      superJump: room.superJump,
      mySlot: forSlot,
      players: { 1: pInfo(1), 2: pInfo(2) },
      pieces: room.pieces,
      turn: room.turn,
      winner: room.winner,
      moveCount: room.moveCount,
      lastMove: room.lastMove,
      canUndo: room.history.length > 0 && room.winner === 0,
      undoRequest: room.undoRequest,
      rematchVotes: Array.from(room.rematchVotes),
    };
  }

  function broadcastRoomState(room, extraEvent = null) {
    for (const slot of [1, 2]) {
      const p = room.players[slot];
      if (p && p.ws && !p.ws.closed) {
        p.ws.sendJSON({ type: 'room_state', state: serializeRoom(room, slot), event: extraEvent });
      }
    }
  }

  function detach(client, permanent = false) {
    if (!client.roomCode) return;
    const room = rooms.get(client.roomCode);
    const slot = client.slot;
    client.roomCode = null;
    client.slot = null;
    if (!room || !slot) return;

    const p = room.players[slot];
    if (p && p.ws === client) {
      p.ws = null;
      p.connected = false;
    }
    if (permanent && room.players[slot]?.token === client.token) {
      room.players[slot] = null;
    }

    const anyConn = Boolean(room.players[1]?.connected || room.players[2]?.connected);
    if (!room.players[1] && !room.players[2]) {
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      rooms.delete(room.code);
    } else {
      broadcastRoomState(room, { kind: permanent ? 'player_left' : 'player_disconnected', slot });
      if (!anyConn) {
        if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
        room.cleanupTimer = setTimeout(() => {
          if (!room.players[1]?.connected && !room.players[2]?.connected) {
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
        const color = MARBLE_COLOR_IDS.includes(msg.color) ? msg.color : 'ruby';
        const name = sanitizeName(msg.name, '玩家一');
        const room = {
          code,
          superJump: Boolean(msg.superJump),
          createdAt: Date.now(),
          pieces: createInitialPieces(),
          turn: 1,
          winner: 0,
          moveCount: 0,
          history: [],
          lastMove: null,
          undoRequest: null,
          rematchVotes: new Set(),
          cleanupTimer: null,
          players: {
            1: { slot: 1, name, color, token, connected: true, ws: client },
            2: null,
          },
        };
        rooms.set(code, room);
        client.roomCode = code;
        client.slot = 1;
        client.token = token;
        client.sendJSON({ type: 'joined_room', code, slot: 1, token, state: serializeRoom(room, 1) });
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
        for (const slot of [1, 2]) {
          const p = room.players[slot];
          if (p && p.token === token) {
            if (room.cleanupTimer) { clearTimeout(room.cleanupTimer); room.cleanupTimer = null; }
            if (p.ws && p.ws !== client) { p.ws.roomCode = null; p.ws.slot = null; }
            p.ws = client;
            p.connected = true;
            client.roomCode = code;
            client.slot = slot;
            client.token = token;
            client.sendJSON({ type: 'joined_room', code, slot, token, state: serializeRoom(room, slot) });
            broadcastRoomState(room, { kind: 'player_reconnected', slot });
            broadcastLobbyRooms();
            return;
          }
        }
        let targetSlot = !room.players[2] ? 2 : !room.players[1] ? 1 : null;
        if (!targetSlot) {
          client.sendJSON({ type: 'error', message: `房间 ${code} 已满（2/2）` });
          return;
        }
        detach(client, true);
        if (room.cleanupTimer) { clearTimeout(room.cleanupTimer); room.cleanupTimer = null; }
        const otherColor = room.players[targetSlot === 1 ? 2 : 1]?.color || 'ruby';
        let color = MARBLE_COLOR_IDS.includes(msg.color) ? msg.color : 'sapphire';
        if (color === otherColor) color = pickContrastingColor(otherColor);
        const name = sanitizeName(msg.name, targetSlot === 1 ? '玩家一' : '玩家二');
        room.players[targetSlot] = { slot: targetSlot, name, color, token, connected: true, ws: client };
        client.roomCode = code;
        client.slot = targetSlot;
        client.token = token;
        client.sendJSON({ type: 'joined_room', code, slot: targetSlot, token, state: serializeRoom(room, targetSlot) });
        broadcastRoomState(room, { kind: 'player_joined', slot: targetSlot });
        broadcastLobbyRooms();
        break;
      }
      case 'leave_room':
        detach(client, true);
        client.sendJSON({ type: 'left_room' });
        break;
      case 'make_move': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.slot || !room.players[1] || !room.players[2]) return;
        if (room.winner !== 0 || room.turn !== client.slot) return;
        const { from, to } = msg;
        if (!from || !to || room.pieces[from] !== client.slot) return;
        const moveInfo = getValidMoves(room.pieces, from, room.superJump).get(to);
        if (!moveInfo) return;
        room.history.push({ pieces: { ...room.pieces }, turn: room.turn, moveCount: room.moveCount, lastMove: room.lastMove });
        if (room.history.length > 60) room.history.shift();
        room.pieces = applyMove(room.pieces, from, to);
        room.moveCount += 1;
        room.undoRequest = null;
        room.lastMove = { player: client.slot, from, to, path: moveInfo.path, isJump: moveInfo.isJump, hops: moveInfo.hops, id: room.moveCount };
        const winner = checkWinner(room.pieces);
        if (winner) room.winner = winner;
        else room.turn = room.turn === 1 ? 2 : 1;
        broadcastRoomState(room, { kind: 'move', move: room.lastMove, winner: room.winner });
        break;
      }
      case 'request_undo': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.slot || room.winner !== 0 || room.history.length === 0) return;
        room.undoRequest = { bySlot: client.slot };
        broadcastRoomState(room, { kind: 'undo_requested', bySlot: client.slot });
        break;
      }
      case 'respond_undo': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.slot || !room.undoRequest || room.undoRequest.bySlot === client.slot) return;
        room.undoRequest = null;
        if (msg.accept && room.history.length > 0) {
          const snap = room.history.pop();
          room.pieces = snap.pieces;
          room.turn = snap.turn;
          room.moveCount = snap.moveCount;
          room.lastMove = snap.lastMove;
          broadcastRoomState(room, { kind: 'undo_accepted' });
        } else {
          broadcastRoomState(room, { kind: 'undo_declined' });
        }
        break;
      }
      case 'request_rematch': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.slot) return;
        room.rematchVotes.add(client.slot);
        if (room.rematchVotes.has(1) && room.rematchVotes.has(2)) {
          room.pieces = createInitialPieces();
          room.turn = room.winner === 1 ? 2 : 1;
          room.winner = 0;
          room.moveCount = 0;
          room.history = [];
          room.lastMove = null;
          room.undoRequest = null;
          room.rematchVotes.clear();
          broadcastRoomState(room, { kind: 'rematch_started' });
        } else {
          broadcastRoomState(room, { kind: 'rematch_voted', bySlot: client.slot });
        }
        break;
      }
      case 'emote': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.slot) return;
        const text = String(msg.text || '').trim().slice(0, 20);
        if (!text) return;
        broadcastRoomState(room, { kind: 'emote', slot: client.slot, text, ts: Date.now() });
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
