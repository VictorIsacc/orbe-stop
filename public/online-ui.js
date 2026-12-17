import { allFinished, attemptDeadline, createCloud, inviteCode, inviteMessage, pendingReadiness, whatsappURL } from './cloud.js?v=0.2.19';
import { alphabet, categories, correctionData, defaults, displayLetter, rouletteLetter, score } from './game.js?v=0.2.8';

const personalDrawLength = 1400;

export function onlineInterface(ui, cloud = createCloud()) {
  const { el, button, panel, bar, fields, field, box, select, number, text, page, back, notice, copy,
    read, write, ranking, isOnlinePage } = ui;
  let state, leagueState, review, poll, ticker, requestInProgress, draftTimer;
  let roundsFeed, roundsRetry, pendingRoundRefresh;
  let roomViewKey, personalDraw, redrawUntil = 0;
  const alias = () => box(read('online-alias', ''), { required: true, maxLength: 24 });
  const whose = () => state.meta.host === state.uid;
  const upcoming = () => String(Number(state.current || 0) + 1).padStart(2, '0');
  const waiting = () => (!state.current || state.published) && Number(upcoming()) <= 28;
  const playerReady = uid => !state.current ? !!state.members[uid]?.ready
    : !!state.coordination?.readiness?.[upcoming()]?.[uid];
  const inviteAddress = () => read('online-public-pwa', '') || undefined;
  const closed = () => state.round && (state.earlyReview || state.stops[state.current] || Date.now() >= state.round.ends);
  const started = () => state.round && Date.now() >= state.round.starts;
  const deadline = () => attemptDeadline(state.round, state.attempt);
  const expired = () => state.round.seconds && deadline() != null && Date.now() >= deadline();
  const roomKey = () => 'online-draft:' + state.code + ':' + state.current;
  const invited = (label, message) => bar(button('Copiar ' + label, () => copy(message), true),
    el('a', { href: whatsappURL(message), target: navigator.userAgent.includes('OrbeSTOPAndroid') ? '_self' : '_blank',
      rel: 'noopener noreferrer' }, 'Compartir por WhatsApp'));

  function clearViewTimers() {
    clearInterval(poll); clearInterval(ticker); clearTimeout(draftTimer);
  }
  function stopTimers() {
    clearViewTimers();
    roomViewKey = null;
    personalDraw = null;
    redrawUntil = 0;
    clearTimeout(roundsRetry);
    roundsFeed?.controller.abort();
    roundsFeed = null;
    pendingRoundRefresh = null;
  }
  function refreshFromRoundFeed(code) {
    if (!isOnlinePage() || state?.code !== code) return;
    if (requestInProgress) {
      pendingRoundRefresh = code;
      return;
    }
    void act(() => {}, () => refresh(code, true));
  }
  function followRounds() {
    if (state.meta.mode !== 'live' && !state.canCoordinate || !cloud.watchStops) return;
    if (roundsFeed?.code === state.code && roundsFeed.coordination === state.canCoordinate) return;
    clearTimeout(roundsRetry);
    roundsFeed?.controller.abort();
    const code = state.code;
    const controller = new AbortController();
    roundsFeed = { code, controller, coordination: state.canCoordinate };
    const refreshRoom = () => refreshFromRoundFeed(code);
    const streams = [];
    if (state.meta.mode === 'live') streams.push(cloud.watchStops(code, refreshRoom, controller.signal));
    if (!whose()) streams.push(cloud.watchRounds(code, refreshRoom, controller.signal));
    if (state.canCoordinate) streams.push(cloud.watchCoordination(code, refreshRoom, controller.signal));
    void Promise.race(streams).catch(() => {})
      .finally(() => {
        if (roundsFeed?.controller !== controller) return;
        controller.abort();
        roundsRetry = setTimeout(() => {
          if (!isOnlinePage() || roundsFeed?.controller !== controller) return;
          roundsFeed = null;
          followRounds();
        }, 15000);
      });
  }
  async function act(operation, after = () => refresh()) {
    if (requestInProgress) return false;
    requestInProgress = true;
    try {
      await operation();
      if (isOnlinePage()) await after();
      return true;
    } catch (error) {
      const denied = [401, 403].includes(error.status);
      notice(denied ? 'Firebase no permite esta acción. Comprueba el código, el plazo y que las reglas estén publicadas.' : error.message);
      return false;
    } finally {
      requestInProgress = false;
      const code = pendingRoundRefresh;
      pendingRoundRefresh = null;
      if (code) refreshFromRoundFeed(code);
    }
  }
  function show(title, detail, ...items) { page(title, detail, ...items); }
  function menu(invite = '', leagueInvite = '') {
    stopTimers();
    if (typeof invite !== 'string') invite = '';
    if (invite || leagueInvite) return joinForm(leagueInvite ? 'liga' : 'partida', leagueInvite || invite);
    show('Jugar por Internet', 'Partidas privadas de STOP.', panel(bar(
      button('Crear partida', () => createRoomForm()), button('Unirme a una partida', () => joinForm('partida'), true),
      read('online-room', '') && button('Volver a la última sala', () => act(() => {}, () => refresh(read('online-room', ''))), true))),
    panel(bar(button('Crear liga o campeonato', createLeagueForm), button('Unirme a una liga', () => joinForm('liga'), true),
      read('online-league', '') && button('Volver a la última liga', () => act(() => {}, () => showLeague(read('online-league', ''))), true))),
    roomList(),
    bar(button('Dirección pública de la PWA', setPublicPage, true), back()));
  }
  function roomList() {
    const rooms = read('online-recent-rooms', []) || [];
    if (!rooms.length) return null;
    return panel(el('h2', {}, 'Salas recientes'), el('ul', {}, rooms.map(room => el('li', {}, bar(
      button(room.title + ' · ' + room.code.slice(0, 6), () => act(() => {}, () => refresh(room.code)), true),
      room.host !== false && button('Eliminar sala', () => inspectRecentRoom(room.code), true, { 'aria-label': 'Eliminar sala ' + room.title }),
      button('Quitar de recientes', () => forgetRecentRoom(room.code, 'Sala quitada de recientes.'), true,
        { 'aria-label': 'Quitar ' + room.title + ' de recientes' }))))));
  }
  function forgetRecentRoom(code, message) {
    const recent = (read('online-recent-rooms', []) || []).filter(item => item.code !== code);
    write('online-recent-rooms', recent);
    if (read('online-room', '') === code) write('online-room', recent[0]?.code || '');
    menu();
    notice(message);
  }
  async function inspectRecentRoom(code) {
    await act(async () => {
      try {
        const active = await cloud.roomOwner(code);
        if (!active.meta || active.uid !== active.meta.host) {
          notice('Solo el anfitrión original puede borrar la sala. Puedes quitarla de recientes.');
        } else if (!active.management) notice('Publica las reglas de Firebase para poder eliminar esta sala.');
        else deleteOnlineRoom(active);
      } catch (error) {
        if (![401, 403, 404].includes(error.status)) throw error;
        notice('La sala ya no está disponible para esta sesión. Puedes quitarla de recientes.');
      }
    }, () => {});
  }
  function setPublicPage() {
    const input = box(inviteAddress() || '', { type: 'url', placeholder: 'https://usuario.github.io/orbe-stop/' });
    ui.modal('Dirección pública de la PWA', el('form', { onsubmit: event => {
      event.preventDefault();
      const value = input.value.trim();
      if (value) {
        const address = new URL(value);
        if (address.protocol !== 'https:' || address.pathname !== '/orbe-stop/' || address.search || address.hash
            || address.username || address.password) return notice('Usa la dirección HTTPS publicada, que debe terminar en /orbe-stop/.');
      }
      write('online-public-pwa', value);
      ui.dialog.close();
    } }, field('Dirección de la web ya publicada', input), el('button', { type: 'submit' }, 'Guardar')));
  }
  function createRoomForm(leagueCode = '') {
    stopTimers();
    const name = alias(), title = box('Partida STOP', { required: true, maxLength: 40 });
    const kind = select([['live','En directo'], ['deferred','Con plazo']], 'live');
    const chosen = new Map(categories.map(item => [item, el('input', { type: 'checkbox', checked: defaults.categories.includes(item) })]));
    const other = box('', { maxLength: 180 });
    const correction = select([['assisted','Semiautomática'], ['manual','Manual']], 'assisted');
    const scoring = select([['classic','Clásica'], ['strategic','Estratégica']], 'classic');
    const early = el('input', { type: 'checkbox', checked: true });
    const soleValidBonus = el('input', { type: 'checkbox', checked: false });
    const unique = number(10, 0, 100), duplicate = number(5, 0, 100), invalid = number(0, 0, 100);
    const controls = { title, mode: kind, early, correction, unique, duplicate, invalid, soleValidBonus, scoring };
    function config() {
      const names = [...[...chosen].filter(([, control]) => control.checked).map(([item]) => item), ...other.value.split(',').map(value => value.trim()).filter(Boolean)];
      if (!names.length || names.length > 21) {
        notice('Selecciona entre 1 y 21 categorías.');
        return null;
      }
      if (![...Object.values(controls), other].every(control => control.reportValidity())) return null;
      return { title: title.value, mode: kind.value, categories: names, early: early.checked,
        correction: correction.value, unique: +unique.value, duplicate: +duplicate.value, invalid: +invalid.value,
        soleValidBonus: soleValidBonus.checked, scoring: scoring.value };
    }
    const favorites = ui.favoriteControls('online-favorites', config, saved => {
      for (const [name, control] of Object.entries(controls)) {
        if (control.type === 'checkbox') control.checked = !!saved[name];
        else control.value = saved[name];
      }
      for (const [item, control] of chosen) control.checked = saved.categories.includes(item);
      other.value = saved.categories.filter(item => !chosen.has(item)).join(',');
    });
    show('Crear partida en línea', '', el('form', { className: 'panel', onsubmit: event => {
      event.preventDefault();
      const values = config();
      if (!values) return;
      let code;
      void act(async () => {
        code = await cloud.createRoom({ ...values, name: name.value, league: leagueCode });
        write('online-alias', name.value); write('online-room', code);
      }, () => refresh(code));
    } }, favorites, fields(field('Nombre de la partida', title), field('Tu nombre', name), field('Modalidad', kind),
      field('Corrección', correction), field('Puntuación', scoring), field('Única (clásica)', unique),
      field('Repetida (clásica)', duplicate), field('Incorrecta o vacía (clásica)', invalid)),
    field('STOP anticipado en directo', early), field('Extra si solo hay una respuesta válida (clásica)', soleValidBonus),
    el('h2', {}, 'Categorías'), fields([...chosen].map(([name, control]) => field(name, control)),
      field('Categorías propias separadas por comas', other)),
    bar(el('button', { type: 'submit' }, 'Crear sala'), button('Volver', menu, true))));
  }
  function joinForm(type, initial = '') {
    stopTimers();
    const name = alias(), value = box(initial, { required: true, maxLength: 512 });
    const isLeague = type === 'liga';
    show(isLeague ? 'Unirme a una liga' : 'Unirme a una partida', '', el('form', { className: 'panel', onsubmit: event => {
      event.preventDefault();
      const code = inviteCode(value.value, isLeague ? 'liga' : 'en-linea');
      if (!code) return notice('Introduce un enlace o un código válido.');
      void act(async () => {
        if (isLeague) await cloud.joinLeague(code, name.value); else await cloud.joinRoom(code, name.value);
        write('online-alias', name.value); write(isLeague ? 'online-league' : 'online-room', code);
      }, () => isLeague ? showLeague(code) : refresh(code));
    } }, fields(field('Tu nombre', name), field('Código o enlace', value)),
    bar(el('button', { type: 'submit' }, 'Entrar'), button('Volver', menu, true))));
  }
  async function refresh(code = state?.code, background = false) {
    if (!code || !isOnlinePage()) return;
    const previous = state;
    const next = await cloud.room(code);
    if (!isOnlinePage()) return;
    state = next;
    if (next.canCoordinate && previous?.code === code) {
      const key = upcoming();
      const alerts = state => ({ reminder: state.coordination.reminder, readySignals: state.coordination.signals?.[key] });
      ui.receiveRoomAlerts(whose(), alerts(previous), alerts(next), id => next.members[id]?.name,
        !!next.current && waiting() && !playerReady(next.uid));
    }
    if (previous?.code !== code || previous.current !== next.current) redrawUntil = 0;
    else if (previous.round?.letter && next.round?.letter && previous.round.letter !== next.round.letter) {
      redrawUntil = Math.min(next.round.starts, Date.now() + 900);
    }
    if (!background || previous?.code !== code) {
      const recent = read('online-recent-rooms', []) || [];
      write('online-recent-rooms', [{ code, title: next.meta.title, host: next.meta.host === next.uid }, ...recent.filter(item => item.code !== code)].slice(0, 20));
      write('online-room', code);
    }
    const stoppedBy = next.stops[next.current];
    if (stoppedBy && previous?.code === code && !previous.stops[next.current] && !next.published) {
      ui.stopAnnouncement(next.members[stoppedBy]?.name || 'Un jugador');
    }
    if (whose() && previous?.code === code && previous.current === next.current && next.current) {
      const arrivals = Object.keys(next.deliveries || {}).filter(uid => uid !== next.uid && previous.deliveries?.[uid] == null);
      if (arrivals.length) {
        const names = arrivals.map(uid => next.members[uid]?.name || 'Un jugador');
        ui.deliveryNotice(names);
      }
    }
    if (state.published || review?.roundId !== state.current || previous?.code !== code) review = null;
    if (background && previous?.code === code && JSON.stringify(next) === JSON.stringify(previous)) return;
    renderRoom();
  }
  function scheduleForm() {
    const letter = box('', { maxLength: 1, placeholder: 'Aleatoria' });
    const seconds = number(60, 10, 300);
    const end = box('', { type: 'datetime-local', required: true });
    const deferred = state.meta.mode === 'deferred';
    return el('form', { onsubmit: event => {
      event.preventDefault();
      const chosen = letter.value.trim() || alphabet[crypto.getRandomValues(new Uint8Array(1))[0] % alphabet.length];
      void act(() => cloud.schedule(state, { letter: chosen, seconds: Number(seconds.value), until: new Date(end.value).getTime() }));
    } }, fields(field('Letra', letter), field(deferred ? 'Segundos por jugador' : 'Segundos', seconds),
      deferred && field('Fecha y hora límite de la ronda', end)),
    el('button', { id: 'online-next-round', type: 'submit' }, 'Abrir ronda'),
    el('p', { id: 'online-next-round-hint', hidden: true, role: 'status' }, 'Resuelve las solicitudes de revisión pendientes antes de abrir otra ronda.'));
  }
  function memberList(lobby) {
    return Object.entries(state.members).map(([uid, player]) => {
      const attemptEnd = state.round?.seconds && attemptDeadline(state.round, state.attempts?.[uid]);
      const status = lobby ? (player.ready ? 'Preparado' : '') : state.deliveries?.[uid] != null ? 'Entregado'
        : attemptEnd != null && state.round?.seconds ? (Date.now() >= attemptEnd ? 'Tiempo agotado' : 'Jugando') : 'Pendiente';
      return el('li', {}, player.name + (status ? ' · ' + status : ''));
    });
  }
  async function beginPersonalTurn() {
    const turn = state;
    if (Date.now() + personalDrawLength + turn.round.seconds * 1000 < turn.round.ends) {
      personalDraw = turn;
      updateRoundStatus();
      await new Promise(resolve => setTimeout(resolve, personalDrawLength));
      if (personalDraw !== turn) return;
      personalDraw = null;
      if (!isOnlinePage() || state !== turn || closed()) return;
    }
    return cloud.startAttempt(turn);
  }
  function updateRoundStatus() {
    if (!isOnlinePage()) return stopTimers();
    const now = Date.now();
    const round = state.round;
    const countdown = document.getElementById('online-clock');
    const letter = document.getElementById('online-letter');
    const starts = document.getElementById('online-start-attempt');
    if (countdown && closed()) { renderRoom(); return; }
    if (countdown) {
      const end = deadline();
      const live = state.meta.mode === 'live';
      const intro = round.starts - now;
      const spinning = (live && (intro > 3000 || (intro > 0 && now < redrawUntil))) || personalDraw === state;
      const shown = !spinning && (!live || intro <= 3000) ? round.letter : null;
      const sign = spinning ? rouletteLetter(now) : shown || '—';
      if (letter.textContent !== sign) letter.textContent = sign;
      letter.className = 'letter' + (spinning ? ' roulette' : shown ? ' revealed' : '');
      const heading = document.getElementById('online-round-heading');
      const name = displayLetter(shown);
      heading.textContent = 'Ronda ' + Number(state.current) + (name && name !== shown ? ' · ' + name : '');
      const clockRunning = intro <= 0 && end != null && now < end;
      const canAnswer = clockRunning && !state.own?.final;
      const secondsLeft = Math.ceil((end - now) / 1000);
      if (clockRunning && secondsLeft <= 5 && (live || (round.seconds && canAnswer))) {
        ui.countdownWarning('online:' + state.code + ':' + state.current + ':' + end, secondsLeft);
      }
      const format = milliseconds => {
        const total = Math.max(0, Math.ceil(milliseconds / 1000));
        return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
      };
      if (starts) starts.disabled = personalDraw === state || intro > 0 || now + round.seconds * 1000 > round.ends;
      countdown.textContent = spinning ? 'Sorteando la letra…'
        : intro > 0 ? (live ? 'Preparados · ' : 'Disponible en ') + Math.ceil(intro / 1000) + ' s'
        : state.own?.final ? 'Respuestas entregadas.' + (live && clockRunning ? ' Quedan ' + format(end - now) : '')
        : round.seconds && end == null ? (starts?.disabled ? 'Ya no queda tiempo suficiente para empezar.' : 'Tendrás ' + format(round.seconds * 1000) + ' desde que pulses Comenzar.')
        : round.seconds && now >= end ? 'Tu tiempo ha terminado. Se conservan las respuestas guardadas.'
        : state.meta.mode === 'deferred' && !round.seconds ? 'Hasta el ' + new Date(round.ends).toLocaleString('es-ES')
        : 'Quedan ' + format(end - now);
      for (const control of document.querySelectorAll('#online-answers input, #online-answers button')) {
        if (control.id === 'online-stop') continue;
        if (control.disabled !== !canAnswer) control.disabled = !canAnswer;
      }
      const stop = document.getElementById('online-stop');
      if (stop) stop.disabled = !canAnswer || [...document.querySelectorAll('#online-answers input')].some(control => !control.value.trim());
    }
    const members = document.getElementById('online-members');
    if (members) {
      const items = memberList(!round);
      const signature = JSON.stringify(items.map(item => item.textContent));
      if (members.dataset.status !== signature) {
        members.replaceChildren(...items);
        members.dataset.status = signature;
      }
    }
    const reviewNow = document.getElementById('online-review-now');
    if (reviewNow) reviewNow.hidden = !allFinished(state, now);
    const reroll = document.getElementById('online-reroll');
    if (reroll) reroll.hidden = !round || now >= round.starts;
  }
  function renderRoom(force = false) {
    const revisions = state.published ? state.results.map(result => result.revision || 0).join(',') : '';
    const key = [state.code, state.current, state.published, !!closed(), state.attempt != null, !!state.round?.letter, !!state.own?.final,
      !!review, state.members[state.uid]?.ready, revisions, state.canRevise, state.management, state.canRequest, state.canCoordinate].join('|');
    if (!force && roomViewKey === key) { updateRoundStatus(); syncRoomResults(); syncCoordination(); return; }
    roomViewKey = key;
    clearViewTimers();
    const meeting = state.meta.mode === 'deferred' ? 'Partida con plazo' : 'Partida en directo';
    const roster = el('ul', { id: 'online-members' });
    const invitation = invited('invitación', inviteMessage(state.code, 'en-linea', inviteAddress()));
    const actions = [button('Actualizar', () => act(() => {}), true), button('Jugar por Internet', menu, true), back()];
    if (whose() && state.management) actions.unshift(button('Eliminar sala', () => deleteOnlineRoom(), true));
    const panels = [];
    if (!state.current) {
      panels.push(panel(el('h2', {}, 'Jugadores'), roster, invitation,
        !whose() && !state.canCoordinate && button('Estoy preparado', () => act(() => cloud.ready(state.code, true)))));
    } else if (state.published) {
      const result = state.results.at(-1);
      panels.push(panel(el('h2', {}, 'Ronda ' + result.number + ' · Letra ' + displayLetter(result.letter)),
        el('div', { id: 'online-latest-result' }), ui.resultButtons({ title: state.meta.title, ranking: state.ranking })));
      if (whose() && !state.canRevise) panels.push(panel(text('Publica las reglas de Firebase de STOP 0.2.8 para rectificar las rondas en línea.')));
      if (whose() && state.meta.league) panels.push(panel(button('Registrar en la liga', () => act(() => cloud.linkResult(state), () => notice('Resultado registrado.')), true)));
    } else if (closed()) {
      const letter = state.round.letter && text('Letra ' + displayLetter(state.round.letter));
      if (review && whose()) panels.push(panel(reviewTable()));
      else if (whose()) panels.push(panel(letter, button('Revisar ronda', () => act(async () => {
        review = { ...await cloud.review(state), roundId: state.current };
      }, renderRoom))));
      else panels.push(panel(letter, text('Ronda cerrada. El anfitrión debe revisar y publicar los puntos.')));
    } else panels.push(...roundForm());
    if (whose() && state.current && !state.published && (state.enhanced || state.deliveries)) {
      panels.push(panel(el('h2', {}, 'Entregas'), roster,
        state.round.seconds && !closed() && button('Cerrar y revisar las respuestas', () => act(async () => {
          await cloud.openReview(state);
          const next = await cloud.room(state.code);
          review = { ...await cloud.review(next), roundId: next.current };
          state = next;
        }, () => renderRoom(true)), false, { id: 'online-review-now', hidden: true })));
    }
    if (whose() && (!state.current || state.published)) panels.push(panel(el('h2', {}, 'Siguiente ronda'), scheduleForm()));
    if (state.canCoordinate) panels.push(panel(el('div', { id: 'online-coordination' })));
    else if (whose()) panels.push(panel(text('Publica las reglas de Firebase de STOP 0.2.17 para activar los avisos y la preparación entre rondas.')));
    if (whose() && state.meta.mode === 'deferred' && !state.enhanced) {
      panels.push(panel(text('Si Firebase impide abrir la ronda, comprueba que estén publicadas las reglas con turnos individuales.')));
    }
    if (whose() && !state.published && state.round && state.meta.mode === 'deferred' && !state.round.seconds && !closed()) {
      panels.push(panel(text('Esta ronda se abrió con el formato anterior. La corrección se habilita al llegar la hora límite.')));
    }
    if (state.current && !state.published && state.meta.mode === 'deferred') panels.push(panel(invitation));
    if (state.ranking.length) panels.push(panel(el('h2', {}, 'Clasificación acumulada'), el('div', { id: 'online-rank' })));
    if (state.results?.length) panels.push(el('div', { id: 'online-prior-rounds' }));
    if (whose() && state.results?.length) panels.push(el('div', { id: 'online-review-requests' }));
    if (whose() && state.results?.length && !state.canRequest) {
      panels.push(panel(text('Publica las reglas de Firebase de STOP 0.2.11 para habilitar las solicitudes de revisión en línea.')));
    }
    show(state.meta.title, meeting + ' · Código ' + state.code, ...panels, bar(actions));
    followRounds();
    if (!review) poll = setInterval(() => {
      if (!isOnlinePage()) return stopTimers();
      if (!document.hidden && !requestInProgress) void act(() => {}, () => refresh(state.code, true));
    }, state.meta.mode === 'deferred' ? (whose() ? 4000 : 12000) : state.published ? 8000 : 3000);
    if (state.current && !state.published && !closed()) ticker = setInterval(updateRoundStatus, 125);
    updateRoundStatus();
    syncRoomResults();
    syncCoordination();
  }
  function syncCoordination() {
    const output = document.getElementById('online-coordination');
    if (!output) return;
    const ready = playerReady(state.uid);
    const players = Object.entries(state.members).filter(([id]) => id !== state.meta.host)
      .map(([id, member]) => member.name + (playerReady(id) ? ' · Preparado' : ' · Pendiente'));
    const signature = JSON.stringify([upcoming(), waiting(), ready, players]);
    if (output.dataset.signature === signature) return;
    output.dataset.signature = signature;
    const send = () => act(() => cloud.roomAlert(state, upcoming()), async () => {
      await refresh(); notice('Aviso enviado.');
    });
    output.replaceChildren(el('h2', {}, waiting() ? 'Preparación · Ronda ' + Number(upcoming()) : 'Avisos de la sala'),
      ...(waiting() ? [el('ul', {}, players.map(player => el('li', {}, player)))] : []),
      bar(!whose() && waiting() && button(ready ? 'Marcar como no preparado' : 'Estoy preparado',
        () => act(() => cloud.ready(state.code, !ready, upcoming()))),
      !whose() && waiting() && button('Avisar al anfitrión', send, true, { disabled: !ready }),
      whose() && button('Recordar que quedan rondas', send, true),
      button('Activar notificaciones', ui.enableRoomNotifications, true)));
  }
  function deleteOnlineRoom(active = state) {
    const detail = active.meta.league
      ? 'Se borrarán la sala y sus rondas. Sus puntos se quitarán de la clasificación de la liga.'
      : 'Se borrarán la sala y sus rondas. Los invitados perderán el acceso.';
    ui.confirmAction('Eliminar sala', detail, () => act(() => cloud.deleteRoom(active), () => {
      forgetRecentRoom(active.code, 'Sala eliminada.');
    }));
  }
  function syncRoomResults() {
    const section = document.getElementById('online-rank');
    const signature = JSON.stringify(state.ranking);
    if (section && section.dataset.signature !== signature) {
      section.replaceChildren(ranking(state.ranking));
      section.dataset.signature = signature;
    }
    if (!state.results?.length) return;
    const rectify = whose() && state.canRevise && revise;
    const options = { requests: state.requests, send: state.canRequest && !whose() &&
      ((result, row, index, reason) => act(() => cloud.requestReview(state, result, row, index, reason))) };
    if (state.published) ui.syncLatest(document.getElementById('online-latest-result'), state.results.at(-1), rectify, options);
    ui.syncPublished(document.getElementById('online-prior-rounds'),
      state.published ? state.results.slice(0, -1) : state.results, rectify, options);
    if (state.canRequest) ui.syncReviewRequests(document.getElementById('online-review-requests'), {
      requests: state.requests, results: state.results, name: id => state.members[id]?.name || 'Jugador',
      revise, reject: item => act(() => cloud.rejectReview(state, item))
    });
    const waitingForPlayers = !state.current ? '' : state.canCoordinate
      ? pendingReadiness(state.members, state.meta.host, state.coordination?.readiness?.[upcoming()])
      : 'Publica las reglas con preparación entre rondas.';
    ui.syncRoundGate(document.getElementById('online-next-round'), document.getElementById('online-next-round-hint'),
      state.requests, waitingForPlayers);
  }
  function roundForm() {
    const stored = read(roomKey(), null);
    const controls = state.meta.categories.map((name, index) => box((stored || state.own?.values || [])[index] || '', {
      maxLength: 80, enterKeyHint: 'next', onkeydown: ui.answerKey, oninput: () => {
        const values = controls.map(control => control.value);
        write(roomKey(), values);
        clearTimeout(draftTimer);
        if (state.meta.mode === 'live' || state.round.seconds) queueDraft(values);
        const stop = document.getElementById('online-stop');
        if (stop) stop.disabled = values.some(value => !value.trim());
      }
    }));
    const submit = (final, stop = false) => {
      clearTimeout(draftTimer);
      if (requestInProgress) return notice('Espera a que termine el guardado.');
      void act(async () => {
        await cloud.submit(state, controls.map(control => control.value), { final, stop });
        if (final) notice('Respuestas entregadas.');
      });
    };
    const header = el('section', { className: 'gamebar' },
      el('div', { id: 'online-letter', className: 'letter', 'aria-label': 'Letra de la ronda' }, '—'),
      el('div', {}, el('strong', { id: 'online-round-heading' }), el('div', { id: 'online-clock' })));
    const timeLimit = state.round.seconds && text('Plazo general hasta el ' + new Date(state.round.ends).toLocaleString('es-ES') + '.');
    let input;
    if (state.round.seconds && state.attempt == null) {
      input = button('Comenzar mi turno', () => act(beginPersonalTurn), false, { id: 'online-start-attempt' });
    } else if (!state.own?.final) {
      input = el('div', { id: 'online-answers' },
        fields(state.meta.categories.map((name, index) => field(name, controls[index]))),
        bar(button('Guardar borrador', () => submit(false), true), button('Entregar', () => submit(true)),
          state.meta.mode === 'live' && state.meta.early && button('¡STOP!', () => submit(true, true), false,
            { id: 'online-stop', disabled: true })));
    }
    const reroll = whose() && state.management && bar(button('Volver a sortear', () =>
      act(() => cloud.reroll(state)), true, { id: 'online-reroll', hidden: true }));
    return timeLimit || input || reroll ? [header, panel(reroll, timeLimit, input)] : [header];
  }
  function queueDraft(values, delay = 300) {
    const code = state.code, current = state.current;
    draftTimer = setTimeout(() => {
      if (!isOnlinePage() || state.code !== code || state.current !== current || closed() || expired() || !started() || state.own?.final) return;
      if (requestInProgress) { queueDraft(values, 100); return; }
      void act(async () => { state.own = await cloud.submit(state, values); }, () => {});
    }, delay);
  }
  function reviewTable() {
    const rows = score(state.meta, review);
    const statuses = { unique: 'Única', duplicate: 'Repetida', invalid: 'Incorrecta', empty: 'Vacía' };
    return el('div', {}, el('h2', {}, 'Corregir ronda ' + Number(state.current) + ' · Letra ' + displayLetter(review.letter)),
      rows.map(row => el('section', {},
      el('h3', {}, row.name + ' · ' + ui.pointsLabel(row.total) + (row.penalized ? ' · Penalización por STOP' : '')),
      fields(row.cells.map((cell, index) => el('div', { className: 'answer-actions' },
        button(state.meta.categories[index] + ' · ' + (cell.value || '—')
          + ' · ' + ui.pointsLabel(cell.points) + ' · ' + (cell.pending ? 'Pendiente' : statuses[cell.status]), () => edit(row, index), true),
        ui.lookupLink(cell.value || cell.original, state.meta.categories[index])))))),
    button('Publicar resultados', () => act(() => cloud.publish(state, review))));
  }
  function edit(row, index) {
    const active = review;
    ui.editAnswer({ row, index, letter: active.letter, categories: state.meta.categories, strategic: state.meta.scoring === 'strategic',
      save: input => {
        const correction = correctionData(input);
        if (review !== active) throw new Error('Vuelve a abrir la corrección.');
        (active.edits[row.id] ??= {})[index] = correction;
        renderRoom(true);
        return true;
      } });
  }
  function revise(result, row, index, request) {
    const snapshot = state;
    ui.editAnswer({ row, index, letter: result.letter, categories: result.categories, strategic: snapshot.meta.scoring === 'strategic',
      save: input => act(() => cloud.revise(snapshot, result, row.id, index, input, request)) });
  }
  function createLeagueForm() {
    const name = alias(), title = box('', { required: true, maxLength: 60 });
    const kind = select([['league','Liga'], ['championship','Campeonato por puntos']], 'league');
    show('Crear liga o campeonato', '', el('form', { onsubmit: event => {
      event.preventDefault();
      let code;
      void act(async () => {
        code = await cloud.createLeague({ name: name.value, title: title.value, kind: kind.value });
        write('online-alias', name.value); write('online-league', code);
      }, () => showLeague(code));
    } }, fields(field('Tu nombre', name), field('Nombre', title), field('Formato', kind)),
    el('button', { type: 'submit' }, 'Crear')), bar(button('Volver', menu, true)));
  }
  async function showLeague(code) {
    stopTimers();
    leagueState = await cloud.league(code);
    if (!isOnlinePage()) return;
    const message = inviteMessage(code, 'liga', inviteAddress());
    const isOwner = leagueState.meta.owner === leagueState.uid;
    const archived = !!leagueState.meta.archivedAt;
    show(leagueState.meta.title, (leagueState.meta.kind === 'championship' ? 'Campeonato por puntos' : 'Liga')
      + (archived ? ' · Archivada' : '') + ' · Código ' + code, !archived && panel(invited('invitación', message)),
    panel(el('h2', {}, 'Clasificación acumulada'), text(leagueState.count + ' rondas publicadas'), ranking(leagueState.ranking),
      ui.resultButtons({ title: leagueState.meta.title, ranking: leagueState.ranking })),
    bar(isOwner && !archived && button('Crear partida de la liga', () => createRoomForm(code)),
      isOwner && !archived && leagueState.management && button('Archivar liga', () =>
        ui.confirmAction('Archivar liga', 'La clasificación seguirá disponible. La liga dejará de aceptar nuevas partidas y jugadores.',
          () => act(() => cloud.archiveLeague(leagueState), () => showLeague(code))), true),
      button('Actualizar', () => act(() => {}, () => showLeague(code)), true), button('Jugar por Internet', menu, true), back()));
  }
  return { menu, stopTimers };
}
