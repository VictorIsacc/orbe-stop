import http from 'node:http';
import { networkInterfaces } from 'node:os';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, resolve, extname } from 'node:path';
import { createRooms } from '../public/rooms.js';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
const prefix = '/orbe-stop/';
const files = new Set(['index.html', 'style.css', 'app.js', 'game.js', 'rooms.js', 'transport.js',
  'online-ui.js', 'cloud.js', 'firebase-config.js', 'sounds.js', 'lan-invite.js',
  'qr.js', 'words.js', 'manifest.webmanifest', 'sw.js', 'assets/logo.svg', 'assets/icon-192.png', 'assets/icon-512.png',
  'assets/icon-maskable.png', 'assets/apple-touch.png', 'assets/share.png', 'assets/orbe-symbol.webp', 'assets/orbe-seal.webp', 'assets/orbe-wordmark.webp',
  'assets/stop.wav', 'assets/siguiente-ronda.wav']);
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.wav': 'audio/wav' };

export const privateAddress = ip => /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(ip || '');
export function lanUrls(port) {
  return [...new Set(Object.values(networkInterfaces()).flat().filter(address =>
    address.family === 'IPv4' && !address.internal && privateAddress(address.address))
    .map(address => 'http://' + address.address + ':' + port + prefix))];
}

export async function makeServer({ directory = dataDir, clock, choose, network = lanUrls } = {}) {
  let pending = Promise.resolve();
  let initial = [];
  if (directory) {
    await mkdir(directory, { recursive: true });
    try { initial = JSON.parse(await readFile(join(directory, 'rooms.json'), 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const rooms = createRooms({ initial, clock, choose, save(state) {
    if (!directory) return;
    const snapshot = JSON.stringify(state);
    pending = pending.catch(() => {}).then(async () => {
      await writeFile(join(directory, 'rooms.tmp'), snapshot, { mode: 0o600 });
      await rename(join(directory, 'rooms.tmp'), join(directory, 'rooms.json'));
    });
    pending.catch(error => console.error('Error al guardar las salas:', error.message));
  } });
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' https://orbe-stop-default-rtdb.europe-west1.firebasedatabase.app https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('Cache-Control', 'no-store');
    const json = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    };
    try {
      if (!privateAddress(req.socket.remoteAddress)) return json(403, { error: 'Servidor reservado a la red privada.' });
      const hosts = new Set(['localhost', '127.0.0.1', ...network(server.address().port).map(url => new URL(url).hostname)]);
      const host = new URL('http://' + req.headers.host);
      if (!hosts.has(host.hostname) || Number(host.port || 80) !== server.address().port) return json(403, { error: 'Usa una dirección del servidor local.' });
      if (req.headers.origin && req.headers.origin !== host.origin) return json(403, { error: 'Origen no permitido.' });
      const url = new URL(req.url, host);
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(302, { Location: prefix }); return res.end();
      }
      if (req.method === 'GET' && url.pathname === prefix + 'api/info') return json(200, { urls: network(server.address().port) });
      if (req.method === 'POST' && url.pathname === prefix + 'api/room') {
        if (!req.headers['content-type']?.startsWith('application/json')) return json(415, { error: 'Formato de solicitud incorrecto.' });
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (Buffer.byteLength(body) > 16000) return json(413, { error: 'Solicitud demasiado grande.' });
        }
        let input;
        try { input = JSON.parse(body); } catch { return json(400, { error: 'Solicitud incorrecta.' }); }
        const data = rooms.perform(input, req.headers.authorization?.replace(/^Bearer /, ''));
        if (input.action !== 'state') await pending;
        return json(200, data);
      }
      const file = url.pathname === prefix ? 'index.html' : url.pathname.slice(prefix.length);
      if (req.method !== 'GET' || !url.pathname.startsWith(prefix) || !files.has(file)) return json(404, { error: 'Página no encontrada.' });
      const content = await readFile(join(publicDir, file));
      const type = types[extname(file)];
      res.writeHead(200, { 'Content-Type': type.startsWith('image/') ? type : type + '; charset=utf-8' });
      res.end(content);
    } catch (error) {
      if (!error.status) console.error(error);
      if (!res.headersSent) json(error.status || 500, { error: error.status ? error.message : 'El servidor no pudo completar la operación.' });
      else res.end();
    }
  });
  const ticker = setInterval(rooms.tick, 400);
  ticker.unref();
  server.on('close', () => clearInterval(ticker));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.ORBE_STOP_PORT || '8787');
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('ORBE_STOP_PORT debe estar entre 1024 y 65535.');
  const server = await makeServer();
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? 'El puerto ya está en uso. Cierra la otra instancia o configura ORBE_STOP_PORT.' : error.message);
    process.exitCode = 1;
  });
  server.listen(port, '0.0.0.0', () => {
    console.log('STOP — By Orbe Technology');
    console.log('En este PC: http://localhost:' + port + prefix);
    for (const url of lanUrls(port)) console.log('En la misma wifi: ' + url);
    console.log('Mantén esta ventana abierta mientras se juega.');
  });
}
