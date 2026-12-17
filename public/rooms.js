import { alphabet, answers, clean, correctionData, normalize, publishedRound, reviseResult, roundClosed, score, settings, standings } from './game.js?v=0.2.8';

const ttl = 24 * 60 * 60 * 1000;
const randomHex = size => Array.from(crypto.getRandomValues(new Uint8Array(size)), byte => byte.toString(16).padStart(2, '0')).join('');
const id = () => randomHex(9);
const secret = () => randomHex(32);
function requireThat(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}
const participants = room => room.members.filter(player => player.plays);
const current = room => room.round;

export function createRooms({ initial = [], save = () => {}, clock = Date.now, choose = length => Math.floor(Math.random() * length) } = {}) {
  const rooms = new Map(initial.map(room => [room.code, room]));
  function persist() { save([...rooms.values()]); }
  function tick(now = clock()) {
    let changed = false;
    for (const [code, room] of rooms) {
      if (now - room.updated > ttl) {
        rooms.delete(code);
        changed = true;
      } else if (room.phase === 'round' && roundClosed(room.round, now)) {
        room.phase = 'review';
        room.updated = now;
        changed = true;
      }
    }
    if (changed) persist();
  }
  function view(room, player, now) {
    player.seen = now;
    const round = current(room);
    return {
      code: room.code, config: room.config, phase: room.phase, now, solo: room.solo,
      me: { id: player.id, host: player.host, plays: player.plays },
      members: room.members.map(({ id, name, host, plays, ready, seen }) =>
        ({ id, name, host, plays, ready, online: now - seen < 5000 })),
      round: round && { id: round.id, number: round.number, letter: round.letter, starts: round.starts, deadline: round.deadline, stoppedBy: round.stoppedBy },
      own: round?.entries[player.id] || null,
      delivered: player.host && round ? Object.keys(round.entries).filter(id => round.entries[id].final) : undefined,
      review: room.phase === 'review' && player.host ? score(room.config, round) : null,
      results: room.results, ranking: standings(room.results),
      coordination: room.coordination || {},
      requests: Object.values(room.requests || {}).filter(item => player.host || item.requester === player.id),
      canTiebreak: room.phase === 'finished' && !room.tiebreak && tied(room)
    };
  }
  function tied(room) {
    const [first, second] = standings(room.results);
    return !!second && first.total === second.total;
  }
  function availableLetters(room) {
    const pool = [...room.config.letters].filter(letter => room.config.repeat || !room.used.includes(letter));
    const remaining = pool.length ? pool : [...alphabet].filter(letter => !room.used.includes(letter));
    return remaining.length ? remaining : [...room.config.letters];
  }
  function next(room, now) {
    for (const member of room.members) member.ready = member.host;
    if (room.coordination) room.coordination.readySignals = {};
    const available = availableLetters(room);
    const letter = available[choose(available.length)];
    room.used.push(letter);
    const starts = now + 10000;
    room.round = {
      id: id(), number: room.results.length + 1, letter, starts, deadline: starts + room.config.seconds * 1000,
      players: participants(room).map(({ id, name }) => ({ id, name })), entries: {}, edits: {}
    };
    room.phase = 'round';
  }
  function member(room, input, host = false) {
    const name = clean(input.name, 24);
    requireThat(name, 'Escribe tu nombre.');
    requireThat(!room.members.some(other => normalize(other.name) === normalize(name)), 'Ya hay un jugador con ese nombre.');
    const player = { id: id(), token: secret(), name, host, plays: !host || room.config.hostPlays, ready: host, seen: clock() };
    room.members.push(player);
    return player;
  }
  function perform(input, token) {
    requireThat(input && typeof input === 'object', 'Solicitud incorrecta.');
    const now = clock();
    tick(now);
    let room = rooms.get(clean(input.code, 20).toUpperCase());
    let player;
    if (input.action === 'create') {
      requireThat(rooms.size < 100, 'El servidor tiene demasiadas salas abiertas.', 503);
      const config = settings(input.config ?? {});
      requireThat(config.repeat || config.letters.length >= config.rounds, 'Incluye al menos una letra por ronda o permite repetir letras.');
      const solo = input.solo === true;
      if (solo) config.hostPlays = true;
      requireThat(solo || config.max >= 2, 'Una partida multijugador admite un mínimo de dos plazas.');
      let code;
      do { code = randomHex(5).toUpperCase(); } while (rooms.has(code));
      room = { code, config, solo, phase: 'lobby', members: [], results: [], used: [], round: null, updated: now };
      player = member(room, input, true);
      rooms.set(code, room);
    } else {
      requireThat(room, 'No se encuentra la sala. Comprueba el código o pide un enlace nuevo.', 404);
      player = room.members.find(other => other.token === token);
      if (input.action === 'join' && !player) {
        requireThat(room.phase === 'lobby', 'La partida ya ha empezado.');
        requireThat(participants(room).length < room.config.max, 'La sala está llena.');
        player = member(room, input);
      }
      requireThat(player, 'La sesión ya no está disponible en este dispositivo.', 403);
    }
    const round = current(room);
    switch (input.action) {
      case 'create':
      case 'join': break;
      case 'state': return { state: view(room, player, now) };
      case 'delete':
        requireThat(player.host, 'Solo el anfitrión puede eliminar esta sala.', 403);
        rooms.delete(room.code);
        persist();
        return { deleted: true };
      case 'ready':
        requireThat(room.phase === 'lobby' || room.phase === 'results' ||
          room.phase === 'finished' && !room.tiebreak && tied(room), 'La siguiente ronda aún no está disponible.');
        player.ready = input.ready === true;
        break;
      case 'room-alert': {
        requireThat(!room.solo, 'Los avisos están reservados para partidas multijugador.');
        const alerts = room.coordination ??= {};
        if (player.host) {
          requireThat(room.phase !== 'finished' || !room.tiebreak && tied(room), 'La partida ya ha terminado.');
          requireThat(!alerts.reminder || now - alerts.reminder >= 15000, 'Espera 15 segundos antes de volver a avisar.');
          alerts.reminder = now;
        } else {
          requireThat(player.ready && (room.phase === 'lobby' || room.phase === 'results' ||
            room.phase === 'finished' && !room.tiebreak && tied(room)), 'Marca primero que estás preparado.');
          const signals = alerts.readySignals ??= {};
          requireThat(!signals[player.id] || now - signals[player.id] >= 15000, 'Espera 15 segundos antes de volver a avisar.');
          signals[player.id] = now;
        }
        break;
      }
      case 'start':
        requireThat(player.host && room.phase === 'lobby', 'Solo puede empezar el anfitrión desde la sala de espera.', 403);
        requireThat(participants(room).length >= (room.solo ? 1 : 2), 'Todavía faltan jugadores.');
        requireThat(participants(room).every(other => other.ready && now - other.seen < 5000), 'Espera a que todos los jugadores estén conectados y preparados.');
        next(room, now);
        break;
      case 'reroll': {
        requireThat(player.host, 'Solo el anfitrión puede volver a sortear.', 403);
        requireThat(room.phase === 'round' && input.round === round.id && now < round.starts,
          'El sorteo se cerró al empezar la ronda.', 409);
        const previous = room.used.pop();
        const options = availableLetters(room).filter(letter => letter !== previous);
        if (options.length) round.letter = options[choose(options.length)];
        room.used.push(round.letter);
        requireThat(options.length, 'Solo hay una letra disponible para esta ronda.', 409);
        break;
      }
      case 'draft':
      case 'submit':
      case 'stop': {
        requireThat(room.phase === 'round' && now >= round.starts && !roundClosed(round, now)
          && player.plays && input.round === round.id, 'La ronda no admite respuestas en este momento.', 409);
        const previous = round.entries[player.id];
        const revision = input.revision;
        requireThat(Number.isSafeInteger(revision) && revision > 0, 'Revisión incorrecta.');
        if (previous?.final || revision <= (previous?.revision || 0)) {
          requireThat(input.action !== 'stop', 'La entrega ya está bloqueada.', 409);
          break;
        }
        const values = answers(input.values, room.config.categories.length);
        if (input.action === 'stop') requireThat(room.config.early && values.every(Boolean), 'Completa todas las categorías para pulsar STOP.');
        round.entries[player.id] = { values, revision, final: input.action !== 'draft' };
        if (input.action === 'stop') {
          round.deadline = now;
          round.stoppedBy = player.id;
          room.phase = 'review';
        }
        break;
      }
      case 'edit': {
        requireThat(player.host && room.phase === 'review' && input.round === round.id, 'La revisión no está disponible.', 403);
        requireThat(round.players.some(other => other.id === input.player) && Number.isInteger(input.index)
          && input.index >= 0 && input.index < room.config.categories.length, 'Respuesta desconocida.');
        (round.edits[input.player] ??= {})[input.index] = correctionData(input);
        break;
      }
      case 'publish': {
        requireThat(player.host && room.phase === 'review' && input.round === round.id, 'Los resultados ya se han publicado o la revisión no está disponible.', 409);
        room.results.push(publishedRound(room.config, round));
        room.phase = room.results.length >= room.config.rounds ? 'finished' : 'results';
        break;
      }
      case 'request-review': {
        requireThat(!player.host && player.plays, 'Solo los invitados pueden solicitar revisiones.', 403);
        const result = room.results.find(item => item.id === input.round);
        requireThat(Number.isInteger(input.index) && result?.rows.find(row => row.id === input.player)?.cells[input.index],
          'Selecciona una respuesta publicada.', 404);
        const key = [player.id, result.id, input.player, input.index].join(':');
        room.requests ??= {};
        requireThat(!room.requests[key], 'Ya has solicitado revisar esta respuesta.', 409);
        room.requests[key] = { key, requester: player.id, round: result.id, player: input.player,
          index: input.index, reason: clean(input.reason, 240), createdAt: now, status: 'pending' };
        break;
      }
      case 'reject-review': {
        requireThat(player.host, 'Solo el anfitrión puede resolver revisiones.', 403);
        const request = Object.hasOwn(room.requests || {}, input.request) && room.requests[input.request];
        requireThat(request?.status === 'pending', 'La solicitud ya no está pendiente.', 409);
        request.status = 'rejected';
        break;
      }
      case 'revise-result': {
        requireThat(player.host, 'Solo el anfitrión puede corregir resultados.', 403);
        const position = room.results.findIndex(result => result.id === input.round);
        const result = room.results[position];
        requireThat(result && input.revision === (result.revision || 0), 'Los resultados han cambiado. Vuelve a abrir la corrección.', 409);
        const request = Object.hasOwn(room.requests || {}, input.request) && room.requests[input.request];
        if (input.request != null) requireThat(request?.status === 'pending' && request.round === input.round
          && request.player === input.player && request.index === input.index, 'La solicitud ya no está pendiente.', 409);
        room.results[position] = reviseResult(room.config, result, input.player, input.index, input);
        if (request) request.status = 'accepted';
        break;
      }
      case 'next':
        requireThat(player.host && (room.phase === 'results' || room.phase === 'finished' && !room.tiebreak && tied(room)), 'No se puede iniciar otra ronda.', 403);
        requireThat(!Object.values(room.requests || {}).some(item => item.status === 'pending'),
          'Resuelve las solicitudes de revisión pendientes antes de abrir otra ronda.', 409);
        requireThat(participants(room).every(other => other.host || other.ready),
          'Espera a que todos los jugadores marquen «Estoy preparado».', 409);
        if (room.phase === 'finished') room.tiebreak = true;
        next(room, now);
        break;
      default: requireThat(false, 'Acción desconocida.');
    }
    room.updated = now;
    const state = view(room, player, now);
    persist();
    return { state, ...(['create', 'join'].includes(input.action) ? { token: player.token } : {}) };
  }
  return { perform, tick };
}
