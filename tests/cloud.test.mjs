import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createCloud, inviteCode, inviteMessage, whatsappURL } from '../public/cloud.js';
import { rules } from '../tools/firebase-rules.mjs';

test('cada ronda posterior espera una confirmación nueva de todos los invitados', async () => {
  const code = 'a'.repeat(32);
  const now = Date.now();
  const scheduled = [];
  let readiness;
  const cloud = createCloud({
    config: { apiKey: 'fixture', projectId: 'demo-test', databaseURL: 'https://db.example.test' },
    storage: { getItem: () => JSON.stringify({ uid: 'host', token: 'test-token', expires: now + 120000 }) },
    time: () => now,
    http: async (target, options) => {
      const { pathname } = new URL(target);
      if (pathname.endsWith('/members.json')) return Response.json({ host: { name: 'Víctor' },
        ana: { name: 'Ana', ready: true }, pablo: { name: 'Pablo', ready: true } });
      if (pathname.includes('/coordination/readiness/')) return Response.json(readiness[pathname.split('/').at(-1)]);
      if (pathname.endsWith('/timedRounds.json')) return Response.json(null);
      assert.notEqual(options.method, 'GET');
      scheduled.push(pathname);
      return Response.json(null);
    }
  });
  const data = { letter: 'G', seconds: 30, until: now + 60000 };
  for (const [current, mode] of [['01', 'live'], ['02', 'deferred']]) {
    const key = current === '01' ? '02.json' : '03.json';
    const state = { code, uid: 'host', current, published: true, canCoordinate: true,
      meta: { host: 'host', mode, expiresAt: now + 86400000 } };
    readiness = { [key]: null };
    const count = scheduled.length;
    await assert.rejects(cloud.schedule(state, data), /Ana, Pablo/);
    readiness[key] = { ana: true, pablo: false };
    await assert.rejects(cloud.schedule(state, data), /Pablo/);
    assert.equal(scheduled.length, count);
    readiness[key].pablo = true;
    await cloud.schedule(state, data);
    assert.equal(scheduled.length, count + 1);
  }
});

test('la versión publicable de reglas coincide con el esquema del cliente', async () => {
  const generated = JSON.parse(await readFile(new URL('../database.rules.json', import.meta.url), 'utf8'));
  assert.deepEqual(generated, rules);
  const namespace = generated.rules.stopV1;
  assert.equal(generated.rules['.read'], false);
  assert.equal(generated.rules['.write'], false);
  const room = namespace.rooms.$room;
  assert.match(room.inputs.$round['.read'], /host.*now >= .*ends/);
  assert.match(room.inputs.$round.$uid['.write'], /\$uid == auth\.uid.*now < .*ends.*final/);
  assert.match(room.stops.$round['.write'], /newData\.parent\(\)\.parent\(\).*values\/20/);
  assert.match(room.results.$round['.write'], /host.*!data\.exists\(\)/);
  assert.match(namespace.leagues.$league.matches.$room.$round['.write'], /owner.*results/);
});

test('el enlace de WhatsApp abre la PWA incluso cuando se comparte desde el APK o localhost', () => {
  const code = 'a'.repeat(32);
  const invite = inviteMessage(code, 'en-linea', 'https://example.test/orbe-stop/?otra=1#nada');
  assert.equal(invite.split('\n')[0], '¿Jugamos a STOP?');
  assert.equal(inviteCode(invite.split('\n')[1]), code);
  assert.equal(inviteCode('https://example.test/orbe-stop/?liga=' + code, 'liga'), code);
  assert.match(inviteMessage(code, 'liga', 'https://example.test/orbe-stop/'), /^¿Te unes a mi liga de STOP\?/);
  const fromApk = inviteMessage(code, 'en-linea', 'http://127.0.0.1:8787/orbe-stop/?online=1');
  assert.equal(fromApk, '¿Jugamos a STOP?\nhttps://victorisacc.github.io/orbe-stop/?en-linea=' + code + '\nOrbe Technology Company · By Vigabar');
  const leagueFromApk = inviteMessage(code, 'liga', 'http://localhost:8787/orbe-stop/');
  assert.equal(inviteCode(leagueFromApk.split('\n')[1], 'liga'), code);
  assert.equal(new URL(whatsappURL(invite)).searchParams.get('text'), invite);
});

test('REST crea una sala, reutiliza identidad y envía STOP con la entrega en una sola escritura', async () => {
  const requests = [];
  const storage = new Map();
  const persisted = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  const time = () => Date.UTC(2026, 11, 9);
  const cloud = createCloud({ config: { apiKey: 'fixture', projectId: 'demo-test', databaseURL: 'https://db.example.test' },
    storage: persisted, time, http: async (target, options) => {
      const url = new URL(target);
      requests.push({ url, options });
      if (url.pathname.endsWith('accounts:signUp')) return Response.json({ localId: 'jugador', idToken: 'token', refreshToken: 'refresh', expiresIn: '3600' });
      if (url.pathname.endsWith('/resultReview.json')) return Response.json(null);
      return new Response(null, { status: 204 });
    } });
  const code = await cloud.createRoom({ name: 'Víctor', title: 'STOP', categories: ['Ciudad'] });
  const creation = JSON.parse(requests[2].options.body);
  assert.deepEqual(creation['members/jugador'], { name: 'Víctor', joinedAt: { '.sv': 'timestamp' }, ready: true });
  assert.equal(requests[2].url.searchParams.get('auth'), 'token');
  assert.equal(code.length, 32);
  const state = { code, uid: 'jugador', current: '01', meta: creation.meta, own: { revision: 3 } };
  await assert.rejects(cloud.submit(state, [' '], { stop: true }), /Completa/);
  await cloud.submit(state, ['Granada'], { stop: true });
  assert.equal(requests.length, 4);
  assert.equal(requests[3].options.method, 'PATCH');
  assert.deepEqual(JSON.parse(requests[3].options.body), {
    'inputs/01/jugador': { values: ['Granada'], final: true, revision: 4 }, 'stops/01': 'jugador'
  });
});

test('avisa de rondas en directo al recibir eventos de Firebase, incluso divididos en varios paquetes', async () => {
  const code = 'a'.repeat(32);
  const controller = new AbortController();
  const chunks = [
    'event: put\r\ndata: {"path":"/","data":null}\r\n\r',
    '\nevent: keep-alive\ndata: null\n\neve',
    'nt: patch\ndata: {"path":"/","data":{"01":{}}}\n\n',
    'event: auth_revoked\ndata: "expired"\n\nevent: put\ndata: {}\n\n'
  ];
  const cloud = createCloud({
    config: { apiKey: 'fixture', projectId: 'demo-test', databaseURL: 'https://db.example.test' },
    storage: { getItem: () => JSON.stringify({ uid: 'test', token: 'test-token', expires: Date.now() + 120000 }) },
    http: async (target, options) => {
      assert.equal(target.pathname, '/stopV1/rooms/' + code + '/rounds.json');
      assert.equal(target.searchParams.get('auth'), 'test-token');
      assert.equal(options.headers.Accept, 'text/event-stream');
      return new Response(new ReadableStream({
        start(stream) {
          for (const chunk of chunks) stream.enqueue(new TextEncoder().encode(chunk));
          stream.close();
        }
      }), { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
    }
  });
  let notifications = 0;
  await cloud.watchRounds(code, () => { notifications++; }, controller.signal);
  assert.equal(notifications, 2);
});

test('solo el anfitrión rectifica en la ruta de la ronda publicada y rechaza una versión anterior', async () => {
  const code = 'a'.repeat(32);
  const time = Date.now();
  const changes = [];
  let revision = 0;
  const cloud = createCloud({
    config: { apiKey: 'fixture', projectId: 'demo-test', databaseURL: 'https://db.example.test' },
    storage: { getItem: () => JSON.stringify({ uid: 'host', token: 'test-token', expires: time + 120000 }) },
    http: async (target, options) => {
      if (target.pathname.endsWith('/resultReview.json')) return Response.json(null);
      assert.equal(target.pathname, '/stopV1/rooms/' + code + '/results/01.json');
      if (options.method !== 'PATCH') return Response.json({ revision });
      const body = JSON.parse(options.body);
      if (body.revision !== revision + 1) return Response.json({ error: 'Permission denied' }, { status: 403 });
      changes.push(body);
      revision = body.revision;
      return new Response(null, { status: 204 });
    }
  });
  const meta = { host: 'host', categories: ['Ciudad'], unique: 10, duplicate: 5, invalid: 0 };
  const state = { code, uid: 'host', current: '02', meta };
  const result = { id: '01', number: 1, revision: 0, letter: 'G', categories: meta.categories, rows: [
    { id: 'host', name: 'Anfitrión', cells: [{ original: 'Granada', value: 'Granada', valid: true }] }
  ] };
  const edit = { value: 'Granada', valid: false, reason: 'Prueba' };
  await assert.rejects(cloud.revise({ ...state, uid: 'guest' }, result, 'host', 0, edit), /Solo el anfitrión/);
  await cloud.revise(state, result, 'host', 0, edit);
  const updated = JSON.parse(changes[0].payload);
  assert.equal(updated.id, '01');
  assert.equal(updated.rows[0].cells[0].original, 'Granada');
  assert.equal(updated.rows[0].total, 0);
  await assert.rejects(cloud.revise(state, result, 'host', 0, edit), /Los resultados han cambiado/);
});

test('el borrado online de una sala enlazada actualiza la liga en la misma operación', async () => {
  const code = 'a'.repeat(32), league = 'b'.repeat(32);
  const writes = [];
  const cloud = createCloud({
    config: { apiKey: 'fixture', projectId: 'demo-test', databaseURL: 'https://db.example.test' },
    storage: { getItem: () => JSON.stringify({ uid: 'host', token: 'test-token', expires: Date.now() + 120000 }) },
    http: async (target, options) => {
      if (!options.method) {
        assert.equal(target.pathname, '/stopV1/leagues/' + league + '/matches/' + code + '.json');
        return Response.json({ '01': true });
      }
      writes.push({ path: target.pathname, method: options.method, value: JSON.parse(options.body) });
      return new Response(null, { status: 204 });
    }
  });
  const room = { code, uid: 'host', management: true, meta: { host: 'host', league } };
  await assert.rejects(cloud.deleteRoom({ ...room, uid: 'guest' }), /Solo el anfitrión/);
  await cloud.deleteRoom(room);
  assert.deepEqual(writes, [{ path: '/stopV1.json', method: 'PATCH',
    value: { ['rooms/' + code]: null, ['leagues/' + league + '/matches/' + code]: null } }]);
});
