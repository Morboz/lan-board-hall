import crypto from 'node:crypto';
import os from 'node:os';

export function getLanAddresses() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const [name, list] of Object.entries(ifaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (info.address.startsWith('169.254.')) continue;
      const lower = name.toLowerCase();
      let priority = 50;
      if (/wi-?fi|wlan|ethernet|以太网|无线/.test(lower)) priority += 40;
      if (/vethernet|wsl|hyper-v|vmware|virtualbox|vbox|docker|tailscale|zerotier|loopback|meta|tap/.test(lower)) {
        priority -= 40;
      }
      if (info.address.startsWith('192.168.')) priority += 25;
      else if (info.address.startsWith('10.')) priority += 15;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(info.address)) priority += 10;
      candidates.push({ name, address: info.address, priority });
    }
  }
  candidates.sort((a, b) => b.priority - a.priority);
  return candidates;
}

export function sanitizeName(name, fallback) {
  const clean = String(name || '').trim().slice(0, 14);
  return clean || fallback;
}

export function generateRoomCode(roomsMap) {
  for (let i = 0; i < 100; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!roomsMap.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

// Zero-Dependency RFC 6455 WebSocket Client Wrapper
export class WSClient {
  constructor(socket) {
    this.socket = socket;
    this.id = crypto.randomBytes(8).toString('hex');
    this.closed = false;
    this.alive = true;
    this.buffer = Buffer.alloc(0);
    this.fragBuffers = [];
    this.fragOpcode = null;
    this.roomCode = null;
    this.slot = null;
    this.seat = null;
    this.token = null;
    this.listeners = { message: [], close: [] };

    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('close', () => this._cleanup());
    socket.on('end', () => this._cleanup());
    socket.on('error', () => this._cleanup());
  }

  on(event, fn) {
    if (this.listeners[event]) this.listeners[event].push(fn);
  }

  sendJSON(obj) {
    if (this.closed) return;
    this.sendFrame(0x1, Buffer.from(JSON.stringify(obj), 'utf8'));
  }

  ping() {
    if (this.closed) return;
    this.sendFrame(0x9, Buffer.alloc(0));
  }

  close() {
    if (this.closed) return;
    try {
      this.sendFrame(0x8, Buffer.alloc(0));
      this.socket.end();
    } catch {
      // ignore
    }
    this._cleanup();
  }

  sendFrame(opcode, payload) {
    if (this.closed || this.socket.destroyed) return;
    const len = payload.length;
    let header;
    if (len < 126) {
      header = Buffer.alloc(2);
      header[0] = 0x80 | opcode;
      header[1] = len;
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    try {
      this.socket.write(Buffer.concat([header, payload]));
    } catch {
      this._cleanup();
    }
  }

  _onData(chunk) {
    this.alive = true;
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buffer.length < 4) return;
        payloadLen = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buffer.length < 10) return;
        const bigLen = this.buffer.readBigUInt64BE(2);
        if (bigLen > 1024n * 1024n) {
          this.close();
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (this.buffer.length < offset + maskLen + payloadLen) return;

      let payload = this.buffer.subarray(offset + maskLen, offset + maskLen + payloadLen);
      if (masked) {
        const mask = this.buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) unmasked[i] = payload[i] ^ mask[i & 3];
        payload = unmasked;
      } else {
        payload = Buffer.from(payload);
      }

      this.buffer = this.buffer.subarray(offset + maskLen + payloadLen);

      if (opcode === 0x8) {
        this.close();
        return;
      }
      if (opcode === 0x9) {
        this.sendFrame(0xA, payload);
        continue;
      }
      if (opcode === 0xA) {
        this.alive = true;
        continue;
      }

      if (opcode !== 0x0) {
        this.fragOpcode = opcode;
        this.fragBuffers = [payload];
      } else {
        this.fragBuffers.push(payload);
      }

      if (fin) {
        const full = Buffer.concat(this.fragBuffers);
        const finalOp = this.fragOpcode;
        this.fragBuffers = [];
        this.fragOpcode = null;
        if (finalOp === 0x1) {
          try {
            const msg = JSON.parse(full.toString('utf8'));
            for (const fn of this.listeners.message) fn(msg);
          } catch {
            // ignore
          }
        }
      }
    }
  }

  _cleanup() {
    if (this.closed) return;
    this.closed = true;
    for (const fn of this.listeners.close) fn();
  }
}

export function upgradeToWebSocket(req, socket) {
  const upgrade = (req.headers.upgrade || '').toLowerCase();
  const key = req.headers['sec-websocket-key'];
  if (upgrade !== 'websocket' || !key) {
    socket.destroy();
    return null;
  }

  const accept = crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');

  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '',
      '',
    ].join('\r\n')
  );

  return new WSClient(socket);
}
