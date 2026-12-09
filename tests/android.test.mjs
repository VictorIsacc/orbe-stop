import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { request, start } from '../android/engine/engine.js';

const action = (input, token = '') => JSON.parse(request(JSON.stringify(input), token));

test('motor Android conserva autoridad, privacidad y recuperación de sesión', () => {
  start([]);
  const created = action({ action: 'create', name: 'Teléfono anfitrión',
    config: { letters: 'G', rounds: 1, seconds: 10, categories: ['Ciudad'] } });
  assert.equal(created.status, 200);
  const { code, me } = created.data.state;
  const guest = action({ action: 'join', code, name: 'Segundo teléfono' });
  assert.equal(guest.status, 200);
  const guestToken = guest.data.token;
  assert.equal(action({ action: 'state', code }).status, 403);
  assert.equal(action({ action: 'start', code }, guestToken).status, 403);
  assert.equal(action({ action: 'ready', code, ready: true }, guestToken).status, 200);
  const round = action({ action: 'start', code }, created.data.token);
  assert.equal(round.status, 200);
  const snapshot = round.saved;
  snapshot[0].round.starts = Date.now() - 10;
  start(snapshot);
  const draft = action({ action: 'draft', code, round: round.data.state.round.id,
    revision: 1, values: ['Granada'] }, created.data.token);
  assert.equal(draft.status, 200);
  const guestView = action({ action: 'state', code }, guestToken);
  assert.equal(guestView.data.state.review, null);
  assert(!JSON.stringify(guestView.data).includes('Granada'));
  const close = action({ action: 'stop', code, round: round.data.state.round.id,
    revision: 1, values: ['Granada'] }, guestToken);
  assert.equal(close.status, 200);
  assert.equal(close.data.state.phase, 'review');
  assert.equal(close.data.state.review, null);
  start(close.saved);
  const restored = action({ action: 'state', code }, created.data.token);
  assert.equal(restored.data.state.me.id, me.id);
  const score = action({ action: 'publish', code, round: round.data.state.round.id }, created.data.token);
  assert.deepEqual(score.data.state.ranking.map(player => player.total), [5, 5]);
  assert.equal(JSON.parse(request('{', '')).status, 400);
});

test('la guía empaquetada se centra en jugar solo con teléfonos', async () => {
  const guide = await readFile(new URL('../android/Guia.md', import.meta.url), 'utf8');
  assert.match(guide, /Crear partida en este móvil/);
  assert.match(guide, /Corregir y publicar/);
  assert.doesNotMatch(guide, /\bPC\b|\bWindows\b|Node\.js|\.bat\b/i);
});