import crypto from 'node:crypto';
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
} from '../games/checkers/shared/rules.js';
import { sanitizeName, generateRoomCode } from '../ws-core.js';

const MARBLE_COLOR_IDS = ['ruby', 'sapphire', 'emerald', 'amber', 'amethyst', 'pearl'];
const AI_NAMES = ['星盘 AI', '琉璃 AI', '流光 AI', '星耀 AI', '巧跃 AI'];

export function createCheckersHandler(onRoomsChange) {
  const clients = new Set();
  const rooms = new Map();

  function pickFreeColor(room, preferred = null, campId = null) {
    const taken = new Set();
    for (let s = 1; s <= room.maxPlayers; s++) {
      if (room.players[s]) taken.add(room.players[s].color);
    }
    if (preferred && MARBLE_COLOR_IDS.includes(preferred) && !taken.has(preferred)) {
      return preferred;
    }
    const campDefault = campId ? CAMP_META[campId]?.defaultColor : null;
    if (campDefault && !taken.has(campDefault)) return campDefault;
    return MARBLE_COLOR_IDS.find((c) => !taken.has(c)) || 'sapphire';
  }

  function isRoomReady(room) {
    for (let s = 1; s <= room.maxPlayers; s++) {
      if (!room.players[s]) return false;
    }
    return true;
  }

  function getHumanSlots(room) {
    const list = [];
    for (let s = 1; s <= room.maxPlayers; s++) {
      const p = room.players[s];
      if (p && !p.isAi) list.push(s);
    }
    return list;
  }

  function getPublicRoomList() {
    const list = [];
    for (const room of rooms.values()) {
      let connectedHumans = 0;
      let filledCount = 0;
      for (let s = 1; s <= room.maxPlayers; s++) {
        const p = room.players[s];
        if (p) {
          filledCount++;
          if (!p.isAi && p.connected) connectedHumans++;
        }
      }
      if (connectedHumans === 0) continue;
      list.push({
        gameId: 'checkers',
        gameName: '琉璃星盘 · 跳棋',
        path: '/checkers/',
        code: room.code,
        hostName: room.players[1] ? room.players[1].name : '房主',
        subtitle: `${room.maxPlayers}人局 · ${room.superJump ? '对称长跳' : '经典跳'}`,
        superJump: room.superJump,
        maxPlayers: room.maxPlayers,
        playersCount: filledCount,
        isFull: filledCount >= room.maxPlayers,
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
    const { homeCamp, targetCamp } = getSlotCamps(room.maxPlayers);
    const players = {};
    for (let s = 1; s <= room.maxPlayers; s++) {
      const p = room.players[s];
      players[s] = p
        ? {
            slot: s,
            name: p.name,
            color: p.color,
            isAi: Boolean(p.isAi),
            connected: p.isAi ? true : Boolean(p.connected),
            camp: homeCamp[s],
            targetCamp: targetCamp[s],
            inTarget: countInTarget(room.pieces, s, room.maxPlayers),
          }
        : null;
    }
    return {
      code: room.code,
      maxPlayers: room.maxPlayers,
      ready: isRoomReady(room),
      superJump: room.superJump,
      mySlot: forSlot,
      players,
      pieces: room.pieces,
      turn: room.turn,
      winner: room.winner,
      moveCount: room.moveCount,
      lastMove: room.lastMove,
      canUndo: room.history.length > 0 && room.winner === 0 && getHumanSlots(room).length <= 2,
      undoRequest: room.undoRequest,
      rematchVotes: Array.from(room.rematchVotes),
    };
  }

  function broadcastRoomState(room, extraEvent = null) {
    for (let s = 1; s <= room.maxPlayers; s++) {
      const p = room.players[s];
      if (p && !p.isAi && p.ws && !p.ws.closed) {
        p.ws.sendJSON({ type: 'room_state', state: serializeRoom(room, s), event: extraEvent });
      }
    }
  }

  function scheduleAiIfNeeded(room) {
    if (room.aiTimer) {
      clearTimeout(room.aiTimer);
      room.aiTimer = null;
    }
    if (!isRoomReady(room) || room.winner !== 0) return;
    const active = room.players[room.turn];
    if (!active || !active.isAi) return;

    room.aiTimer = setTimeout(() => {
      room.aiTimer = null;
      if (!rooms.has(room.code) || room.winner !== 0) return;
      const slot = room.turn;
      if (!room.players[slot]?.isAi) return;

      const recent = room.history.map((h) => h.lastMove).filter(Boolean);
      const best = chooseBestAiMove(room.pieces, slot, room.superJump, recent, room.maxPlayers);
      if (!best) return;

      room.history.push({
        pieces: { ...room.pieces },
        turn: room.turn,
        moveCount: room.moveCount,
        lastMove: room.lastMove,
      });
      if (room.history.length > 60) room.history.shift();

      room.pieces = applyMove(room.pieces, best.from, best.to);
      room.moveCount += 1;
      room.lastMove = {
        player: slot,
        from: best.from,
        to: best.to,
        path: best.path,
        isJump: best.isJump,
        hops: best.path.length - 1,
        id: room.moveCount,
      };

      const winner = checkWinner(room.pieces, room.maxPlayers);
      if (winner) room.winner = winner;
      else room.turn = (room.turn % room.maxPlayers) + 1;

      broadcastRoomState(room, { kind: 'move', move: room.lastMove, winner: room.winner });
      scheduleAiIfNeeded(room);
    }, 620);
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

    const humans = getHumanSlots(room);
    const anyConn = humans.some((s) => room.players[s]?.connected);
    if (humans.length === 0) {
      if (room.aiTimer) clearTimeout(room.aiTimer);
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      rooms.delete(room.code);
    } else {
      broadcastRoomState(room, { kind: permanent ? 'player_left' : 'player_disconnected', slot });
      if (!anyConn) {
        if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
        room.cleanupTimer = setTimeout(() => {
          if (getHumanSlots(room).every((s) => !room.players[s]?.connected)) {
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
        const maxPlayers = normalizePlayerCount(msg.playerCount);
        const color = MARBLE_COLOR_IDS.includes(msg.color) ? msg.color : 'ruby';
        const name = sanitizeName(msg.name, '玩家一');
        const players = {};
        for (let s = 1; s <= maxPlayers; s++) players[s] = null;
        players[1] = { slot: 1, name, color, token, isAi: false, connected: true, ws: client };

        const room = {
          code,
          maxPlayers,
          superJump: Boolean(msg.superJump),
          createdAt: Date.now(),
          pieces: createInitialPieces(maxPlayers),
          turn: 1,
          startTurn: 1,
          winner: 0,
          moveCount: 0,
          history: [],
          lastMove: null,
          undoRequest: null,
          rematchVotes: new Set(),
          aiTimer: null,
          cleanupTimer: null,
          players,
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
        for (let s = 1; s <= room.maxPlayers; s++) {
          const p = room.players[s];
          if (p && !p.isAi && p.token === token) {
            if (room.cleanupTimer) { clearTimeout(room.cleanupTimer); room.cleanupTimer = null; }
            if (p.ws && p.ws !== client) { p.ws.roomCode = null; p.ws.slot = null; }
            p.ws = client;
            p.connected = true;
            client.roomCode = code;
            client.slot = s;
            client.token = token;
            client.sendJSON({ type: 'joined_room', code, slot: s, token, state: serializeRoom(room, s) });
            broadcastRoomState(room, { kind: 'player_reconnected', slot: s });
            broadcastLobbyRooms();
            return;
          }
        }

        let targetSlot = null;
        for (let s = 1; s <= room.maxPlayers; s++) {
          if (!room.players[s]) { targetSlot = s; break; }
        }
        if (!targetSlot) {
          client.sendJSON({ type: 'error', message: `房间 ${code} 已满（${room.maxPlayers}/${room.maxPlayers}）` });
          return;
        }
        detach(client, true);
        if (room.cleanupTimer) { clearTimeout(room.cleanupTimer); room.cleanupTimer = null; }
        const { homeCamp } = getSlotCamps(room.maxPlayers);
        const color = pickFreeColor(room, msg.color, homeCamp[targetSlot]);
        const name = sanitizeName(msg.name, `玩家${targetSlot}`);
        room.players[targetSlot] = { slot: targetSlot, name, color, token, isAi: false, connected: true, ws: client };
        client.roomCode = code;
        client.slot = targetSlot;
        client.token = token;
        client.sendJSON({ type: 'joined_room', code, slot: targetSlot, token, state: serializeRoom(room, targetSlot) });
        broadcastRoomState(room, { kind: 'player_joined', slot: targetSlot });
        broadcastLobbyRooms();
        scheduleAiIfNeeded(room);
        break;
      }

      case 'fill_ai': {
        const room = rooms.get(client.roomCode);
        if (!room || client.slot !== 1) return;
        const { homeCamp } = getSlotCamps(room.maxPlayers);
        let aiIdx = 0;
        for (let s = 1; s <= room.maxPlayers; s++) {
          if (!room.players[s]) {
            const color = pickFreeColor(room, null, homeCamp[s]);
            room.players[s] = {
              slot: s,
              name: AI_NAMES[aiIdx % AI_NAMES.length],
              color,
              token: null,
              isAi: true,
              connected: true,
              ws: null,
            };
            aiIdx++;
          }
        }
        broadcastRoomState(room, { kind: 'ai_filled' });
        broadcastLobbyRooms();
        scheduleAiIfNeeded(room);
        break;
      }

      case 'leave_room':
        detach(client, true);
        client.sendJSON({ type: 'left_room' });
        break;

      case 'make_move': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.slot) return;
        if (!isRoomReady(room)) {
          client.sendJSON({ type: 'error', message: '请等待其他玩家加入（房主可点「AI 补位开战」）' });
          return;
        }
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

        const winner = checkWinner(room.pieces, room.maxPlayers);
        if (winner) room.winner = winner;
        else room.turn = (room.turn % room.maxPlayers) + 1;

        broadcastRoomState(room, { kind: 'move', move: room.lastMove, winner: room.winner });
        scheduleAiIfNeeded(room);
        break;
      }

      case 'request_undo': {
        const room = rooms.get(client.roomCode);
        if (!room || !client.slot || room.winner !== 0 || room.history.length === 0) return;
        const humans = getHumanSlots(room);
        if (humans.length === 1) {
          if (room.aiTimer) clearTimeout(room.aiTimer);
          // Rewind back to the solo human's previous turn
          while (room.history.length > 0) {
            const snap = room.history.pop();
            room.pieces = snap.pieces;
            room.turn = snap.turn;
            room.moveCount = snap.moveCount;
            room.lastMove = snap.lastMove;
            if (room.turn === client.slot) break;
          }
          broadcastRoomState(room, { kind: 'undo_accepted' });
          return;
        }
        if (humans.length > 2) return;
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
        const humans = getHumanSlots(room);
        if (humans.every((s) => room.rematchVotes.has(s))) {
          if (room.aiTimer) clearTimeout(room.aiTimer);
          room.pieces = createInitialPieces(room.maxPlayers);
          room.startTurn = (room.startTurn % room.maxPlayers) + 1;
          room.turn = room.startTurn;
          room.winner = 0;
          room.moveCount = 0;
          room.history = [];
          room.lastMove = null;
          room.undoRequest = null;
          room.rematchVotes.clear();
          broadcastRoomState(room, { kind: 'rematch_started' });
          scheduleAiIfNeeded(room);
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
