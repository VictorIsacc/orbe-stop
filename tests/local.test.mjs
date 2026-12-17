import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { makeServer } from '../server/index.mjs';
import { normalize } from '../public/game.js';
import { localInvitationTarget, localShareLink } from '../public/lan-invite.js';
import { matrix } from '../public/qr.js';

async function boot(options) {
  const server = await makeServer({ directory: null, network: () => [], ...options });
  if (process.env.ORBE_STOP_TEST_TCP === '1') {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return { origin: 'http://127.0.0.1:' + server.address().port, fetch: globalThis.fetch,
      close: () => new Promise(resolve => server.close(resolve)) };
  }
  // Executes the production HTTP handler in environments that disable TCP sockets.
  const origin = 'http://127.0.0.1:8787';
  server.address = () => ({ port: 8787 });
  const request = (url, options = {}) => new Promise(resolve => {
    const target = new URL(url);
    const req = {
      method: options.method || 'GET', url: target.pathname + target.search,
      headers: { host: target.host, ...Object.fromEntries(new Headers(options.headers)) },
      socket: { remoteAddress: '127.0.0.1' },
      async *[Symbol.asyncIterator]() { if (options.body) yield options.body; }
    };
    const headers = new Headers();
    const res = {
      status: 200, headersSent: false,
      setHeader(name, value) { headers.set(name, value); },
      writeHead(status, extra) {
        this.status = status;
        this.headersSent = true;
        for (const [name, value] of Object.entries(extra)) headers.set(name, value);
      },
      end(body) { resolve(new Response(body, { status: this.status, headers })); }
    };
    server.emit('request', req, res);
  });
  return { origin, fetch: request, close: async () => { server.emit('close'); } };
}
function requester({ origin, fetch }, code, token) {
  return async (action, data = {}, status = 200) => {
    const result = await fetch(origin + '/orbe-stop/api/room', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: JSON.stringify({ action, code, ...data })
    });
    const body = await result.json();
    assert.equal(result.status, status, JSON.stringify(body));
    return body;
  };
}

test('normaliza mayúsculas, tildes y espacios preservando la ñ', () => {
  assert.equal(normalize('  PÍÑA   Madurá '), 'piña madura');
  assert.notEqual(normalize('caña'), normalize('cana'));
});
test('genera una matriz QR que admite enlaces locales e ignora textos demasiado largos', () => {
  const grid = matrix('http://192.168.1.12:8787/orbe-stop/?sala=0123456789');
  assert.equal(grid.length, 37);
  assert(grid.every(row => row.length === 37 && row.every(cell => cell === 0 || cell === 1)));
  assert.equal(matrix('a'.repeat(107)), null);
});

test('la invitación de WhatsApp conserva la sala local y rechaza destinos ajenos', () => {
  const direct = new URL('http://192.168.1.34:8787/orbe-stop/?sala=0123456789');
  const shared = new URL(localShareLink(direct));
  assert.equal(shared.origin, 'https://victorisacc.github.io');
  assert.equal(shared.search, '');
  assert.equal(localInvitationTarget(shared.hash), direct.href);
  assert.equal(localShareLink(new URL('http://172.31.0.2/orbe-stop/?sala=ABCDEF1234')),
    'https://victorisacc.github.io/orbe-stop/#wifi=172.31.0.2:80/ABCDEF1234');
  for (const fragment of ['#wifi=8.8.8.8:8787/0123456789', '#wifi=127.0.0.1:8787/0123456789',
    '#wifi=192.168.1.34:65536/0123456789', '#wifi=192.168.1.256:8787/0123456789',
    '#wifi=192.168.1.34:8787/../../otro', '#wifi=192.168.1.34:8787/0123456789&url=https://example.com']) {
    assert.equal(localInvitationTarget(fragment), null);
  }
  assert.equal(localShareLink(new URL('https://victorisacc.github.io/orbe-stop/?sala=0123456789')), null);
});

test('el anfitrión puede volver a sortear antes de empezar y eliminar una sola sala', async t => {
  let now = 100000;
  const server = await boot({ clock: () => now, choose: () => 0 });
  t.after(server.close);
  const open = requester(server);
  const creation = await open('create', { name: 'Anfitrión', config: { letters: 'AB', rounds: 1 } });
  const another = await open('create', { name: 'Otra sala' });
  const { code } = creation.state;
  const { token } = await requester(server, code)('join', { name: 'Invitado' });
  const host = requester(server, code, creation.token);
  const guest = requester(server, code, token);
  await guest('ready', { ready: true });
  const first = (await host('start')).state.round;
  assert.equal(first.starts - now, 10000);
  await guest('reroll', { round: first.id }, 403);
  now += 9000;
  const second = (await host('reroll', { round: first.id })).state.round;
  assert.equal(second.letter, 'B');
  assert.equal(second.starts, first.starts);
  assert.equal(second.deadline, first.deadline);
  assert.equal((await guest('state')).state.round.letter, 'B');
  now = second.starts;
  await host('reroll', { round: first.id }, 409);
  await guest('delete', {}, 403);
  assert.equal((await host('delete')).deleted, true);
  await guest('state', {}, 404);
  assert.equal((await requester(server, another.state.code, another.token)('state')).state.code, another.state.code);
});

test('rectificar una ronda estratégica cambia la penalización sin alterar el turno actual', async t => {
  let now = 100000;
  const server = await boot({ clock: () => now, choose: () => 0 });
  t.after(server.close);
  const { state, token } = await requester(server)('create', { name: 'Víctor',
    config: { scoring: 'strategic', categories: ['Ciudad', 'Animal'], letters: 'GP', rounds: 2 } });
  const host = requester(server, state.code, token);
  const players = await Promise.all(['Ana', 'Pablo'].map(name => requester(server, state.code)('join', { name })));
  const [ana, pablo] = players.map(player => requester(server, state.code, player.token));
  await Promise.all([ana('ready', { ready: true }), pablo('ready', { ready: true })]);
  const first = (await host('start')).state.round;
  now = first.starts;
  await ana('submit', { round: first.id, revision: 1, values: ['Granada', 'Gato'] });
  await pablo('submit', { round: first.id, revision: 1, values: ['Guadix', 'Gorila'] });
  const stopped = await host('stop', { round: first.id, revision: 1, values: ['Granada', 'Perro'] });
  assert.equal(stopped.state.round.stoppedBy, state.me.id);
  assert.deepEqual(stopped.state.review.map(row => row.total), [0, 30, 30]);
  await host('publish', { round: first.id });
  await Promise.all([ana('ready', { ready: true }), pablo('ready', { ready: true })]);
  const second = (await host('next')).state.round;
  now = second.starts;
  await host('draft', { round: second.id, revision: 1, values: ['Pamplona', ''] });
  const edit = { round: first.id, revision: 0, player: state.me.id, index: 1, value: 'Perro', valid: true };
  await ana('revise-result', edit, 403);
  const revised = (await host('revise-result', edit)).state;
  assert.equal(revised.phase, 'round');
  assert.equal(revised.round.id, second.id);
  assert.equal(revised.round.deadline, second.deadline);
  assert.deepEqual(revised.own.values, ['Pamplona', '']);
  assert.deepEqual(revised.results[0].rows.map(row => row.total), [15, 15, 30]);
  await host('revise-result', edit, 409);
  const guest = (await ana('state')).state;
  assert.equal(guest.results.length, 1);
  assert.equal(guest.results[0].revision, 1);
  assert.deepEqual(guest.ranking.map(row => row.total), [30, 15, 15]);
  assert.equal(guest.results[0].rows[0].cells[1].original, 'Perro');
  now = second.deadline;
  const finished = await host('publish', { round: second.id });
  assert.equal(finished.state.results[1].rows[0].total, 30);
});

test('partida local con tres clientes, reconexión, STOP, caducidad y puntuación acumulada', async t => {
  let now = 100000;
  const server = await boot({ clock: () => now, choose: () => 0 });
  t.after(server.close);
  const anonymous = requester(server);
  const creation = await anonymous('create', { name: 'Víctor', config: { categories: ['Ciudad', 'Animal', 'Fruta'], rounds: 2, seconds: 10, letters: 'GP' } });
  const code = creation.state.code;
  const host = requester(server, code, creation.token);
  const join = requester(server, code);
  const guests = await Promise.all([join('join', { name: 'Ana' }), join('join', { name: 'Pablo' })]);
  const [ana, pablo] = guests.map(guest => requester(server, code, guest.token));
  await join('state', {}, 403);
  await join('join', { name: 'ÁNA' }, 400);
  await ana('start', {}, 403);
  await host('start', {}, 400);
  await Promise.all([ana('ready', { ready: true }), pablo('ready', { ready: true })]);
  const first = (await host('start')).state.round;
  await ana('draft', { round: first.id, revision: 1, values: ['Granada'] }, 409);
  now = first.starts;
  await Promise.all([
    host('draft', { round: first.id, revision: 2, values: ['Granada', 'Gato', 'Guayaba'] }),
    ana('draft', { round: first.id, revision: 3, values: ['  GRANÁDA  ', 'Gorila', 'Manzana'] }),
    pablo('draft', { round: first.id, revision: 1, values: ['Gijón', 'Gato'] })
  ]);
  await ana('draft', { round: first.id, revision: 2, values: ['Girona'] });
  const comeback = await requester(server, code, guests[0].token)('state');
  assert.deepEqual(comeback.state.own.values, ['GRANÁDA', 'Gorila', 'Manzana']);
  assert.equal(comeback.state.members.length, 3);
  assert.equal(comeback.state.review, null);
  assert(!JSON.stringify(comeback).includes('Guayaba'));
  await pablo('stop', { round: first.id, revision: 2, values: ['Gijón', 'Gato'] }, 400);
  await host('stop', { round: first.id, revision: 3, values: ['Granada', 'Gato', 'Guayaba'] });
  await pablo('draft', { round: first.id, revision: 2, values: ['Girona'] }, 409);
  assert.equal((await pablo('state')).state.review, null);
  await ana('publish', { round: first.id }, 409);
  const reviewed = (await host('state')).state.review;
  assert.deepEqual(reviewed.map(row => row.total), [20, 15, 15]);
  assert.match(reviewed[1].cells[2].reason, /letra/);
  const invalid = await host('edit', { round: first.id, player: guests[1].state.me.id, index: 1, value: 'Gato', valid: false, reason: 'Ejemplo de moderación' });
  assert.equal(invalid.state.review[0].cells[1].points, 10);
  assert.equal(invalid.state.review[2].cells[1].points, 0);
  const published = await host('publish', { round: first.id });
  assert.deepEqual(published.state.ranking.map(row => row.total), [25, 15, 10]);
  await host('publish', { round: first.id }, 409);
  assert.equal((await ana('state')).state.results.length, 1);
  assert.match((await host('next', {}, 409)).error, /Estoy preparado/);
  await host('room-alert');
  await ana('ready', { ready: true });
  await ana('room-alert');
  assert.match((await host('next', {}, 409)).error, /Estoy preparado/);
  await pablo('ready', { ready: true });
  const second = (await host('next')).state.round;
  assert.equal(second.letter, 'P');
  now = second.starts;
  await ana('draft', { round: second.id, revision: 4, values: ['París', 'Perro', 'Pera'] });
  await host('submit', { round: second.id, revision: 5, values: ['Pamplona', 'Pato'] });
  await host('draft', { round: second.id, revision: 6, values: ['París'] });
  assert.equal((await host('state')).state.own.values[0], 'Pamplona');
  now = second.deadline;
  await ana('submit', { round: second.id, revision: 5, values: ['Pamplona'] }, 409);
  const final = await host('publish', { round: second.id });
  assert.equal(final.state.phase, 'finished');
  assert.deepEqual(final.state.ranking.map(row => [row.total, row.place]), [[45, 1], [45, 1], [10, 3]]);
  assert.equal(final.state.canTiebreak, true);
  await host('next', {}, 409);
  await Promise.all([ana('ready', { ready: true }), pablo('ready', { ready: true })]);
  assert.equal((await host('next')).state.round.number, 3);
});

test('guarda las salas y restaura el mismo anfitrión tras reiniciar', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'orbe-stop-'));
  let server = await boot({ directory });
  try {
    const first = await requester(server)('create', { name: 'Anfitrión' });
    await server.close();
    server = await boot({ directory });
    const recovered = await requester(server, first.state.code, first.token)('state');
    assert.equal(recovered.state.me.host, true);
    assert.equal(recovered.state.me.id, first.state.me.id);
  } finally { await server.close(); await rm(directory, { recursive: true, force: true }); }
});

test('entrega toda la PWA desde localhost y limita el servidor a sus archivos y origen', async t => {
  const { origin, close, fetch } = await boot();
  t.after(close);
  const base = origin + '/orbe-stop/';
  const html = await (await fetch(base)).text();
  assert.match(html, /STOP — Orbe Technology Company · By Vigabar/);
  assert.match(html, /assets\/orbe-symbol\.webp/);
  assert.match(html, /id="home"[^>]*>\s*<img src="\.\/assets\/logo\.svg"/);
  assert.doesNotMatch(html, /(?:src|href)=["']https?:/);
  const manifest = await (await fetch(base + 'manifest.webmanifest')).json();
  for (const published of [base, 'https://victorisacc.github.io/orbe-stop/']) {
    for (const prop of ['id', 'start_url', 'scope']) assert.equal(new URL(manifest[prop], published).href, published);
  }
  const worker = await (await fetch(base + 'sw.js')).text();
  const assetList = worker.split('const shell = [')[1].split('];')[0];
  const assets = [...assetList.matchAll(/'([^']+)'/g)].map(match => match[1]);
  assert(assets.length > 10);
  await Promise.all(assets.map(async asset => {
    const response = await fetch(new URL(asset, base));
    assert.equal(response.status, 200, asset);
    assert((await response.arrayBuffer()).byteLength > 0, asset);
  }));
  assert.equal((await fetch(base + 'server/index.mjs')).status, 404);
  assert.equal((await fetch(base + 'data/rooms.json')).status, 404);
  assert.equal((await fetch(base + 'api/info', { headers: { Origin: 'https://otra-app.example' } })).status, 403);
});

test('corrección manual, singular y plural agrupados y puntos personalizados', async t => {
  let now = 100000;
  const server = await boot({ clock: () => now, choose: () => 0 });
  t.after(server.close);
  const created = await requester(server)('create', { name: 'Anfitrión',
    config: { letters: 'P', rounds: 1, seconds: 10, categories: ['Animal'], correction: 'manual', unique: 8, duplicate: 3 } });
  const guest = await requester(server, created.state.code)('join', { name: 'Invitado' });
  const host = requester(server, created.state.code, created.token);
  const player = requester(server, created.state.code, guest.token);
  await player('ready', { ready: true });
  const round = (await host('start')).state.round;
  now = round.starts;
  await host('draft', { round: round.id, revision: 1, values: ['Perros'] });
  await player('stop', { round: round.id, revision: 1, values: ['Perro'] });
  await host('publish', { round: round.id }, 400);
  const change = { round: round.id, index: 0, group: 'Perro', valid: true };
  await host('edit', { ...change, player: created.state.me.id, value: 'Perros' });
  await host('edit', { ...change, player: guest.state.me.id, value: 'Perro', points: 2 }, 400);
  await host('edit', { ...change, player: guest.state.me.id, value: 'Perro', points: 2, reason: 'Ajuste acordado' });
  const result = await host('publish', { round: round.id });
  assert.deepEqual(result.state.results[0].rows.map(row => [row.total, row.cells[0].status]), [[3, 'duplicate'], [2, 'duplicate']]);
});

test('solicitudes privadas de invitados y rectificación durante otra ronda', async t => {
  let now = 100000;
  const server = await boot({ clock: () => now, choose: () => 0 });
  t.after(server.close);
  const created = await requester(server)('create', { name: 'Anfitrión',
    config: { letters: 'GP', rounds: 2, seconds: 10, categories: ['Ciudad'], early: false } });
  const join = requester(server, created.state.code);
  const ana = await join('join', { name: 'Ana' });
  const pablo = await join('join', { name: 'Pablo' });
  const host = requester(server, created.state.code, created.token);
  const guest = requester(server, created.state.code, ana.token);
  const other = requester(server, created.state.code, pablo.token);
  await guest('ready', { ready: true });
  await other('ready', { ready: true });
  const first = (await host('start')).state.round;
  const challenge = { round: first.id, player: created.state.me.id, index: 0, reason: 'Comprobar la ciudad' };
  await guest('request-review', challenge, 404);
  now = first.starts;
  await host('submit', { round: first.id, revision: 1, values: ['Granada'] });
  await guest('submit', { round: first.id, revision: 1, values: ['Granada'] });
  await other('submit', { round: first.id, revision: 1, values: ['Gijón'] });
  now = first.deadline;
  await host('publish', { round: first.id });
  await host('request-review', challenge, 403);
  const { state: requested } = await guest('request-review', challenge);
  const [request] = requested.requests;
  assert.equal(request.reason, challenge.reason);
  assert.equal(request.status, 'pending');
  await guest('request-review', challenge, 409);
  assert.deepEqual((await other('state')).state.requests, []);
  await guest('reject-review', { request: request.key }, 403);
  await host('next', {}, 409);
  const rejection = (await guest('request-review', { ...challenge, player: ana.state.me.id })).state.requests[1];
  const rejected = (await host('reject-review', { request: rejection.key })).state;
  assert.equal(rejected.requests[1].status, 'rejected');
  assert.equal(rejected.results[0].revision, 0);

  await host('reject-review', { request: request.key });
  await Promise.all([guest('ready', { ready: true }), other('ready', { ready: true })]);
  const second = (await host('next')).state.round;
  now = second.starts;
  await guest('draft', { round: second.id, revision: 1, values: ['París'] });
  const arriving = (await other('request-review', challenge)).state.requests[0];
  const correction = { ...challenge, revision: 0, value: 'Granada', valid: false, request: arriving.key };
  const accepted = (await host('revise-result', correction)).state;
  assert.equal(accepted.requests.find(item => item.key === arriving.key).status, 'accepted');
  assert.equal(accepted.round.id, second.id);
  assert.equal(accepted.phase, 'round');
  assert.deepEqual(accepted.ranking.map(row => row.total), [10, 10, 0]);
  assert.equal(accepted.results.length, 1);
  assert.equal(accepted.results[0].revision, 1);
  const current = (await guest('state')).state;
  assert.deepEqual(current.own.values, ['París']);
  assert.equal(current.requests[0].status, 'rejected');
  assert.equal((await other('state')).state.requests[0].status, 'accepted');
  await host('revise-result', { ...correction, revision: 1 }, 409);
});
