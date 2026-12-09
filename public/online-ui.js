import { createCloud, inviteCode, inviteMessage, whatsappURL } from './cloud.js';
import { alphabet, categories, defaults, score } from './game.js';

export function onlineInterface(ui) {
  const { el, button, panel, bar, fields, field, box, select, number, text, page, back, notice, copy,
    read, write, ranking, isOnlinePage } = ui;
  const cloud = createCloud();
  let state, leagueState, review, poll, ticker, requestInProgress, draftTimer;
  let roundsFeed, roundsRetry, pendingRoundRefresh;
  const alias = () => box(read('online-alias', ''), { required: true, maxLength: 24 });
  const whose = () => state.meta.host === state.uid;
  const inviteAddress = () => read('online-public-pwa', '') || undefined;
  const closed = () => state.round && (state.stops[state.current] || Date.now() >= state.round.ends);
  const started = () => state.round && Date.now() >= state.round.starts;
  const roomKey = () => 'online-draft:' + state.code + ':' + state.current;
  const invited = (label, message) => bar(button('Copiar ' + label, () => copy(message), true),
    el('a', { href: whatsappURL(message), target: navigator.userAgent.includes('OrbeSTOPAndroid') ? '_self' : '_blank',
      rel: 'noopener noreferrer' }, 'Compartir por WhatsApp'));

  function clearViewTimers() {
    clearInterval(poll); clearInterval(ticker); clearTimeout(draftTimer);
  }
  function stopTimers() {
    clearViewTimers();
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
    if (state.meta.mode !== 'live' || whose() || roundsFeed?.code === state.code) return;
    clearTimeout(roundsRetry);
    roundsFeed?.controller.abort();
    const code = state.code;
    const controller = new AbortController();
    roundsFeed = { code, controller };
    void cloud.watchRounds(code, () => refreshFromRoundFeed(code), controller.signal).catch(() => {})
      .finally(() => {
        if (roundsFeed?.controller !== controller) return;
        roundsRetry = setTimeout(() => {
          if (!isOnlinePage() || roundsFeed?.controller !== controller) return;
          roundsFeed = null;
          followRounds();
        }, 15000);
      });
  }
  async function act(operation, after = () => refresh()) {
    if (requestInProgress) return;
    requestInProgress = true;
    try {
      await operation();
      if (isOnlinePage()) await after();
    } catch (error) {
      const denied = [401, 403].includes(error.status);
      notice(denied ? 'Firebase no permite esta acción. Comprueba el código, el plazo y que las reglas estén publicadas.' : error.message);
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
    bar(button('Dirección pública de la PWA', setPublicPage, true), back()));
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
    const early = el('input', { type: 'checkbox', checked: true });
    const unique = number(10, 0, 100), duplicate = number(5, 0, 100), invalid = number(0, 0, 100);
    show('Crear partida en línea', '', el('form', { className: 'panel', onsubmit: event => {
      event.preventDefault();
      const names = [...[...chosen].filter(([, control]) => control.checked).map(([item]) => item), ...other.value.split(',').map(value => value.trim()).filter(Boolean)];
      if (!names.length || names.length > 21) return notice('Selecciona entre 1 y 21 categorías.');
      let code;
      void act(async () => {
        code = await cloud.createRoom({ title: title.value, name: name.value, mode: kind.value, categories: names,
          league: leagueCode, early: early.checked, correction: correction.value, unique: +unique.value, duplicate: +duplicate.value, invalid: +invalid.value });
        write('online-alias', name.value); write('online-room', code);
      }, () => refresh(code));
    } }, fields(field('Nombre de la partida', title), field('Tu nombre', name), field('Modalidad', kind),
      field('Corrección', correction), field('Única', unique), field('Repetida', duplicate), field('Incorrecta o vacía', invalid)),
    field('STOP anticipado en directo', early),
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
    if (review?.roundId !== state.current || previous?.code !== code) review = null;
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
    } }, fields(field('Letra', letter), deferred ? field('Límite de participación', end) : field('Segundos', seconds)),
    el('button', { type: 'submit' }, 'Abrir ronda'));
  }
  function renderRoom() {
    clearViewTimers();
    const meeting = state.meta.mode === 'deferred' ? 'Partida con plazo' : 'Partida en directo';
    const memberList = el('ul', {}, Object.values(state.members).map(player => el('li', {}, player.name + (player.ready ? ' · Preparado' : ''))));
    const invitation = invited('invitación', inviteMessage(state.code, 'en-linea', inviteAddress()));
    const actions = [button('Actualizar', () => act(() => {}), true), button('Jugar por Internet', menu, true), back()];
    const panels = [];
    if (!state.current) {
      panels.push(panel(el('h2', {}, 'Jugadores'), memberList, invitation,
        !whose() && button('Estoy preparado', () => act(() => cloud.ready(state.code, true)))));
    } else if (state.published) {
      const result = state.results.at(-1);
      panels.push(panel(el('h2', {}, 'Ronda ' + result.number), resultTable(result), ui.resultButtons({ title: state.meta.title, ranking: state.ranking })));
      if (whose() && state.meta.league) panels.push(panel(button('Registrar en la liga', () => act(() => cloud.linkResult(state), () => notice('Resultado registrado.')), true)));
    } else if (closed()) {
      if (whose()) panels.push(panel(review ? reviewTable() : button('Revisar ronda', () => act(async () => {
        review = { ...await cloud.review(state), roundId: state.current };
      }, renderRoom))));
      else panels.push(panel(text('Plazo cerrado. El anfitrión debe revisar y publicar los puntos.')));
    } else panels.push(roundForm());
    if (whose() && (!state.current || state.published)) panels.push(panel(el('h2', {}, 'Siguiente ronda'), scheduleForm()));
    if (state.current && !state.published && state.meta.mode === 'deferred') panels.push(panel(invitation));
    if (state.ranking.length) panels.push(panel(el('h2', {}, 'Clasificación acumulada'), ranking(state.ranking)));
    show(state.meta.title, meeting + ' · Código ' + state.code, ...panels, bar(actions));
    followRounds();
    if (!review && (!state.published || !whose())) poll = setInterval(() => {
      if (!isOnlinePage()) return stopTimers();
      if (!document.hidden && !requestInProgress) void act(() => {}, () => refresh(state.code, true));
    }, state.meta.mode === 'deferred' ? 20000 : state.published ? 8000 : 3000);
    if (state.current && !state.published && !closed()) {
      const update = () => {
        if (!isOnlinePage()) return stopTimers();
        const countdown = document.getElementById('online-clock');
        if (closed()) { renderRoom(); return; }
        if (countdown) {
          document.getElementById('online-letter').textContent = started() || state.meta.mode === 'deferred' ? state.round.letter : '—';
          const canAnswer = started() && !state.own?.final;
          countdown.textContent = !started()
            ? 'Empieza en ' + Math.ceil((state.round.starts - Date.now()) / 1000) + ' s'
            : state.meta.mode === 'deferred' ? 'Hasta el ' + new Date(state.round.ends).toLocaleString('es-ES')
            : 'Quedan ' + Math.max(0, Math.ceil((state.round.ends - Date.now()) / 1000)) + ' s';
          for (const control of document.querySelectorAll('#online-answers input, #online-answers button')) control.disabled = !canAnswer;
        }
      };
      ticker = setInterval(update, 500); update();
    }
  }
  function roundForm() {
    const stored = read(roomKey(), null);
    const controls = state.meta.categories.map((name, index) => box((stored || state.own?.values || [])[index] || '', {
      maxLength: 80, oninput: () => {
        const values = controls.map(control => control.value);
        write(roomKey(), values);
        clearTimeout(draftTimer);
        if (state.meta.mode === 'live') draftTimer = setTimeout(() => {
          if (isOnlinePage() && !requestInProgress && !closed() && started() && !state.own?.final) {
            void act(async () => { state.own = await cloud.submit(state, values); }, () => {});
          }
        }, 700);
      }
    }));
    const submit = (final, stop = false) => {
      clearTimeout(draftTimer);
      if (requestInProgress) return notice('Espera a que termine el guardado.');
      void act(() => cloud.submit(state, controls.map(control => control.value), { final, stop }));
    };
    return panel(el('h2', {}, 'Ronda ' + Number(state.current) + ' · Letra ',
      el('span', { id: 'online-letter' }, started() || state.meta.mode === 'deferred' ? state.round.letter : '—')),
      el('p', { id: 'online-clock' }),
      !started() && state.meta.mode === 'live' && el('p', {}, 'La letra se muestra al comenzar.'),
      state.own?.final ? text('Respuestas entregadas.') : el('div', { id: 'online-answers' },
        fields(state.meta.categories.map((name, index) => field(name, controls[index]))),
        bar(button('Guardar borrador', () => submit(false), true), button('Entregar', () => submit(true)),
          state.meta.early && button('¡STOP!', () => submit(true, true)))));
  }
  function resultTable(result) {
    return el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {},
      ['Jugador', ...result.categories, 'Puntos'].map(label => el('th', {}, label)))),
    el('tbody', {}, result.rows.map(row => el('tr', {}, el('td', {}, row.name),
      row.cells.map(cell => el('td', {}, (cell.value || '—') + ' · ' + cell.points, cell.reason && el('small', {}, cell.reason))),
      el('td', {}, row.total))))));
  }
  function reviewTable() {
    const rows = score(state.meta, review);
    return el('div', {}, el('h2', {}, 'Corregir respuestas'), rows.map(row => el('section', {},
      el('h3', {}, row.name + ' · ' + row.total + ' puntos'),
      fields(row.cells.map((cell, index) => button(state.meta.categories[index] + ' · ' + (cell.value || '—')
        + ' · ' + (cell.pending ? 'Pendiente' : cell.points + ' puntos'), () => edit(row, index), true))))),
    button('Publicar resultados', () => act(() => cloud.publish(state, review))));
  }
  function edit(row, index) {
    const cell = row.cells[index];
    const value = box(cell.value, { maxLength: 80 }), equivalent = box(cell.group, { maxLength: 80 });
    const notes = box(cell.reason, { maxLength: 160 }), valid = el('input', { type: 'checkbox', checked: cell.valid });
    const points = box(cell.override ?? '', { type: 'number', min: 0, max: 100, step: 1 });
    ui.modal('Corregir · ' + state.meta.categories[index], el('form', { onsubmit: event => {
      event.preventDefault();
      const correction = { value: value.value.trim(), group: equivalent.value.trim(), valid: valid.checked, reason: notes.value.trim() };
      if (correction.value && !correction.valid && !correction.reason) return notice('Explica por qué la respuesta no es válida.');
      if (points.value !== '') {
        if (!correction.reason) return notice('Explica el cambio de puntuación.');
        correction.points = Number(points.value);
      }
      review.edits[row.id] ??= {};
      review.edits[row.id][index] = correction;
      ui.dialog.close(); renderRoom();
    } }, fields(field('Respuesta', value), field('Válida', valid), field('Equivalencia', equivalent),
      field('Motivo', notes), field('Puntos manuales', points)), el('button', { type: 'submit' }, 'Guardar')));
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
    show(leagueState.meta.title, (leagueState.meta.kind === 'championship' ? 'Campeonato por puntos' : 'Liga')
      + ' · Código ' + code, panel(invited('invitación', message)),
    panel(el('h2', {}, 'Clasificación acumulada'), text(leagueState.count + ' rondas publicadas'), ranking(leagueState.ranking),
      ui.resultButtons({ title: leagueState.meta.title, ranking: leagueState.ranking })),
    bar(leagueState.meta.owner === leagueState.uid && button('Crear partida de la liga', () => createRoomForm(code)),
      button('Actualizar', () => act(() => {}, () => showLeague(code)), true), button('Jugar por Internet', menu, true), back()));
  }
  return { menu, stopTimers };
}
