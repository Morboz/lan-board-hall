import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getLanAddresses, upgradeToWebSocket } from './ws-core.js';
import { createCheckersHandler } from './handlers/checkers.js';
import { createGomokuHandler } from './handlers/gomoku.js';
import { createBlokusHandler } from './handlers/blokus.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

const DIRS = {
  portal: path.join(__dirname, 'public'),
  checkersPublic: path.join(__dirname, 'games', 'checkers', 'public'),
  checkersShared: path.join(__dirname, 'games', 'checkers', 'shared'),
  gomokuPublic: path.join(__dirname, 'games', 'gomoku', 'public'),
  gomokuShared: path.join(__dirname, 'games', 'gomoku', 'shared'),
  blokusPublic: path.join(__dirname, 'games', 'blokus', 'public'),
  blokusShared: path.join(__dirname, 'games', 'blokus', 'shared'),
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// Portal WebSocket listeners for real-time cross-game active room counts
const portalClients = new Set();

function getAllActiveRooms() {
  return [
    ...checkers.getPublicRoomList(),
    ...gomoku.getPublicRoomList(),
    ...blokus.getPublicRoomList(),
  ].sort((a, b) => b.createdAt - a.createdAt);
}

function broadcastPortalUpdate() {
  const payload = {
    type: 'portal_rooms',
    rooms: getAllActiveRooms(),
  };
  for (const c of portalClients) c.sendJSON(payload);
}

const checkers = createCheckersHandler(broadcastPortalUpdate);
const gomoku = createGomokuHandler(broadcastPortalUpdate);
const blokus = createBlokusHandler(broadcastPortalUpdate);

function serveFile(res, baseDir, relPath) {
  const cleanRel = relPath === '' || relPath === '/' ? 'index.html' : relPath.replace(/^\/+/, '');
  const safeRel = path.normalize(cleanRel).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.join(baseDir, safeRel);
  if (!fullPath.startsWith(baseDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  });
}

function sendLanInfo(res) {
  const addrs = getLanAddresses();
  const urls = addrs.map((a) => ({
    name: a.name,
    ip: a.address,
    url: `http://${a.address}:${PORT}`,
  }));
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify({ port: PORT, urls, rooms: getAllActiveRooms() }));
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(reqUrl.pathname);

  // Redirect bare game roots without trailing slash so relative imports resolve cleanly
  if (pathname === '/checkers' || pathname === '/gomoku' || pathname === '/blokus') {
    res.writeHead(301, { Location: `${pathname}/${reqUrl.search}` });
    res.end();
    return;
  }

  // Unified & per-game LAN info endpoint
  if (
    pathname === '/api/info' ||
    pathname === '/checkers/api/info' ||
    pathname === '/gomoku/api/info' ||
    pathname === '/blokus/api/info'
  ) {
    sendLanInfo(res);
    return;
  }

  // Reuse qrcode.js on portal
  if (pathname === '/js/qrcode.js') {
    serveFile(res, path.join(DIRS.blokusPublic, 'js'), 'qrcode.js');
    return;
  }

  // Mount 1: Chinese Checkers (/checkers/)
  if (pathname.startsWith('/checkers/')) {
    const sub = pathname.slice('/checkers'.length);
    if (sub.startsWith('/shared/')) {
      serveFile(res, DIRS.checkersShared, sub.slice('/shared'.length));
    } else {
      serveFile(res, DIRS.checkersPublic, sub);
    }
    return;
  }

  // Mount 2: Gomoku & Renju (/gomoku/)
  if (pathname.startsWith('/gomoku/')) {
    const sub = pathname.slice('/gomoku'.length);
    if (sub.startsWith('/shared/')) {
      serveFile(res, DIRS.gomokuShared, sub.slice('/shared'.length));
    } else {
      serveFile(res, DIRS.gomokuPublic, sub);
    }
    return;
  }

  // Mount 3: Official Blokus (/blokus/)
  if (pathname.startsWith('/blokus/')) {
    const sub = pathname.slice('/blokus'.length);
    if (sub.startsWith('/shared/')) {
      serveFile(res, DIRS.blokusShared, sub.slice('/shared'.length));
    } else {
      serveFile(res, DIRS.blokusPublic, sub);
    }
    return;
  }

  // Unified Portal (/)
  serveFile(res, DIRS.portal, pathname);
});

server.on('upgrade', (req, socket) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = reqUrl.pathname;

  const client = upgradeToWebSocket(req, socket);
  if (!client) return;

  if (pathname === '/checkers/ws') {
    checkers.attachClient(client);
  } else if (pathname === '/gomoku/ws') {
    gomoku.attachClient(client);
  } else if (pathname === '/blokus/ws') {
    blokus.attachClient(client);
  } else if (pathname === '/ws/portal') {
    portalClients.add(client);
    client.on('close', () => portalClients.delete(client));
    client.sendJSON({ type: 'portal_rooms', rooms: getAllActiveRooms() });
  } else {
    client.close();
  }
});

// Unified heartbeat every 25s
setInterval(() => {
  checkers.heartbeat();
  gomoku.heartbeat();
  blokus.heartbeat();
  for (const c of portalClients) {
    if (!c.alive) c.close();
    else { c.alive = false; c.ping(); }
  }
}, 25000);

server.listen(PORT, '0.0.0.0', () => {
  const addrs = getLanAddresses();
  console.log('\n==========================================================');
  console.log('  雅集棋馆 · 局域网三合一精品棋室 (Unified Board Game Hall)');
  console.log('==========================================================');
  console.log(`  本机入口:   http://localhost:${PORT}`);
  if (addrs.length > 0) {
    addrs.forEach((a, idx) => {
      const tag = idx === 0 ? '局域网推荐' : '其他网卡  ';
      console.log(`  ${tag}: http://${a.address}:${PORT}  (${a.name})`);
    });
  }
  console.log('  --------------------------------------------------------');
  console.log(`  • 琉璃星盘（跳棋）:     /checkers/`);
  console.log(`  • 云子弈星（五子棋）:   /gomoku/`);
  console.log(`  • 琉璃角斗士（Blokus）: /blokus/`);
  console.log('==========================================================\n');
});
