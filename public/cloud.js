import { firebaseConfig } from './firebase-config.js';
import { alphabet, answers, clean, normalize, publishedRound, reviseResult, settings, standings } from './game.js?v=0.2.8';

const namespace = 'stopV1';
export const serverTime = { '.sv': 'timestamp' };
const day = 86400000;
const publicStopPage = 'https://victorisacc.github.io/orbe-stop/';
const roomId = value => /^[a-f0-9]{32}$/.test(value || '');
const roundId = value => /^(0[1-9]|1[0-9]|2[0-8])$/.test(value || '');
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
const requestKey = (requester, round, player, index) => [requester, round, player, index].join('/');

function listRequests(tree) {
  const requests = [];
  for (const [requester, rounds] of Object.entries(tree || {}))
    for (const [round, players] of Object.entries(rounds))
      for (const [player, categories] of Object.entries(players))
        for (const [index, item] of Object.entries(categories))
          requests.push({ ...item, requester, round, player, index: Number(index), key: requestKey(requester, round, player, index) });
  return requests;
}

function check(test, message) {
  if (!test) throw new Error(message);
}
function stored(storage, key) {
  try { return JSON.parse(storage?.getItem(key) || 'null'); } catch { return null; }
}
function persist(storage, key, value) {
  try { storage?.setItem(key, JSON.stringify(value)); } catch { /* The session remains available in this tab. */ }
}

export function inviteCode(value, type = 'en-linea') {
  const cleanValue = String(value || '').trim();
  if (roomId(cleanValue)) return cleanValue;
  try {
    const code = new URL(cleanValue).searchParams.get(type);
    return roomId(code) ? code : '';
  } catch { return ''; }
}
export const invitationCredit = 'Orbe Technology Company · By Vigabar';

export function inviteMessage(code, type = 'en-linea', webAddress = globalThis.location?.href) {
  let url = new URL(publicStopPage);
  if (webAddress) {
    try {
      const current = new URL(webAddress);
      if (current.protocol === 'https:' && current.pathname === '/orbe-stop/' && !current.username && !current.password) url = current;
    } catch { /* The published PWA remains the default. */ }
  }
  url.search = ''; url.hash = '';
  url.searchParams.set(type, code);
  const greeting = type === 'liga' ? '¿Te unes a mi liga de STOP?' : '¿Jugamos a STOP?';
  return [greeting, url.href, invitationCredit].join('\n');
}
export function whatsappURL(message) {
  return 'https://wa.me/?text=' + encodeURIComponent(message);
}

export function attemptDeadline(round, attempt) {
  return round.seconds ? (attempt == null ? null : attempt + round.seconds * 1000) : round.ends;
}

export function finishedAttempt(state, uid, now = Date.now()) {
  if (state.deliveries?.[uid] != null) return true;
  const attempt = state.attempts?.[uid];
  return state.round.seconds && attempt != null && now >= attemptDeadline(state.round, attempt);
}

export function allFinished(state, now = Date.now()) {
  const members = Object.keys(state.members);
  return members.length > 0 && members.every(uid => finishedAttempt(state, uid, now));
}

export function createCloud({ config = firebaseConfig, storage = globalThis.localStorage, http = globalThis.fetch,
  time = Date.now, identityBase = 'https://identitytoolkit.googleapis.com/v1',
  tokenBase = 'https://securetoken.googleapis.com/v1' } = {}) {
  const authKey = 'orbe-stop:firebase-auth:' + config.projectId;
  let identity = stored(storage, authKey);
  let identityPending;
  async function json(url, options = {}) {
    const response = await http(url, { signal: AbortSignal.timeout(10000), cache: 'no-store', ...options });
    const data = await response.json();
    if (!response.ok) {
      const detail = typeof data?.error === 'string' ? data.error : data?.error?.message;
      throw Object.assign(new Error(detail || 'No se pudo conectar con Firebase.'), { status: response.status });
    }
    return data;
  }
  function authenticate() {
    if (identity?.expires > time() + 60000) return Promise.resolve(identity);
    if (!identityPending) {
      identityPending = (async () => {
        let next;
        const key = encodeURIComponent(config.apiKey);
        if (identity?.refresh) {
          const value = await json(tokenBase + '/token?key=' + key, { method: 'POST',
            body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: identity.refresh }) });
          next = { uid: value.user_id, token: value.id_token, refresh: value.refresh_token, expires: time() + 1000 * Number(value.expires_in) };
        } else {
          const value = await json(identityBase + '/accounts:signUp?key=' + key, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true })
          });
          next = { uid: value.localId, token: value.idToken, refresh: value.refreshToken, expires: time() + 1000 * Number(value.expiresIn) };
        }
        check(next.uid && next.token && next.refresh && Number.isFinite(next.expires), 'Respuesta de identificación incompleta.');
        identity = next;
        persist(storage, authKey, next);
        return next;
      })().finally(() => { identityPending = null; });
    }
    return identityPending;
  }
  async function databaseUrl(path) {
    const who = await authenticate();
    const base = new URL(config.databaseURL);
    const branch = path ? '/' + path.split('/').map(encodeURIComponent).join('/') : '';
    const url = new URL('/' + namespace + branch + '.json', base);
    url.search = base.search;
    url.searchParams.set('auth', who.token);
    return url;
  }
  async function access(path, method = 'GET', value) {
    const url = await databaseUrl(path);
    if (method !== 'GET') url.searchParams.set('print', 'silent');
    if (method === 'GET') return json(url, { referrerPolicy: 'no-referrer' });
    const response = await http(url, { method, body: JSON.stringify(value), signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json' }, cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw Object.assign(new Error(typeof data.error === 'string' ? data.error : 'Firebase rechazó la operación.'), { status: response.status });
    }
  }
  const roomPath = code => { check(roomId(code), 'El código de partida no es válido.'); return 'rooms/' + code; };
  const leaguePath = code => { check(roomId(code), 'El código de liga no es válido.'); return 'leagues/' + code; };
  const roundKey = index => String(index).padStart(2, '0');
  let timedRounds = false;
  let checkTimedRoundsAfter = 0;
  async function supportsTimedRounds(recheck = false) {
    if (timedRounds || (!recheck && time() < checkTimedRoundsAfter)) return timedRounds;
    try { await access('timedRounds'); timedRounds = true; }
    catch (error) {
      if (![401, 403].includes(error.status)) throw error;
      checkTimedRoundsAfter = time() + 10000;
    }
    return timedRounds;
  }
  let reviewAvailable = false, checkReviewAfter = 0;
  async function supportsResultReview(recheck = false) {
    if (reviewAvailable || (!recheck && time() < checkReviewAfter)) return reviewAvailable;
    try { await access('resultReview'); reviewAvailable = true; }
    catch (error) {
      if (![401, 403].includes(error.status)) throw error;
      checkReviewAfter = time() + 10000;
    }
    return reviewAvailable;
  }
  let canManage = false, checkManagementAfter = 0;
  async function supportsManagement() {
    if (canManage || time() < checkManagementAfter) return canManage;
    try { await access('roomManagement'); canManage = true; }
    catch (error) {
      if (![401, 403].includes(error.status)) throw error;
      checkManagementAfter = time() + 10000;
    }
    return canManage;
  }
  let challengesAvailable = false, checkChallengesAfter = 0;
  async function supportsChallenges() {
    if (challengesAvailable || time() < checkChallengesAfter) return challengesAvailable;
    try { await access('roundChallenges'); challengesAvailable = true; }
    catch (error) {
      if (![401, 403].includes(error.status)) throw error;
      checkChallengesAfter = time() + 10000;
    }
    return challengesAvailable;
  }
  let coordinationAvailable = false, checkCoordinationAfter = 0;
  async function supportsCoordination() {
    if (coordinationAvailable || time() < checkCoordinationAfter) return coordinationAvailable;
    try { await access('roundCoordination'); coordinationAvailable = true; }
    catch (error) {
      if (![401, 403].includes(error.status)) throw error;
      checkCoordinationAfter = time() + 10000;
    }
    return coordinationAvailable;
  }
  async function watchBranch(code, branch, onChange, signal) {
    const url = await databaseUrl(roomPath(code) + '/' + branch);
    const response = await http(url, {
      headers: { Accept: 'text/event-stream' }, cache: 'no-store', referrerPolicy: 'no-referrer', signal
    });
    check(response.ok && response.body && response.headers.get('Content-Type')?.includes('text/event-stream'),
      'No se pudo recibir el aviso en directo de Firebase.');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let remaining = '';
    let event = '';
    try {
      while (!signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        const lines = (remaining + decoder.decode(value, { stream: true })).split('\n');
        remaining = lines.pop();
        for (const raw of lines) {
          const line = raw.trimEnd();
          if (line.startsWith('event:')) event = line.slice(6).trim();
          if (line) continue;
          if (event === 'put' || event === 'patch') onChange();
          if (event === 'cancel' || event === 'auth_revoked') return;
          event = '';
        }
      }
    } finally { await reader.cancel().catch(() => {}); }
  }
  function alias(name) {
    const value = clean(name, 24);
    check(value, 'Escribe tu nombre.');
    return value;
  }
  function timeMode(data) { return data.mode === 'deferred' ? 'deferred' : 'live'; }
  async function createRoom(data) {
    const config = settings(data);
    const code = id();
    const who = await authenticate();
    const mode = timeMode(data);
    const name = alias(data.name);
    check(!config.soleValidBonus || await supportsTimedRounds(), 'Publica las reglas de Firebase de STOP 0.2.3 para activar el extra de puntuación.');
    const updated = await supportsResultReview(true);
    check(updated || config.scoring !== 'strategic', 'Publica las reglas de Firebase de STOP 0.2.8 para jugar por Internet con puntuación estratégica.');
    await access(roomPath(code), 'PATCH', {
      meta: { host: who.uid, title: config.title, mode, createdAt: serverTime, expiresAt: time() + 30 * day,
        categories: config.categories, league: data.league || '', early: mode === 'live' && config.early,
        correction: config.correction, unique: config.unique, duplicate: config.duplicate, invalid: config.invalid,
        ...(config.soleValidBonus ? { soleValidBonus: true } : {}),
        ...(updated ? { scoring: config.scoring, stopPenalty: config.stopPenalty } : {}) },
      ['members/' + who.uid]: { name, joinedAt: serverTime, ready: true }
    });
    return code;
  }
  async function joinRoom(code, name) {
    const who = await authenticate();
    const path = roomPath(code);
    const own = await access(path + '/members/' + who.uid).catch(error => {
      if (error.status === 401 || error.status === 403) return null;
      throw error;
    });
    if (!own) await access(path + '/members/' + who.uid, 'PUT', { name: alias(name), joinedAt: serverTime, ready: false });
    return code;
  }
  async function room(code) {
    const path = roomPath(code);
    const [meta, members, rounds, stops, published, enhanced, canRevise, management, canCoordinate] = await Promise.all(
      ['meta','members','rounds','stops','results'].map(branch => access(path + '/' + branch))
        .concat(supportsTimedRounds(), supportsResultReview(), supportsManagement(), supportsCoordination())
    );
    check(meta, 'No se encuentra la partida.');
    const order = Object.keys(rounds || {}).sort();
    const current = order.at(-1);
    const who = await authenticate();
    const results = Object.entries(published || {}).sort(([a],[b]) => a.localeCompare(b))
      .map(([,value]) => JSON.parse(value.payload));
    const round = rounds?.[current];
    let attempt, attempts, deliveries, earlyReview, letter, requests = [], canRequest = false;
    let coordination = {};
    const tasks = canCoordinate ? [access(path + '/coordination').then(value => { coordination = value || {}; })] : [];
    if (results.length) tasks.push(supportsChallenges().then(async supported => {
      if (!supported) return;
      const host = meta.host === who.uid;
      const entries = await access(path + '/requests' + (host ? '' : '/' + who.uid));
      requests = listRequests(host ? entries : { [who.uid]: entries || {} });
      canRequest = true;
    }));
    if (round?.seconds) {
      const attemptsPath = path + '/attempts/' + current;
      if (meta.host === who.uid) tasks.push(access(attemptsPath).then(value => {
        attempts = value; attempt = value?.[who.uid];
      }));
      else tasks.push(access(attemptsPath + '/' + who.uid).then(value => { attempt = value; }));
      tasks.push(access(path + '/reviewOpened/' + current).then(value => { earlyReview = value; }));
    }
    if (current && enhanced && meta.host === who.uid) {
      tasks.push(access(path + '/deliveries/' + current).then(value => { deliveries = value; }));
    }
    const closedLegacyRound = round && meta.mode === 'deferred' && !round.seconds && time() >= round.ends;
    const legacyInputs = closedLegacyRound && meta.host === who.uid && !published?.[current]
      ? access(path + '/inputs/' + current) : Promise.resolve(null);
    const ownTask = current ? access(path + '/inputs/' + current + '/' + who.uid) : Promise.resolve(null);
    const [own, legacy] = await Promise.all([ownTask, legacyInputs, ...tasks]);
    for (const [uid, submission] of Object.entries(legacy || {})) {
      if (submission?.final) {
        deliveries ??= {};
        deliveries[uid] ??= round.ends;
      }
    }
    if (round?.seconds && (attempt != null || (meta.host === who.uid && (earlyReview || time() >= round.ends)))) {
      letter = await access(path + '/letters/' + current);
    }
    return { code, uid: who.uid, meta, members: members || {}, rounds: rounds || {}, stops: stops || {},
      current, round: letter ? { ...round, letter } : round, own, enhanced, attempt, attempts, deliveries, earlyReview,
      results, published: published?.[current] != null, ranking: standings(results), canRevise, management, canRequest, requests,
      canCoordinate, coordination };
  }
  async function ready(code, ready, upcoming) {
    const who = await authenticate();
    const branch = upcoming && upcoming !== '01' ? 'coordination/readiness/' + upcoming + '/' + who.uid : 'members/' + who.uid + '/ready';
    await access(roomPath(code) + '/' + branch, 'PUT', !!ready);
  }
  async function roomAlert(state, upcoming) {
    const host = state.uid === state.meta.host;
    const branch = host ? 'reminder' : 'signals/' + upcoming + '/' + state.uid;
    const last = host ? state.coordination.reminder : state.coordination.signals?.[upcoming]?.[state.uid];
    check(!last || time() - last >= 15000, 'Espera 15 segundos antes de volver a avisar.');
    await access(roomPath(state.code) + '/coordination/' + branch, 'PUT', serverTime);
  }
  async function schedule(state, data) {
    const previous = state.current ? Number(state.current) : 0;
    check(previous < 28, 'Esta sala admite un máximo de 28 rondas.');
    check(!state.current || state.published, 'Publica la ronda anterior antes de abrir otra.');
    check(!state.requests?.some(item => item.status === 'pending'), 'Resuelve las solicitudes de revisión pendientes antes de abrir otra ronda.');
    if (!state.current && state.meta.mode === 'live') {
      const members = Object.values(state.members);
      check(members.length >= 2 && members.every(player => player.ready), 'Espera a que haya al menos dos jugadores y todos estén preparados.');
    }
    const start = time() + (state.meta.mode === 'live' || state.management ? 10000 : 6000);
    const letter = clean(data.letter, 1).toUpperCase();
    check(alphabet.includes(letter) && letter.length === 1, 'Introduce una letra.');
    const end = state.meta.mode === 'deferred' ? Number(data.until) : start + 1000 * Number(data.seconds);
    check(Number.isFinite(end) && end > start && end <= state.meta.expiresAt, 'Elige un plazo válido dentro de los próximos 30 días.');
    const seconds = Number(data.seconds);
    check(Number.isInteger(seconds) && seconds >= 10 && seconds <= 300, 'La ronda debe durar de 10 a 300 segundos.');
    const key = roundKey(previous + 1);
    const path = roomPath(state.code);
    if (previous) {
      check(state.canCoordinate, 'Publica las reglas con preparación entre rondas.');
      const [members, readiness] = await Promise.all([
        access(path + '/members'), access(path + '/coordination/readiness/' + key)
      ]);
      const waiting = pendingReadiness(members, state.meta.host, readiness);
      check(!waiting, waiting);
    }
    if (state.meta.mode === 'deferred') {
      check(await supportsTimedRounds(true), 'Firebase aún no permite los turnos individuales. Comprueba las reglas publicadas y vuelve a abrir la ronda.');
      check(end - start >= seconds * 1000, 'El plazo general debe permitir completar todo el tiempo de juego.');
    }
    try {
      if (state.meta.mode === 'deferred') {
        await access(path, 'PATCH', { ['rounds/' + key]: { starts: start, ends: end, seconds }, ['letters/' + key]: letter });
      } else await access(path + '/rounds/' + key, 'PUT', { letter, starts: start, ends: end });
    } catch (error) {
      if (state.canRequest && [401, 403].includes(error.status)) {
        const pending = listRequests(await access(path + '/requests'));
        check(!pending.some(item => item.status === 'pending'), 'Ha llegado una solicitud de revisión. Resuélvela antes de abrir otra ronda.');
      }
      throw error;
    }
  }
  async function reroll(state) {
    check(state.uid === state.meta.host && state.management && roundId(state.current), 'Solo el anfitrión puede volver a sortear.');
    check(state.round && time() < state.round.starts, 'El sorteo se cerró al empezar la ronda.');
    const path = roomPath(state.code);
    const previous = state.round.seconds ? await access(path + '/letters/' + state.current) : state.round.letter;
    const options = [...alphabet].filter(letter => letter !== previous);
    const letter = options[crypto.getRandomValues(new Uint8Array(1))[0] % options.length];
    if (state.round.seconds) await access(path + '/letters/' + state.current, 'PUT', letter);
    else await access(path + '/rounds/' + state.current, 'PATCH', { letter });
  }
  async function deleteRoom(state) {
    check(state.uid === state.meta.host && state.management, 'Solo el anfitrión puede eliminar esta sala.');
    const room = roomPath(state.code);
    if (state.meta.league) {
      const link = leaguePath(state.meta.league) + '/matches/' + state.code;
      // The room and its contribution to the league are removed together.
      if (await access(link)) {
        await access('', 'PATCH', { [room]: null, [link]: null });
        return;
      }
    }
    await access(room, 'DELETE');
  }
  async function roomOwner(code) {
    const meta = await access(roomPath(code) + '/meta');
    const who = await authenticate();
    return { code, uid: who.uid, meta, management: await supportsManagement() };
  }
  async function startAttempt(state) {
    check(state.round.seconds && state.attempt == null && !state.earlyReview, 'El turno ya ha empezado o la ronda está cerrada.');
    await access(roomPath(state.code) + '/attempts/' + state.current + '/' + state.uid, 'PUT', serverTime);
  }
  async function openReview(state) {
    const fresh = await room(state.code);
    check(fresh.current === state.current && fresh.round.seconds && allFinished(fresh, time()),
      'Todavía quedan jugadores con el turno pendiente.');
    if (!fresh.earlyReview && time() < fresh.round.ends) {
      await access(roomPath(state.code) + '/reviewOpened/' + state.current, 'PUT', serverTime);
    }
  }
  async function submit(state, raw, { final = false, stop = false } = {}) {
    check(roundId(state.current), 'Aún no hay ronda.');
    const values = answers(raw, state.meta.categories.length);
    check(!stop || values.every(Boolean), 'Completa todas las categorías para pulsar STOP.');
    const payload = { values, final: stop || final, revision: (state.own?.revision || 0) + 1 };
    const path = roomPath(state.code);
    const input = 'inputs/' + state.current + '/' + state.uid;
    const recordDelivery = state.enhanced || !!state.round?.seconds;
    if (stop || (payload.final && recordDelivery)) {
      const patch = { [input]: payload };
      if (stop) patch['stops/' + state.current] = state.uid;
      if (recordDelivery) patch['deliveries/' + state.current + '/' + state.uid] = serverTime;
      await access(path, 'PATCH', patch);
    } else await access(path + '/' + input, 'PUT', payload);
    return payload;
  }
  async function review(state) {
    const path = roomPath(state.code) + '/inputs/' + state.current;
    const early = state.earlyReview && time() < state.round.ends;
    const round = {
      id: state.current, number: Number(state.current), stoppedBy: state.stops[state.current],
      letter: state.round.letter, entries: {}, edits: {},
      players: Object.entries(state.members).filter(([, member]) => member.joinedAt <= state.round.ends)
        .filter(([uid]) => !early || finishedAttempt(state, uid, time()))
        .map(([uid, member]) => ({ id: uid, name: member.name }))
    };
    const inputs = early ? Object.fromEntries(await Promise.all(round.players.map(async player =>
      [player.id, await access(path + '/' + player.id)]))) : await access(path);
    for (const [uid, submission] of Object.entries(inputs || {})) {
      if (!submission) continue;
      round.entries[uid] = { values: answers(submission.values, state.meta.categories.length) };
    }
    return round;
  }
  async function publish(state, review) {
    const path = roomPath(state.code);
    const payload = publishedRound(state.meta, review);
    const result = { payload: JSON.stringify(payload), publishedAt: serverTime, ...(state.canRevise ? { revision: 0 } : {}) };
    if (state.meta.league) {
      // The record is already durable when the league index is linked. A retry can just add that link.
      await access(path + '/results/' + state.current, 'PUT', result);
      await linkResult(state);
    } else await access(path + '/results/' + state.current, 'PUT', result);
  }
  async function requestReview(state, result, row, index, reason) {
    check(state.canRequest && state.uid !== state.meta.host && state.members[state.uid]
      && state.results.some(item => item.id === result.id && item.rows.find(player => player.id === row.id)?.cells[index]),
    'Solo los invitados pueden solicitar la revisión de una respuesta publicada.');
    const key = requestKey(state.uid, result.id, row.id, index);
    check(!state.requests.some(item => item.key === key), 'Ya has solicitado revisar esta respuesta.');
    await access(roomPath(state.code), 'PATCH', {
      ['requests/' + key]: { status: 'pending', reason: clean(reason, 240), createdAt: serverTime },
      ['pendingRequests/' + key]: true
    });
  }
  async function rejectReview(state, request) {
    check(state.uid === state.meta.host && state.requests.some(item => item.key === request.key && item.status === 'pending'),
      'La solicitud ya no está pendiente.');
    await access(roomPath(state.code), 'PATCH', {
      ['requests/' + request.key + '/status']: 'rejected', ['pendingRequests/' + request.key]: null
    });
  }
  async function revise(state, result, player, index, input, request) {
    check(state.uid === state.meta.host && roundId(result.id), 'Solo el anfitrión puede corregir resultados.');
    check(await supportsResultReview(true), 'Publica las reglas de Firebase de STOP 0.2.8 para rectificar los resultados.');
    const revised = reviseResult(state.meta, result, player, index, input);
    const path = roomPath(state.code);
    const resultsPath = 'results/' + result.id;
    const patch = { payload: JSON.stringify(revised), revision: revised.revision };
    try {
      if (request) {
        check(state.requests.some(item => item.key === request.key && item.status === 'pending'
          && item.round === result.id && item.player === player && item.index === index), 'La solicitud ya no está pendiente.');
        await access(path, 'PATCH', {
          [resultsPath + '/payload']: patch.payload, [resultsPath + '/revision']: patch.revision,
          ['requests/' + request.key + '/status']: 'accepted', ['pendingRequests/' + request.key]: null
        });
      } else await access(path + '/' + resultsPath, 'PATCH', patch);
    } catch (error) {
      if ([401, 403].includes(error.status)) {
        const latest = await access(roomPath(state.code) + '/results/' + result.id);
        check((latest?.revision || 0) === (result.revision || 0), 'Los resultados han cambiado. Vuelve a abrir la corrección.');
      }
      throw error;
    }
  }
  async function linkResult(state) {
    const league = leaguePath(state.meta.league);
    if (state.management && await access(league + '/meta/archivedAt')) return;
    const link = league + '/matches/' + state.code + '/' + state.current;
    try { await access(link, 'PUT', true); }
    catch (error) { if (await access(link) !== true) throw error; }
  }
  async function createLeague(data) {
    const who = await authenticate();
    const code = id();
    const title = clean(data.title, 60);
    check(title, 'Escribe el nombre de la liga o campeonato.');
    await access(leaguePath(code), 'PATCH', {
      meta: { owner: who.uid, title, kind: data.kind === 'championship' ? 'championship' : 'league', createdAt: serverTime },
      ['members/' + who.uid]: { name: alias(data.name), joinedAt: serverTime }
    });
    return code;
  }
  async function joinLeague(code, name) {
    const who = await authenticate();
    const path = leaguePath(code);
    const own = await access(path + '/members/' + who.uid).catch(error => {
      if (error.status === 401 || error.status === 403) return null;
      throw error;
    });
    if (!own) await access(path + '/members/' + who.uid, 'PUT', { name: alias(name), joinedAt: serverTime });
    return code;
  }
  async function league(code) {
    const path = leaguePath(code);
    const [meta, matches, management] = await Promise.all([access(path + '/meta'), access(path + '/matches'), supportsManagement()]);
    check(meta, 'No se encuentra la liga.');
    const results = [];
    for (const [room, rounds] of Object.entries(matches || {})) {
      check(roomId(room), 'La liga contiene una referencia no válida.');
      const snapshots = await access(roomPath(room) + '/results');
      for (const round of Object.keys(rounds)) if (snapshots?.[round]) results.push(JSON.parse(snapshots[round].payload));
    }
    return { code, meta, uid: (await authenticate()).uid, ranking: standings(results), count: results.length, management };
  }
  async function archiveLeague(league) {
    check(league.uid === league.meta.owner && league.management, 'Solo el propietario puede archivar la liga.');
    await access(leaguePath(league.code) + '/meta/archivedAt', 'PUT', serverTime);
  }
  return { createRoom, joinRoom, room,
    watchRounds: (code, callback, signal) => watchBranch(code, 'rounds', callback, signal),
    watchStops: (code, callback, signal) => watchBranch(code, 'stops', callback, signal),
    watchCoordination: (code, callback, signal) => watchBranch(code, 'coordination', callback, signal),
    ready, roomAlert, schedule, reroll, deleteRoom, roomOwner, startAttempt, openReview, submit, review, publish, revise, requestReview, rejectReview,
    linkResult, createLeague, joinLeague, league, archiveLeague };
}

export function pendingReadiness(members, host, readiness) {
  const guests = Object.entries(members || {}).filter(([uid]) => uid !== host);
  if (!guests.length) return 'Todavía falta que se una al menos un jugador.';
  const names = guests.filter(([uid]) => readiness?.[uid] !== true).map(([, member]) => member.name);
  return names.length ? 'Pendientes de marcar «Estoy preparado»: ' + names.join(', ') : '';
}
