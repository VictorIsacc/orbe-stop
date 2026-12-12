import assert from 'node:assert/strict';
import test from 'node:test';
import { allFinished, attemptDeadline, createCloud } from '../public/cloud.js';
import { displayLetter, score, settings } from '../public/game.js';
import { onlineInterface } from '../public/online-ui.js';

const code = 'a'.repeat(32);
const who = 'host';
const now = Date.UTC(2026, 11, 11, 12);

test('el turno diferido se registra al empezar, oculta la letra antes y conserva la entrega', async () => {
  const prefix = '/stopV1/rooms/' + code;
  const meta = { ...settings({ categories: ['Fruta'] }), host: who, mode: 'deferred', expiresAt: now + 600000 };
  const saved = new Map([
    ['/stopV1/timedRounds', null], [prefix + '/meta', meta], [prefix + '/members', { host: { name: 'Anfitrión', joinedAt: now - 1000 } }],
    [prefix + '/rounds', { '01': { starts: now - 1000, ends: now + 300000, seconds: 60 } }],
    [prefix + '/letters/01', 'P']
  ]);
  const writes = [];
  let letterReads = 0;
  const cloud = createCloud({
    config: { apiKey: 'fixture', projectId: 'demo-test', databaseURL: 'https://db.example.test' },
    storage: { getItem: () => JSON.stringify({ uid: who, token: 'test-token', expires: now + 120000 }) },
    time: () => now,
    http: async (target, options) => {
      const path = target.pathname.replace(/\.json$/, '');
      if (!options.method) {
        if (path.includes('/letters/')) letterReads++;
        return Response.json(saved.get(path) ?? null);
      }
      const body = JSON.parse(options.body);
      writes.push({ path, ...options, body });
      if (path.endsWith('/attempts/01/host')) saved.set(prefix + '/attempts/01', { host: now });
      return new Response(null, { status: 204 });
    }
  });
  let state = await cloud.room(code);
  assert.equal(state.round.letter, undefined);
  assert.equal(letterReads, 0);
  assert.equal(attemptDeadline(state.round, state.attempt), null);
  await cloud.startAttempt(state);
  state = await cloud.room(code);
  assert.equal(state.round.letter, 'P');
  assert.equal(attemptDeadline(state.round, state.attempt), now + 60000);
  assert.equal(allFinished(state, now + 59999), false);
  assert.equal(allFinished(state, now + 60000), true);
  await assert.rejects(cloud.startAttempt(state), /ya ha empezado/);
  await cloud.submit(state, ['Pera'], { final: true });
  assert.deepEqual(writes.at(-1).body, {
    'inputs/01/host': { values: ['Pera'], final: true, revision: 1 },
    'deliveries/01/host': { '.sv': 'timestamp' }
  });
  await assert.rejects(cloud.openReview(state), /jugadores con el turno pendiente/);
  saved.set(prefix + '/deliveries/01', { host: now });
  await cloud.openReview(state);
  assert.equal(writes.at(-1).path, prefix + '/reviewOpened/01');
  assert.deepEqual(writes.at(-1).body, { '.sv': 'timestamp' });
});

test('el extra es opcional y una respuesta incorrecta no lo bloquea', () => {
  const config = settings({ categories: ['Fruta'], soleValidBonus: true, unique: 8 });
  const round = { letter: 'P', players: ['uno', 'dos', 'tres'].map(id => ({ id })), entries: { uno: { values: ['Pera'] } }, edits: {} };
  assert.deepEqual(score(config, round).map(row => row.total), [24, 0, 0]);
  assert.deepEqual(score({ ...config, soleValidBonus: false }, round).map(row => row.total), [8, 0, 0]);
  round.entries.dos = { values: ['Manzana'] };
  assert.deepEqual(score(config, round).map(row => row.total), [24, 0, 0]);
  round.entries.dos = { values: ['Plátano'] };
  assert.deepEqual(score(config, round).map(row => row.total), [8, 8, 0]);
  round.entries.dos = { values: ['Pera'] };
  assert.deepEqual(score(config, round).map(row => row.total), [5, 5, 0]);
  round.entries = { uno: { values: ['Manzana'] } };
  assert.deepEqual(score(config, round).map(row => row.total), [0, 0, 0]);
});

test('una respuesta rechazada pierde los puntos manuales y deja de contar como repetida', () => {
  const config = settings({ categories: ['Ciudad'], invalid: 2 });
  const round = { letter: 'L', players: ['uno', 'dos'].map(id => ({ id })), entries: {
    uno: { values: ['Lugo'] }, dos: { values: ['Lugo'] }
  }, edits: { uno: { 0: { valid: true, points: 15 } } } };
  assert.deepEqual(score(config, round).map(row => row.total), [15, 5]);
  round.edits.uno[0].valid = false;
  assert.deepEqual(score(config, round).map(row => row.total), [0, 10]);
  assert.deepEqual(['I', 'L', 'Ñ'].map(displayLetter), ['I (i latina)', 'L (ele)', 'Ñ']);
});

test('el anfitrión recupera las dos entregas de una ronda anterior al vencer el plazo', async () => {
  const prefix = '/stopV1/rooms/' + code;
  const deadline = now + 60000;
  const inputPath = prefix + '/inputs/01';
  const own = { final: true, values: ['Pera'] };
  const guest = { final: true, values: ['Plátano'] };
  const saved = new Map([
    [prefix + '/meta', { ...settings({ categories: ['Fruta'] }), host: who, mode: 'deferred', expiresAt: now + 600000 }],
    [prefix + '/members', { host: { name: 'Anfitrión', joinedAt: now - 1000 }, guest: { name: 'Invitado', joinedAt: now } }],
    [prefix + '/rounds', { '01': { starts: now - 1000, ends: deadline, letter: 'P' } }],
    [prefix + '/deliveries/01', { host: now }],
    [inputPath + '/host', own], [inputPath, { host: own, guest }]
  ]);
  let time = now;
  let permitted = true;
  const writes = [];
  const reads = [];
  const cloud = createCloud({
    config: { apiKey: 'fixture', projectId: 'demo-test', databaseURL: 'https://db.example.test' },
    storage: { getItem: () => JSON.stringify({ uid: who, token: 'test-token', expires: now + 240000 }) },
    time: () => time,
    http: async (target, options) => {
      const path = target.pathname.replace(/\.json$/, '');
      if (options.method) {
        writes.push(JSON.parse(options.body));
        return new Response(null, { status: 204 });
      }
      reads.push(path);
      if (path === '/stopV1/timedRounds' && !permitted) return Response.json({ error: 'Permission denied' }, { status: 403 });
      return Response.json(saved.get(path) ?? null);
    }
  });
  permitted = false;
  const state = await cloud.room(code);
  const data = { letter: 'P', seconds: 30, until: deadline };
  const lobby = { ...state, current: null };
  await assert.rejects(cloud.schedule(lobby, data), /Firebase aún no permite los turnos individuales/);
  assert.equal(writes.length, 0);
  permitted = true;
  await cloud.schedule(lobby, data);
  assert.equal(writes[0]['rounds/01'].seconds, 30);
  assert.equal(writes[0]['letters/01'], 'P');
  assert(!reads.includes(inputPath));
  time = deadline;
  const closed = await cloud.room(code);
  assert.deepEqual(closed.deliveries, { host: now, guest: deadline });
  const review = await cloud.review(closed);
  assert.deepEqual(review.entries.guest.values, guest.values);
});

test('actualizar entregas conserva el campo y avisa en cada uno de los últimos cinco segundos', async ({ mock }) => {
  const roots = [];
  const alerts = [];
  const warnings = [];
  let renders = 0;
  const flatten = items => items.flat(Infinity).filter(item => item && typeof item === 'object')
    .flatMap(item => [item, ...flatten(item.children)]);
  const el = (tag, props = {}, ...children) => ({
    tag, children, dataset: {}, textContent: children.flat(Infinity).filter(x => typeof x === 'string').join(''),
    replaceChildren(...items) { this.children = items; }, ...props
  });
  const all = () => flatten(roots);
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    hidden: false, getElementById: id => all().find(node => node.id === id),
    querySelectorAll: () => flatten(all().find(node => node.id === 'online-answers')?.children || [])
      .filter(node => node.tag === 'input' || node.tag === 'button')
  } });
  const wrap = (...items) => el('div', {}, items);
  const time = Date.now();
  let currentTime = time;
  mock.method(Date, 'now', () => currentTime);
  const fixture = { code, uid: who, current: '01', meta: { host: who, mode: 'deferred', categories: ['Fruta'], title: 'Prueba' },
    members: { host: { name: 'Anfitrión' }, guest: { name: 'Invitado' } },
    round: { starts: time - 1000, ends: time + 300000, seconds: 60, letter: 'P' },
    enhanced: true, attempt: time, attempts: { host: time, guest: time }, stops: {}, ranking: [] };
  let delivered = false, startedAt;
  const online = onlineInterface({ el, button: (label, action, secondary, props) => el('button', { action, ...props }, label),
    panel: wrap, bar: wrap, fields: wrap, field: wrap, text: wrap, page: (title, detail, ...items) => { roots.splice(0, roots.length, ...items); renders++; },
    box: (value, props) => el('input', { value, ...props }), read: key => key === 'online-room' ? code : null,
    back: () => null, write: () => {}, notice: message => { throw new Error(message); }, deliveryNotice: names => alerts.push(names),
    countdownWarning: (clock, seconds) => warnings.push(seconds), isOnlinePage: () => true
  }, {
    room: async () => ({ ...fixture, deliveries: delivered ? { guest: time } : {} }),
    startAttempt: async () => {
      startedAt = currentTime;
      fixture.attempt = currentTime;
      fixture.round = { ...fixture.round, letter: 'L' };
    }
  });
  const wait = () => new Promise(resolve => setImmediate(resolve));
  const refresh = async () => {
    all().find(node => node.textContent === 'Actualizar').action();
    await wait();
  };
  try {
    online.menu();
    all().find(node => node.textContent === 'Volver a la última sala').action();
    await wait();
    const input = all().find(node => node.tag === 'input');
    input.value = 'Pera';
    const rendered = renders;
    delivered = true;
    await refresh();
    assert.equal(renders, rendered);
    assert.equal(all().find(node => node.tag === 'input'), input);
    assert.equal(input.value, 'Pera');
    assert.deepEqual(alerts, [['Invitado']]);
    assert(all().some(node => node.textContent === 'Invitado · Entregado'));
    for (let second = 6; second >= 0; second--) {
      currentTime = time + (60 - second) * 1000;
      await refresh();
    }
    assert.deepEqual(warnings, [5, 4, 3, 2, 1]);
    warnings.length = 0;
    fixture.meta.mode = 'live';
    fixture.round = { starts: time, ends: time + 60000, letter: 'I' };
    currentTime = time - 5000;
    await refresh();
    const sign = all().find(node => node.id === 'online-letter');
    assert.equal(sign.className, 'letter roulette');
    currentTime = time - 2900;
    await refresh();
    assert.equal(sign.className, 'letter revealed');
    assert.equal(sign.textContent, 'I');
    assert.equal(all().find(node => node.id === 'online-round-heading').textContent, 'Ronda 1 · I (i latina)');
    fixture.own = { final: true };
    for (let second = 6; second >= 1; second--) {
      currentTime = time + (60 - second) * 1000;
      await refresh();
    }
    assert.deepEqual(warnings, [5, 4, 3, 2, 1]);
    assert.match(all().find(node => node.id === 'online-clock').textContent, /Respuestas entregadas\. Quedan 0:01/);
    mock.timers.enable({ apis: ['setTimeout'] });
    fixture.meta.mode = 'deferred';
    fixture.round = { starts: time - 1000, ends: time + 300000, seconds: 60 };
    fixture.attempt = fixture.own = null;
    await refresh();
    const begin = all().find(node => node.id === 'online-start-attempt');
    begin.action();
    assert.equal(all().find(node => node.id === 'online-letter').className, 'letter roulette');
    assert.equal(begin.disabled, true);
    assert.equal(startedAt, undefined);
    currentTime += 1400;
    mock.timers.tick(1400);
    await wait();
    assert.equal(startedAt, currentTime);
    assert.equal(all().find(node => node.id === 'online-letter').className, 'letter revealed');
    assert.equal(all().find(node => node.id === 'online-clock').textContent, 'Quedan 1:00');
  } finally {
    online.stopTimers();
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
    else delete globalThis.document;
  }
});
