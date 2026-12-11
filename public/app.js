import { alphabet, categories, defaults } from './game.js';
import { read, transport, write } from './transport.js';
import { drawQr } from './qr.js';
import { recognized, similar } from './words.js';
import { onlineInterface } from './online-ui.js';
import { whatsappURL } from './cloud.js';

const $ = id => document.getElementById(id);
const main = $('main');
const dialog = $('dialog');
const prefs = { theme: 'auto', zoom: '100', sound: true, ...read('prefs', {}) };
const params = new URL(location.href).searchParams;
const invitation = params.get('sala') || '';
const onlineInvitation = params.get('en-linea') || '';
const leagueInvitation = params.get('liga') || '';
const android = navigator.userAgent.includes('OrbeSTOPAndroid');
const practiceEntry = android && params.has('practica');
const hostEntry = android && params.has('crear');
const sessionKey = practiceEntry ? 'session-practice' : 'session';
let mode = 'local', client = transport(mode), urls = [];
let session, state, screen, rendered, revision = 0, offset = 0;
let sending = false, polling = false, online = true, timer, toast, sound, previousSecond;
let memoryDraft;
function el(tag, props = {}, ...items) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key.startsWith('aria-') || key === 'role' || key === 'scope') node.setAttribute(key, value);
    else node[key] = value;
  }
  node.append(...items.flat(Infinity).filter(item => item !== false && item != null));
  return node;
}
const button = (label, action, secondary = false, props = {}) => el('button', { type: 'button', className: secondary ? 'secondary' : '', onclick: action, ...props }, label);
const bar = (...items) => el('div', { className: 'actions' }, items);
const panel = (...items) => el('section', { className: 'panel' }, items);
const fields = (...items) => el('div', { className: 'fields' }, items);
const field = (label, control) => el('label', { className: control.type === 'checkbox' ? 'field check' : 'field' }, label, control);
const box = (value, props = {}) => el('input', { value, ...props });
const number = (value, min, max) => box(value, { type: 'number', min, max, required: true });
const check = checked => el('input', { type: 'checkbox', checked });
const select = (options, current) => el('select', {}, options.map(([value, name]) => el('option', { value, selected: current === value }, name)));
const text = value => el('p', {}, value);
const back = () => button('Menú principal', menu, true);
function page(title, detail, ...items) {
  screen = 'page'; rendered = '';
  main.replaceChildren(el('h1', {}, title), el('p', { className: 'muted', hidden: !detail }, detail), ...items);
}
function onlinePage(title, detail, ...items) {
  page(title, detail, ...items);
  screen = 'online';
}
function notice(message) {
  $('notice').textContent = message;
  $('notice').hidden = false;
  clearTimeout(toast);
  toast = setTimeout(() => { $('notice').hidden = true; }, 5400);
}
function deliveryNotice(names) {
  if (!names.length) return;
  notice(names.join(', ') + (names.length === 1 ? ' ha entregado sus respuestas.' : ' han entregado sus respuestas.'));
  beep(1);
}
function answerKey(event) {
  if (event.key !== 'Enter' || event.isComposing) return;
  event.preventDefault();
  const control = event.currentTarget;
  const inputs = [...control.closest('#answers, #online-answers').querySelectorAll('input:not(:disabled)')];
  const next = inputs[inputs.indexOf(control) + 1];
  if (next) next.focus();
  else control.blur();
}
function applyPrefs() {
  document.documentElement.dataset.theme = prefs.theme === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : prefs.theme;
  document.documentElement.dataset.zoom = prefs.zoom;
  write('prefs', prefs);
}
function modal(title, ...items) {
  dialog.replaceChildren(el('h2', {}, title), ...items);
  if (!dialog.open) dialog.showModal();
}
const close = () => button('Cerrar', () => dialog.close(), true);
function preferences() {
  const theme = select([['auto','Seguir el dispositivo'], ['light','Claro'], ['dark','Oscuro']], prefs.theme);
  const zoom = select([['100','100 %'], ['115','115 %'], ['130','130 %']], prefs.zoom);
  const audio = check(prefs.sound);
  modal('Configuración', fields(field('Tema', theme), field('Tamaño de letra', zoom), field('Avisos sonoros', audio)),
    bar(button('Guardar', () => { Object.assign(prefs, { theme: theme.value, zoom: zoom.value, sound: audio.checked }); applyPrefs(); dialog.close(); }), close()));
}
function menu() {
  onlineGame.stopTimers();
  screen = 'menu'; rendered = '';
  const card = (title, detail, action) => el('article', { className: 'card' }, el('h2', {}, title), text(detail), button(title, action));
  main.replaceChildren(el('section', { className: 'hero' },
    el('div', {}, el('h1', {}, 'STOP'), el('p', { className: 'signature' }, 'By Orbe Technology'), text('Una letra para todos. ¿Cuántas palabras puedes encontrar?')),
    el('img', { src: './assets/logo.svg', alt: '' })),
  el('div', { className: 'grid' },
    card('Jugar en red local', 'Crea una sala o únete desde la misma wifi.', localMenu),
    card('Jugar por Internet', 'Partidas en directo, con plazo y ligas.', openOnline),
    card('Practicar en solitario', 'Juega a tu ritmo y revisa tus respuestas.', () => createForm('solo'))),
  panel(bar(session && state && button('Volver a la partida', showRoom), button('Historial de partidas', historyView, true), button('Estadísticas', stats, true),
    button('Configuración', preferences, true), button('Instrucciones del juego', instructions, true),
    button('Información de la aplicación', () => page('STOP', 'By Orbe Technology · 0.2.4', panel(text('Juego de palabras en español. La práctica y el historial se guardan en este navegador. En red wifi se comparte el alias que indiques.')), bar(back())), true))));
}
function instructions() {
  page('Instrucciones del juego', '', panel(el('ol', {}, [
    'Comparte el enlace, código o QR de la sala. Cada invitado marca «Estoy preparado».',
    'Espera a que salga la letra y termine la cuenta atrás. Escribe una palabra por categoría. Al cerrar se conservan los borradores que ya recibió el servidor.',
    'Con STOP anticipado, quien complete todas las categorías puede cerrar la ronda para todos.',
    'El anfitrión revisa y publica. Por defecto, las respuestas únicas valen 10, las repetidas 5 y las incorrectas o vacías 0.',
    'Gana quien acumula más puntos. Si hay empate, se puede disputar otra ronda.'
  ].map(line => el('li', {}, line)))),
  panel(el('h2', {}, 'Cómo configurar STOP'),
    text(android
      ? 'En Inicio, pulsa Crear partida en este móvil. Comparte el enlace o QR desde la sala con los teléfonos conectados a la misma wifi.'
      : 'Para jugar en la misma wifi ejecuta Iniciar-STOP.bat en el PC anfitrión. Entra por la dirección que muestra la consola y selecciona Jugar en red local → Crear partida. Comparte el enlace o QR desde la sala.'),
    text('Al crearla puedes cambiar las rondas, el tiempo, las letras, las categorías y los puntos. Guarda la selección como favorita para volver a usarla.'),
    text('En Ajustes puedes cambiar entre tema claro y oscuro, aumentar el tamaño del texto y silenciar el aviso de los últimos segundos.')), bar(back()));
}
async function localMenu() {
  page('Jugar en red local', 'Comprobando el servidor…'); screen = 'checking';
  try {
    urls = (await transport('local').info()).urls;
    if (screen !== 'checking') return;
    page('Jugar en red local', 'Conecta los dispositivos a la misma wifi.', panel(bar(button('Crear partida', () => createForm('local')), button('Unirme a una partida', () => joinForm(), true))), bar(back()));
  } catch {
    if (screen !== 'checking') return;
    page('Jugar en red local', '', panel(text('Ejecuta Iniciar-STOP.bat en el ordenador anfitrión. Abre en el navegador la dirección que aparece en la consola.'),
      text('Si otro dispositivo no entra, comprueba la wifi, el permiso de Node.js en redes privadas de Windows y que el router o punto de acceso permita la comunicación entre dispositivos.'), button('Volver a comprobar', localMenu)), bar(back()));
  }
}
function createForm(selected) {
  const favorite = { ...defaults, ...read('favorite', {}) };
  const names = [...favorite.categories];
  const alias = box(read('alias', ''), { required: true, maxLength: 24 });
  const title = box(selected === 'solo' ? 'Práctica STOP' : favorite.title, { required: true, maxLength: 40 });
  const max = number(favorite.max, 2, 16), rounds = number(favorite.rounds, 1, 27), seconds = number(favorite.seconds, 10, 300);
  const letters = box(favorite.letters, { required: true, maxLength: 48 }), excluded = box('', { maxLength: 48 });
  const unique = number(favorite.unique, 0, 100), duplicate = number(favorite.duplicate, 0, 100), invalid = number(favorite.invalid, 0, 100);
  const soleValidBonus = check(favorite.soleValidBonus);
  const repeat = check(favorite.repeat), early = check(favorite.early), hostPlays = check(favorite.hostPlays);
  const correction = select([['assisted','Semiautomática'], ['manual','Manual']], favorite.correction);
  const list = el('div');
  const available = select(categories.map(name => [name, name]), categories[0]);
  function draw() {
    list.replaceChildren(...names.map((name, i) => {
      function move(direction) {
        [names[i], names[i + direction]] = [names[i + direction], names[i]];
        draw(); list.children[i + direction].querySelector('input').focus();
      }
      return el('div', { className: 'category-row field' }, box(name, { required: true, maxLength: 40,
        'aria-label': 'Categoría ' + (i + 1), oninput: event => { names[i] = event.target.value; } }),
      button('↑', () => move(-1), true, { disabled: i === 0, 'aria-label': 'Subir categoría ' + (i + 1) }),
      button('↓', () => move(1), true, { disabled: i === names.length - 1, 'aria-label': 'Bajar categoría ' + (i + 1) }),
      button('Quitar', () => { names.splice(i, 1); draw(); }, true));
    }));
  }
  function add(name) {
    if (names.length >= 21) return notice('Puedes añadir hasta 21 categorías.');
    names.push(name); draw(); list.lastElementChild.querySelector('input').focus();
  }
  function config() {
    return { title: title.value, max: +max.value, rounds: +rounds.value, seconds: +seconds.value,
      letters: [...letters.value.toUpperCase()].filter(letter => alphabet.includes(letter) && !excluded.value.toUpperCase().includes(letter)).join(''),
      unique: +unique.value, duplicate: +duplicate.value, invalid: +invalid.value, soleValidBonus: soleValidBonus.checked,
      repeat: repeat.checked, early: early.checked, hostPlays: selected === 'solo' || hostPlays.checked, correction: correction.value,
      categories: names.map(name => name.trim()).filter(Boolean) };
  }
  draw();
  const submit = el('button', { type: 'submit' }, selected === 'solo' ? 'Empezar práctica' : 'Crear sala');
  const form = el('form', { className: 'panel', onsubmit: async event => {
    event.preventDefault();
    const values = config();
    if (!values.categories.length || !values.letters.length) return notice('Selecciona al menos una categoría y una letra.');
    submit.disabled = true;
    try {
      await enter(selected, { action: 'create', config: values, name: alias.value });
      if (selected === 'solo') await command('start');
    } catch (error) { notice(error.message); }
    finally { submit.disabled = false; }
  } }, fields(field('Tu nombre', alias), field('Nombre de la partida', title), selected !== 'solo' && field('Máximo de jugadores', max),
    field('Rondas', rounds), field('Segundos por ronda', seconds), field('Letras permitidas', letters), field('Letras excluidas', excluded),
    field('Corrección', correction), field('Puntos por única', unique), field('Puntos por repetida', duplicate), field('Puntos por vacía o incorrecta', invalid)),
  el('div', { className: 'checks' }, field('Permitir letras repetidas', repeat), field('STOP anticipado', early),
    selected !== 'solo' && field('Extra si solo hay una respuesta válida', soleValidBonus),
    selected !== 'solo' && field('El anfitrión también juega', hostPlays)), el('h2', {}, 'Categorías'), list,
  fields(field('Categorías disponibles', available)), bar(button('Añadir categoría', () => { if (!names.includes(available.value)) add(available.value); }, true),
    button('Crear categoría', () => add(''), true),
    button('Guardar como favorita', () => { if (names.length && form.reportValidity()) { write('favorite', config()); notice('Configuración favorita guardada.'); } }, true)),
  el('p', { className: 'hint' }, selected === 'local' ? 'Sala privada por código.' : 'Las respuestas se revisan al final de cada ronda.'), bar(submit, back()));
  page(selected === 'solo' ? 'Practicar en solitario' : 'Crear partida', '', form);
}
function joinForm(initial = '') {
  const alias = box(read('alias', ''), { required: true, maxLength: 24 });
  const code = box(initial, { required: true, maxLength: 10, autocapitalize: 'characters', autocomplete: 'off' });
  const submit = el('button', { type: 'submit' }, 'Entrar');
  page('Unirme a una partida', '', el('form', { className: 'panel', onsubmit: async event => {
    event.preventDefault(); submit.disabled = true;
    try { await enter('local', { action: 'join', name: alias.value, code: code.value }); }
    catch (error) { notice(error.message); }
    finally { submit.disabled = false; }
  } }, fields(field('Tu nombre', alias), field('Código de sala', code)), bar(submit, back())));
}
function adopt(next, started) {
  offset = next.now - Math.round((started + Date.now()) / 2);
  if (next.me.host && state?.code === next.code && state.round?.id === next.round?.id && next.round) {
    const arrivals = (next.delivered || []).filter(id => id !== next.me.id && !state.delivered?.includes(id));
    deliveryNotice(arrivals.map(id => next.members.find(player => player.id === id)?.name || 'Un jugador'));
  }
  state = next; online = true;
  if (state.own) revision = Math.max(revision, state.own.revision);
  persistResult();
  if (screen === 'room') renderRoom();
}
async function enter(selected, data, existing) {
  const connection = transport(selected);
  const started = Date.now();
  const response = await connection.send(data, existing?.token);
  client = connection; mode = selected; revision = 0;
  session = { code: response.state.code, token: response.token ?? existing?.token, mode };
  write(sessionKey, session);
  if (data.name) write('alias', data.name);
  adopt(response.state, started);
  if (mode === 'local') client.info().then(info => {
    urls = info.urls;
    if (screen === 'room' && state.phase === 'lobby') renderRoom(true);
  }).catch(() => {});
  showRoom();
}
async function command(action, extra = {}, sentRevision) {
  if (!session || sending) return false;
  const active = session, started = Date.now();
  sending = true;
  try {
    const response = await client.send({ action, code: active.code, ...extra }, active.token);
    if (active !== session) return false;
    if (sentRevision != null) {
      const current = draft();
      if (current?.revision <= sentRevision) {
        memoryDraft = { ...current, dirty: false };
        write(draftKey(), memoryDraft);
      }
    }
    adopt(response.state, started);
    return true;
  } catch (error) {
    if (active !== session) return false;
    if (!error.status || error.status >= 500) { online = false; updateClock(); }
    notice(error.status ? error.message : 'Se perdió la conexión. Comprueba la wifi y que el servidor esté abierto.');
    return false;
  } finally { sending = false; }
}
async function poll() {
  if (!session || sending || polling || screen !== 'room') return;
  const active = session, started = Date.now();
  polling = true;
  try {
    const original = state;
    const response = await client.send({ action: 'state', code: active.code }, active.token);
    if (session !== active || sending || state !== original) return;
    adopt(response.state, started);
    if (draft()?.dirty && canWrite()) void sendDraft();
  } catch (error) {
    if (active !== session) return;
    if ([403, 404].includes(error.status)) {
      session = state = null; write(sessionKey, null); menu(); notice(error.message);
    } else { online = false; updateClock(); }
  } finally { polling = false; }
}
function showRoom() {
  screen = 'room'; rendered = '';
  renderRoom();
  void poll();
}
function renderRoom(force = false) {
  if (!state) return;
  const key = [state.code, state.phase, state.round?.id, JSON.stringify(state.review)].join('|');
  if (!force && rendered === key) {
    if (state.phase === 'round') updateClock();
    if (state.phase === 'lobby') {
      $('members')?.replaceWith(memberList());
      const member = state.members.find(player => player.id === state.me.id);
      if ($('ready')) $('ready').textContent = member.ready ? 'Marcar como no preparado' : 'Estoy preparado';
    }
    return;
  }
  rendered = key;
  if (state.phase === 'lobby') lobby();
  if (state.phase === 'round') roundView();
  if (state.phase === 'review') reviewView();
  if (state.phase === 'results' || state.phase === 'finished') resultsView();
}
function memberList() {
  return el('ul', { id: 'members' }, state.members.map(player => el('li', {}, player.name,
    player.host ? ' · Anfitrión' : '', player.plays ? (player.ready ? ' · Preparado' : ' · Esperando') : ' · Moderador',
    player.online ? '' : ' · Sin conexión')));
}
async function copy(message) {
  try { await navigator.clipboard.writeText(message); notice('Copiado.'); }
  catch {
    const control = el('textarea', { value: message, readOnly: true, 'aria-label': 'Texto para copiar' });
    modal('Copiar', fields(field('Selecciona y copia', control)), close());
    control.select();
  }
}
function lobby() {
  const nativeAddress = /^localhost$|^127\./.test(location.hostname) ? [] : [location.origin + location.pathname];
  const addresses = urls.length ? urls : nativeAddress;
  const invitations = addresses.map(address => {
    const url = new URL(address); url.searchParams.set('sala', state.code);
    return [text(el('a', { href: url.href }, url.href)), button('Copiar enlace', () => copy(url.href), true), drawQr(url.href)];
  });
  const control = state.me.host ? button('Empezar partida', () => command('start')) :
    button(state.members.find(player => player.id === state.me.id).ready ? 'Marcar como no preparado' : 'Estoy preparado',
      () => command('ready', { ready: !state.members.find(player => player.id === state.me.id).ready }), false, { id: 'ready' });
  main.replaceChildren(el('h1', {}, state.config.title), text('Sala de espera'), panel(el('h2', {}, 'Jugadores'), memberList(), bar(control, back())),
    !state.solo ? panel(el('h2', {}, 'Invitar a jugadores'), text(['Código de sala ', el('strong', {}, state.code)]),
      addresses.length ? invitations : text('Conecta el servidor a la wifi para obtener una dirección IP para los invitados.')) : document.createTextNode(''));
}
function draftKey() { return state?.round ? 'draft:' + state.code + ':' + state.me.id + ':' + state.round.id : ''; }
function draft() {
  const key = draftKey();
  if (!key) return null;
  const stored = read(key, null);
  return memoryDraft?.key === key && memoryDraft.revision >= (stored?.revision || 0) ? memoryDraft : stored;
}
function canWrite() {
  const now = Date.now() + offset;
  return state?.phase === 'round' && state.me.plays && !state.own?.final && now >= state.round.starts && now < state.round.deadline;
}
const currentValues = () => [...document.querySelectorAll('#answers input')].map(control => control.value);
function capture() {
  memoryDraft = { key: draftKey(), values: currentValues(), dirty: true, revision: ++revision };
  write(memoryDraft.key, memoryDraft);
  clearTimeout(timer);
  const untilClose = state.round.deadline - Date.now() - offset;
  timer = setTimeout(sendDraft, untilClose <= 1000 ? 0 : 170);
  updateClock();
  return memoryDraft;
}
function sendDraft() {
  const local = draft();
  if (screen === 'room' && canWrite() && local?.dirty && !sending) {
    return command('draft', { values: local.values, round: state.round.id, revision: local.revision }, local.revision);
  }
}
async function submitAnswer(action) {
  if (!canWrite()) return;
  if (action === 'stop' && currentValues().some(value => !value.trim())) return notice('Completa todas las categorías para pulsar STOP.');
  if (sending) return notice('Se está guardando el borrador. Vuelve a pulsar en un instante.');
  const local = capture(); clearTimeout(timer);
  await command(action, { values: local.values, round: state.round.id, revision: local.revision }, local.revision);
}
function roundView() {
  const local = draft();
  if (local) revision = Math.max(revision, local.revision);
  const values = local && local.revision > (state.own?.revision ?? 0) ? local.values : state.own?.values || [];
  previousSecond = -1;
  const answersBox = state.me.plays ? panel(el('div', { id: 'answers', className: 'fields' },
    state.config.categories.map((name, i) => field(name, box(values[i] || '', { maxLength: 80, autocomplete: 'off', enterKeyHint: 'next', onkeydown: answerKey, oninput: capture })))),
    bar(button('Entregar', () => submitAnswer('submit'), true, { id: 'submit' }),
      state.config.early && button('¡STOP!', () => submitAnswer('stop'), false, { id: 'stop' })),
    el('p', { className: 'hint', id: 'draft-status', role: 'status' })) : panel(text('Podrás revisar las respuestas una vez cerrada la ronda.'));
  main.replaceChildren(el('section', { className: 'gamebar' }, el('div', { className: 'letter', id: 'letter', 'aria-label': 'Letra de la ronda' }),
    el('div', {}, el('strong', { id: 'round-status' }), el('progress', { id: 'progress', max: state.config.seconds, value: 0, 'aria-label': 'Tiempo restante' })),
    el('strong', { id: 'time', className: 'time' })), answersBox,
    ...(state.me.host && !state.solo ? [panel(el('p', { id: 'lan-deliveries' }))] : []));
  updateClock();
}
function unlockSound() {
  if (!prefs.sound || !window.AudioContext) return;
  sound ??= new AudioContext();
  if (sound.state !== 'running') void sound.resume().catch(() => {});
}
function beep(seconds) {
  if (!prefs.sound || sound?.state !== 'running') return;
  const osc = sound.createOscillator(), gain = sound.createGain(), now = sound.currentTime;
  osc.frequency.value = seconds === 1 ? 820 : 520;
  gain.gain.setValueAtTime(.09, now); gain.gain.exponentialRampToValueAtTime(.001, now + .18);
  osc.connect(gain); gain.connect(sound.destination); osc.start(now); osc.stop(now + .18);
}
function updateClock() {
  if (!$('time') || state?.phase !== 'round') return;
  const now = Date.now() + offset, intro = Math.max(0, state.round.starts - now), remain = Math.max(0, state.round.deadline - now);
  const seconds = Math.ceil((intro || remain) / 1000);
  const deliveries = $('lan-deliveries');
  if (deliveries) {
    const delivered = state.delivered || [];
    const summary = delivered.length + ' de ' + state.members.filter(player => player.plays).length + ' jugadores han entregado.';
    if (deliveries.textContent !== summary) deliveries.textContent = summary;
  }
  $('letter').textContent = intro > 3000 ? alphabet[Math.floor(now / 95) % alphabet.length] : state.round.letter;
  $('letter').classList.toggle('roulette', intro > 3000);
  $('time').textContent = seconds + ' s';
  $('round-status').textContent = intro ? (intro > 3000 ? 'Sorteando la letra' : 'Preparados') : 'Ronda ' + state.round.number;
  $('progress').value = intro ? state.config.seconds : remain / 1000;
  for (const control of document.querySelectorAll('#answers input, #submit, #stop')) control.disabled = !canWrite();
  const status = $('draft-status');
  if (status) {
    const line = !online ? 'Sin conexión. El borrador local se enviará al reconectar si sigue abierta la ronda.'
      : state.own?.final ? 'Entrega confirmada.' : draft()?.dirty ? 'Guardando borrador…'
      : state.own ? 'Borrador recibido.' : 'Las respuestas se guardan mientras escribes.';
    if (status.textContent !== line) status.textContent = line;
  }
  if (!intro && seconds !== previousSecond && seconds > 0 && seconds <= 5) beep(seconds);
  previousSecond = intro ? -1 : seconds;
}
const statuses = { unique: 'Única', duplicate: 'Repetida', invalid: 'Incorrecta', empty: 'Vacía', pending: 'Pendiente' };
function table(headers, rows) {
  return el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {},
    headers.map(name => el('th', { scope: 'col' }, name)))), el('tbody', {}, rows)));
}
function answersTable(rows, reviewing, categoryNames) {
  return table(['Jugador', ...categoryNames, 'Total'], rows.map(row => el('tr', {},
    el('th', { scope: 'row' }, row.name), row.cells.map((cell, index) => {
      let hint = '';
      if (reviewing && cell.value) {
        if (recognized(categoryNames[index], cell.value)) hint = 'En el listado';
        else if (rows.some(other => other.id !== row.id && other.cells[index].value && similar(cell.value, other.cells[index].value))) hint = 'Hay una respuesta parecida';
      }
      const code = cell.pending ? 'pending' : cell.status;
      return el('td', {}, reviewing ? button(cell.value || '—', () => editCell(row, cell, index), true) : el('div', {}, cell.value || '—'),
        el('span', { className: 'status ' + code }, statuses[code]), el('small', {}, cell.points + ' puntos'),
        cell.reason && el('small', {}, cell.reason), hint && el('small', {}, hint));
    }), el('td', {}, row.total))));
}
function editCell(row, cell, index) {
  const value = box(cell.value, { maxLength: 80 }), group = box(cell.group, { maxLength: 80 });
  const valid = check(cell.valid || !cell.value), points = box(cell.override ?? '', { type: 'number', min: 0, max: 100 });
  const reason = box(cell.reason, { maxLength: 160 }), round = state.round.id;
  modal(state.config.categories[index] + ' · ' + row.name, el('form', { onsubmit: async event => {
    event.preventDefault();
    if (await command('edit', { round, player: row.id, index, value: value.value, group: group.value, valid: valid.checked,
      points: points.value === '' ? null : Number(points.value), reason: reason.value })) dialog.close();
  } }, fields(field('Respuesta', value), field('Equivalencia', group), field('Válida', valid),
    field('Puntuación manual', points), field('Motivo', reason)),
  text('Introduce la misma equivalencia en las respuestas que deban contar como repetidas.'),
  bar(el('button', { type: 'submit' }, 'Guardar'), close())));
}
function reviewView() {
  main.replaceChildren(el('h1', {}, state.me.host ? 'Revisar ronda ' + state.round.number : 'Ronda cerrada'),
    state.me.host ? panel(text('Letra ' + state.round.letter), answersTable(state.review, true, state.config.categories),
      text(state.config.correction === 'manual' ? 'Abre las respuestas pendientes para validarlas.' : 'Pulsa una respuesta para corregirla o agruparla. Al publicar se aceptan las propuestas pendientes.'),
      button('Confirmar y publicar', () => command('publish', { round: state.round.id })))
      : panel(text('El anfitrión está revisando las respuestas. La clasificación aparecerá cuando publique los resultados.')));
}
function ranking(rows) {
  return table(['Posición', 'Jugador', 'Puntos'], rows.map(row => el('tr', {}, el('td', {}, row.place),
    el('th', { scope: 'row' }, row.name), el('td', {}, row.total))));
}
function record() {
  return { code: state.code, title: state.config.title, mode, date: new Date().toISOString(),
    ranking: state.ranking, results: state.results, player: state.me.id };
}
function persistResult() {
  if (state?.phase !== 'finished') return;
  const saved = read('history', []);
  if (saved.find(item => item.code === state.code)?.results.length === state.results.length) return;
  write('history', [record(), ...saved.filter(item => item.code !== state.code)].slice(0, 30));
}
function exportResult(item) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(item, null, 2)], { type: 'application/json' }));
  el('a', { href: url, download: 'STOP-' + item.code + '.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
async function share(item) {
  const summary = ['STOP · ' + item.title, ...item.ranking.map(row => row.place + '. ' + row.name + ' · ' + row.total + ' puntos')].join('\n');
  if (navigator.share) {
    try { await navigator.share({ title: 'STOP', text: summary }); return; }
    catch (error) { if (error.name === 'AbortError') return; }
  }
  await copy(summary);
}
function resultText(item) {
  return ['STOP · ' + item.title, ...item.ranking.map(row => row.place + '. ' + row.name + ' · ' + row.total + ' puntos')].join('\n');
}
async function shareImage(item) {
  const width = 900, rowHeight = 50;
  const rows = item.ranking.slice(0, 30);
  const extra = item.ranking.length - rows.length;
  const canvas = el('canvas', { width, height: 182 + rowHeight * Math.max(rows.length + Number(extra > 0), 1) });
  const context = canvas.getContext('2d');
  context.fillStyle = '#14191f'; context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#b4232a'; context.fillRect(0, 0, width, 105);
  context.fillStyle = '#ffffff'; context.font = 'bold 42px sans-serif'; context.fillText('STOP', 38, 51);
  context.font = '22px sans-serif'; context.fillText('By Orbe Technology', 40, 82);
  context.font = 'bold 30px sans-serif'; context.fillText(item.title, 38, 147, width - 76);
  context.font = '23px sans-serif';
  rows.forEach((row, index) => {
    const y = 188 + index * rowHeight;
    context.fillText(row.place + '. ' + row.name, 38, y, width - 250);
    context.textAlign = 'right'; context.fillText(row.total + ' puntos', width - 38, y); context.textAlign = 'left';
  });
  if (extra) context.fillText('Y ' + extra + ' participantes más', 38, 188 + rows.length * rowHeight);
  if (android) {
    if (prompt('orbe-stop:share-png', canvas.toDataURL('image/png')) !== 'ok') notice('No se pudo compartir la imagen.');
    return;
  }
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return notice('No se pudo generar la imagen.');
  const file = new File([blob], 'STOP-resultados.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Resultados STOP' }); return; }
    catch (error) { if (error.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  el('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
function resultButtons(item) {
  return bar(el('a', { href: whatsappURL(resultText(item)), target: android ? '_self' : '_blank', rel: 'noopener noreferrer' }, 'Resultados por WhatsApp'),
    button('Compartir imagen', () => shareImage(item), true));
}
const onlineGame = onlineInterface({ el, button, panel, bar, fields, field, box, select, number, text, page: onlinePage,
  back, notice, copy, read, write, ranking, modal, dialog, resultButtons, answerKey, deliveryNotice, isOnlinePage: () => screen === 'online' });
function openOnline() { onlineGame.menu(); }
function resultsView() {
  const finished = state.phase === 'finished', result = state.results.at(-1), item = record();
  const podium = finished ? el('div', { c…3853 tokens truncated…ime() >= round.ends)))) {
      letter = await access(path + '/letters/' + current);
    }
    return { code, uid: who.uid, meta, members: members || {}, rounds: rounds || {}, stops: stops || {},
      current, round: letter ? { ...round, letter } : round, own, enhanced, attempt, attempts, deliveries, earlyReview,
      results, published: published?.[current] != null, ranking: standings(results) };
  }
  async function ready(code, ready) {
    const who = await authenticate();
    await access(roomPath(code) + '/members/' + who.uid + '/ready', 'PUT', !!ready);
  }
  async function schedule(state, data) {
    const previous = state.current ? Number(state.current) : 0;
    check(previous < 28, 'Esta sala admite un máximo de 28 rondas.');
    check(!state.current || state.published, 'Publica la ronda anterior antes de abrir otra.');
    if (!state.current && state.meta.mode === 'live') {
      const members = Object.values(state.members);
      check(members.length >= 2 && members.every(player => player.ready), 'Espera a que haya al menos dos jugadores y todos estén preparados.');
    }
    const start = time() + (state.meta.mode === 'live' ? 10000 : 6000);
    const letter = clean(data.letter, 1).toUpperCase();
    check(alphabet.includes(letter) && letter.length === 1, 'Introduce una letra.');
    const end = state.meta.mode === 'deferred' ? Number(data.until) : start + 1000 * Number(data.seconds);
    check(Number.isFinite(end) && end > start && end <= state.meta.expiresAt, 'Elige un plazo válido dentro de los próximos 30 días.');
    const seconds = Number(data.seconds);
    check(Number.isInteger(seconds) && seconds >= 10 && seconds <= 300, 'La ronda debe durar de 10 a 300 segundos.');
    const key = roundKey(previous + 1);
    const path = roomPath(state.code);
    if (state.meta.mode === 'deferred') {
      check(await supportsTimedRounds(true), 'Firebase aún no permite los turnos individuales. Comprueba las reglas publicadas y vuelve a abrir la ronda.');
      check(end - start >= seconds * 1000, 'El plazo general debe permitir completar todo el tiempo de juego.');
      await access(path, 'PATCH', { ['rounds/' + key]: { starts: start, ends: end, seconds }, ['letters/' + key]: letter });
    } else await access(path + '/rounds/' + key, 'PUT', { letter, starts: start, ends: end });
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
    const rows = score(state.meta, review);
    check(state.meta.correction !== 'manual' || !rows.some(row => row.cells.some(cell => cell.pending)),
      'Valida las respuestas pendientes antes de publicar.');
    for (const row of rows) for (const cell of row.cells) cell.pending = false;
    const payload = { id: state.current, number: Number(state.current), letter: review.letter, categories: state.meta.categories, rows };
    const path = roomPath(state.code);
    const result = { payload: JSON.stringify(payload), publishedAt: serverTime };
    if (state.meta.league) {
      // The record is already durable when the league index is linked. A retry can just add that link.
      await access(path + '/results/' + state.current, 'PUT', result);
      await linkResult(state);
    } else await access(path + '/results/' + state.current, 'PUT', result);
  }
  async function linkResult(state) {
    const link = leaguePath(state.meta.league) + '/matches/' + state.code + '/' + state.current;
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
    const [meta, matches] = await Promise.all([access(path + '/meta'), access(path + '/matches')]);
    check(meta, 'No se encuentra la liga.');
    const results = [];
    for (const [room, rounds] of Object.entries(matches || {})) {
      check(roomId(room), 'La liga contiene una referencia no válida.');
      const snapshots = await access(roomPath(room) + '/results');
      for (const round of Object.keys(rounds)) if (snapshots?.[round]) results.push(JSON.parse(snapshots[round].payload));
    }
    return { code, meta, uid: (await authenticate()).uid, ranking: standings(results), count: results.length };
  }
  return { createRoom, joinRoom, room, watchRounds, ready, schedule, startAttempt, openReview, submit, review, publish, linkResult, createLeague, joinLeague, league };
}
