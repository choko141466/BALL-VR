// Static file server + WebSocket game server. No npm dependencies.
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Room, MODES } from './public/js/room.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const DIR = path.dirname(ROOT);
const TYPES = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css', '.png':'image/png',
  '.json':'application/json', '.webmanifest':'application/manifest+json' };

export function createServer({ tls } = {}) {
  const rooms = new Map();
  const sockets = new Map();
  let nextId = 1;

  const serve = (req, res) => {
    let url;
    try { url = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400).end(); return; }
    const file = path.join(ROOT, url === '/' ? 'index.html' : url);
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(data);
    });
  };
  const server = tls ? https.createServer(tls, serve) : http.createServer(serve);

  const send = (id, msg) => { const s = sockets.get(id); if (s) s.sendText(JSON.stringify(msg)); };
  const newCode = () => {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let c; do c = Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join(''); while (rooms.has(c));
    return c;
  };

  function leave(sock) {
    const room = sock.room;
    if (!room) return;
    room.leave(sock.id);
    sock.room = null;
    if (!room.players.size) rooms.delete(room.code);
  }

  function join(sock, m) {
    const mode = MODES.includes(m.mode) ? m.mode : 'casual';
    let room;
    if (m.kind === 'code') {
      room = rooms.get(String(m.code || '').toUpperCase());
      if (!room) return send(sock.id, { t: 'error', text: 'No room with that code' });
      if (room === sock.room) return;
      if (room.players.size >= room.settings.maxPlayers) return send(sock.id, { t: 'error', text: 'Room is full' });
      if (room.settings.locked) return send(sock.id, { t: 'error', text: 'Room is locked' });
    } else if (m.kind === 'public') {
      room = [...rooms.values()].find(r => r !== sock.room && !r.isPrivate && r.mode === mode && r.players.size < r.settings.maxPlayers);
      if (!room && sock.room && !sock.room.isPrivate && sock.room.mode === mode) return;
    }
    leave(sock);
    if (!room) {
      if (rooms.size >= 500) return send(sock.id, { t: 'error', text: 'Server is busy' });
      room = new Room({ code: newCode(), isPrivate: m.kind === 'create', mode, send });
      rooms.set(room.code, room);
    }
    sock.room = room;
    const err = room.join(sock.id, m.name);
    if (err) { sock.room = null; send(sock.id, { t: 'error', text: err }); }
  }

  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) return socket.destroy();
    const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.setNoDelay(true);
    socket.setTimeout(30000);               // sleeping headsets must not linger as ghosts

    const sock = { id: nextId++, room: null, tokens: 120 };
    let buf = Buffer.alloc(0);
    const frame = (op, data) => {
      const n = data.length;
      const head = n < 126 ? Buffer.from([0x80 | op, n])
        : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255])
        : (() => { const h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); return h; })();
      if (!socket.destroyed) socket.write(Buffer.concat([head, data]));
    };
    sock.sendText = s => { if (socket.writableLength < 1 << 20) frame(1, Buffer.from(s)); };
    sockets.set(sock.id, sock);

    const close = () => { if (!sockets.delete(sock.id)) return; leave(sock); socket.destroy(); };
    socket.on('error', close);
    socket.on('timeout', close);
    socket.on('close', close);
    socket.on('end', close);
    socket.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 2) {
        const fin = buf[0] & 0x80, op = buf[0] & 0x0f, masked = buf[1] & 0x80;
        let n = buf[1] & 0x7f, off = 2;
        if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); off = 4; }
        else if (n === 127) return close();
        if (!masked || !fin || n > 8192) return close();
        if (buf.length < off + 4 + n) return;
        const mask = buf.subarray(off, off + 4);
        const data = Buffer.from(buf.subarray(off + 4, off + 4 + n));
        for (let i = 0; i < n; i++) data[i] ^= mask[i & 3];
        buf = buf.subarray(off + 4 + n);
        if (op === 8) return close();
        if (op === 9) { frame(10, data); continue; }
        if (op !== 1) continue;
        if (--sock.tokens < 0) continue;                       // flood protection
        let m; try { m = JSON.parse(data.toString()); } catch { continue; }
        if (!m || typeof m !== 'object') continue;
        if (m.t === 'join') join(sock, m);
        else if (m.t === 'leave') leave(sock);
        else sock.room?.handle(sock.id, m);
      }
    });
    send(sock.id, { t: 'hello', id: sock.id });
  });

  // 20 Hz position snapshots + game-mode clocks
  const timer = setInterval(() => {
    for (const s of sockets.values()) s.tokens = Math.min(120, s.tokens + 4);
    for (const room of rooms.values()) {
      room.tick(0.05);
      const states = [...room.players.values()].filter(p => p.state).map(p => [p.id, p.state]);
      if (states.length) room.broadcast({ t: 'snap', states });
    }
  }, 50);
  server.on('close', () => clearInterval(timer));
  return { server, rooms };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const key = path.join(DIR, 'key.pem'), cert = path.join(DIR, 'cert.pem');
  const tls = fs.existsSync(key) && fs.existsSync(cert) ? { key: fs.readFileSync(key), cert: fs.readFileSync(cert) } : null;
  const port = Number(process.env.PORT) || 8080;
  createServer({ tls }).server.listen(port, '0.0.0.0', () => {
    const scheme = tls ? 'https' : 'http';
    console.log(`BALL VR running:\n  ${scheme}://localhost:${port}`);
    for (const list of Object.values(os.networkInterfaces()))
      for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log(`  ${scheme}://${a.address}:${port}`);
    if (!tls) console.log('Note: a headset needs HTTPS (or adb reverse). See README.md.');
  });
}
