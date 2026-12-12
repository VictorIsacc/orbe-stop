import { alphabet, categories, defaults, displayLetter, rouletteLetter } from './game.js?v=0.2.8';
import { read, transport, write } from './transport.js?v=0.2.10';
import { drawQr } from './qr.js';
import { recognized, similar } from './words.js';
import { onlineInterface } from './online-ui.js?v=0.2.10';
import { whatsappURL } from './cloud.js?v=0.2.10';
import { playCountdown, playDelivery } from './sounds.js';
import { localInvitationTarget, localShareLink } from './lan-invite.js';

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
let sending = false, polling = false, online = true, timer, toast, sound;
let warningClock, warningSecond, deliverySoundUntil = 0, previewSoundUntil = 0, stopVoice, redrawUntil = 0;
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
function notice(message, heading) {
  const banner = $('notice');
  banner.replaceChildren(...(heading ? [el('strong', {}, heading), el('br')] : []), message);
  banner.hidden = false;
  clearTimeout(toast);
  toast = setTimeout(() => { banner.hidden = true; }, heading ? 8000 : 5400);
}
function deliveryNotice(names) {
  if (!names.length) return;
  notice(names.join(', ') + (names.length === 1 ? ' ha entregado sus respuestas.' : ' han entregado sus respuestas.'), 'Respuestas recibidas');
  if (!prefs.sound || sound?.state !== 'running' || sound.currentTime < deliverySoundUntil) return;
  deliverySoundUntil = playDelivery(sound);
}
function stopAnnouncement(name) {
  const signal = el('dialog', { className: 'stop-overlay', oncancel: event => event.preventDefault() },
    el('div', { role: 'status' }, el('p', { className: 'stop-caption' }, 'STOP by Orbe Technology'),
      el('strong', { className: 'stop-octagon', 'aria-hidden': 'true' }, el('span', {}, 'STOP')),
      el('h2', {}, '¡Ronda finalizada!'), text(name + ' ha pulsado STOP'),
      el('p', { className: 'stop-caption' }, 'Preparando la corrección…')));
  document.body.append(signal);
  signal.showModal();
  const dismiss = setTimeout(() => signal.remove(), 3000);
  if (prefs.sound && sound?.state === 'running') {
    void stopVoice?.then(buffer => {
      if (!buffer || !prefs.sound || !signal.isConnected || sound.state !== 'running') return;
      const source = sound.createBufferSource();
      source.buffer = buffer;
      source.connect(sound.destination);
      clearTimeout(dismiss);
      setTimeout(() => signal.remove(), Math.max(3000, Math.ceil(buffer.duration * 1000)));
      source.start();
    });
  }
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
function confirmAction(title, detail, action) {
  modal(title, text(detail), bar(button(title, () => { dialog.close(); void action(); }), close()));
}
function preferences() {
  const theme = select([['auto','Seguir el dispositivo'], ['light','Claro'], ['dark','Oscuro']], prefs.theme);
  const zoom = select([['100','100 %'], ['115','115 %'], ['130','130 %']], prefs.zoom);
  const audio = check(prefs.sound);
  const feedback = el('p', { role: 'status' });
  const preview = button('Probar sonido', async () => {
    try {
      await activateSound();
      if (sound?.state !== 'running') throw new Error('Audio no disponible');
      if (sound.currentTime < previewSoundUntil) return;
      const afterDelivery = playDelivery(sound);
      for (let second = 5; second >= 1; second--) {
        previewSoundUntil = playCountdown(sound, second, afterDelivery + .4 + (5 - second));
      }
      feedback.textContent = 'Suenan cuatro notas de entrega, seguidas de la cuenta atrás de cinco segundos.';
    } catch {
      feedback.textContent = 'No se pudo iniciar el sonido. Comprueba el volumen multimedia del dispositivo.';
    }
  }, true);
  modal('Configuración', fields(field('Tema', theme), field('Tamaño de letra', zoom), field('Avisos sonoros', audio)),
    bar(button('Guardar', () => { Object.assign(prefs, { theme: theme.value, zoom: zoom.value, sound: audio.checked }); applyPrefs(); dialog.close(); }),
      preview, close()), feedback);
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
    !android && button('Descargar APK para Android', downloadAndroid),
    button('Información de la aplicación', () => page('STOP', 'By Orbe Technology · 0.2.10', panel(text('Juego de palabras en español. La práctica y el historial se guardan en este navegador. En red wifi se comparte el alias que indiques.')), bar(back())), true))));
}
function instructions() {
  page('Instrucciones del juego', '', panel(el('ol', {}, [
    'Comparte el enlace, código o QR de la sala. Cada invitado marca «Estoy preparado».',
    'Espera a que salga la letra y termine la cuenta atrás. Escribe una palabra por categoría. Al cerrar se conservan los borradores que ya recibió el servidor.',
    'Con STOP anticipado, quien complete todas las categorías puede cerrar la ronda para todos. Si comete un error, obtiene cero puntos en toda la ronda.',
    'El anfitrión revisa y publica. En puntuación clásica, por defecto las únicas valen 10, las repetidas 5 y las incorrectas o vacías 0.',
    'En puntuación estratégica, cada categoría tiene 10 puntos por jugador. Las repetidas válidas reciben 5 cada una y las únicas válidas se reparten lo que queda.',
    'Gana quien acumula más puntos. Si hay empate, se puede disputar otra ronda.'
  ].map(line => el('li', {}, line)))),
  panel(el('h2', {}, 'Cómo configurar STOP'),
    text(android
      ? 'En Inicio, pulsa Crear partida en este móvil. Comparte el enlace o QR desde la sala con los teléfonos conectados a la misma wifi.'
      : 'Para jugar en la misma wifi ejecuta Iniciar-STOP.bat en el PC anfitrión. Entra por la dirección que muestra la consola y selecciona Jugar en red local → Crear partida. Comparte el enlace o QR desde la sala.'),
    text('Al crearla puedes cambiar las rondas, el tiempo, las letras, las categorías y los puntos. Guarda la selección como favorita para volver a usarla.'),
    text('En Ajustes puedes cambiar entre tema claro y oscuro, aumentar el tamaño del texto y silenciar el aviso de los últimos segundos.')), bar(back()));
}
function downloadAndroid() {
  const file = 'https://victorisacc.github.io/orbe-stop/descargas/STOP-Android.apk';
  page('STOP para Android', 'Instalador firmado de Orbe Technology · 0.2.10',
    panel(el('h2', {}, 'Instalar el APK'), el('ol', {},
      el('li', {}, 'Descarga el archivo desde esta página y ábrelo en el móvil Android.'),
      el('li', {}, 'Si Android lo solicita, abre Ajustes y activa «Permitir desde esta fuente» para el navegador o gestor desde el que abriste el archivo. Vuelve al instalador y confirma.'),
      el('li', {}, 'Puedes retirar ese permiso en Ajustes después de instalar STOP.')),
    bar(el('a', { href: file, download: 'STOP-Android.apk', className: 'local-invite-link' }, 'Descargar STOP-Android.apk'),
      el('a', { href: 'https://support.google.com/pixelphone/answer/7391672?hl=es', target: '_blank', rel: 'noopener noreferrer' }, 'Ayuda de Android'))),
    panel(el('h2', {}, 'Jugar en red local'),
      el('ol', {}, el('li', {}, 'Conectad los dispositivos a la misma wifi.'),
        el('li', {}, 'En el Android anfitrión, abre STOP y pulsa «Crear partida en este móvil». Déjalo abierto durante la partida.'),
        el('li', {}, 'Los invitados escanean el QR o abren el enlace de la sala en su navegador. Si no tenéis Internet, usad el QR o la dirección local directa.'),
        el('li', {}, 'Cuando todos marquen «Estoy preparado», el anfitrión pulsa «Empezar partida».')),
      button('Reglas del juego', instructions, true)), bar(back()));
}
async function localMenu() {
  page('Jugar en red local', 'Comprobando el servidor…'); screen = 'checking';
  try {
    urls = (await transport('local').info()).urls;
    if (screen !== 'checking') return;
    page('Jugar en red local', 'Conecta los dispositivos a la misma wifi.', panel(bar(button('Crear partida', () => createForm('local')), button('Unirme a una partida', () => joinForm(), true))), bar(back()));
  } catch {
    if (screen !== 'checking') return;
    page('Jugar en red local', '', panel(text('Para unirte, abre el enlace de la sala o escanea el QR desde la misma wifi.'),
      text('Para crear la sala desde Android, abre el APK y pulsa «Crear partida en este móvil». Si el anfitrión es un PC con Windows, ejecuta Iniciar-STOP.bat y abre la dirección que indica la consola.'),
      button('Volver a comprobar', localMenu)), bar(back()));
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
  const scoring = select([['classic','Clásica'], ['strategic','Estratégica']], favorite.scoring || 'classic');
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
      scoring: scoring.value, categories: names.map(name => name.trim()).filter(Boolean) };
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
    field('Corrección', correction), field('Puntuación', scoring), field('Puntos por única (clásica)', unique),
    field('Puntos por repetida (clásica)', duplicate), field('Puntos por vacía o incorrecta (clásica)', invalid)),
  el('div', { className: 'checks' }, field('Permitir letras repetidas', repeat), field('STOP anticipado', early),
    selected !== 'solo' && field('Extra si solo hay una respuesta válida (clásica)', soleValidBonus),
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
  if (state?.code === next.code && next.round?.stoppedBy && next.round.id === state.round?.id && !state.round.stoppedBy) {
    stopAnnouncement(next.members.find(player => player.id === next.round.stoppedBy)?.name || 'Un jugador');
  }
  if (state?.code !== next.code || state?.round?.id !== next.round?.id) redrawUntil = 0;
  else if (next.round && state.round.letter !== next.round.letter) redrawUntil = Math.min(next.round.starts, next.now + 900);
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
    if (response.deleted) {
      session = state = null;
      write(sessionKey, null);
      menu();
      notice('Sala eliminada.');
      return true;
    }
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
  const showingResults = state.phase === 'results' || state.phase === 'finished';
  const versions = state.results.map(result => result.revision || 0).join(',');
  const key = [state.code, state.phase, state.round?.id, JSON.stringify(state.review), showingResults ? versions : ''].join('|');
  if (!force && rendered === key) {
    if (state.phase === 'round') updateClock();
    syncLocalRounds();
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
  syncLocalRounds();
  if (state.me.host && !state.solo) main.append(bar(button('Eliminar sala', () =>
    confirmAction('Eliminar sala', 'Se borrarán las rondas guardadas en esta sala. Los invitados perderán el acceso.', () => command('delete')), true)));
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
  const nativeAddress = location.protocol === 'http:' && !/^localhost$|^127\./.test(location.hostname)
    ? [location.origin + location.pathname] : [];
  const addresses = urls.length ? urls : nativeAddress;
  const invitations = addresses.map(address => {
    const url = new URL(address); url.searchParams.set('sala', state.code);
    const share = state.me.host && localShareLink(url);
    return [text(el('a', { href: url.href }, url.href)), bar(
      share && (android
        ? button('Compartir por WhatsApp', () => {
          if (prompt('orbe-stop:share-local', share) !== 'ok') notice('No se pudo abrir WhatsApp. Puedes copiar el enlace local o usar el QR.');
        })
        : el('a', { href: whatsappURL(share), target: '_blank', rel: 'noopener noreferrer' }, 'Compartir por WhatsApp')),
      button('Copiar enlace', () => copy(url.href), true)), drawQr(url.href)];
  });
  const control = state.me.host ? button('Empezar partida', () => command('start')) :
    button(state.members.find(player => player.id === state.me.id).ready ? 'Marcar como no preparado' : 'Estoy preparado',
      () => command('ready', { ready: !state.members.find(player => player.id === state.me.id).ready }), false, { id: 'ready' });
  main.replaceChildren(el('h1', {}, state.config.title), text('Sala de espera'), panel(el('h2', {}, 'Jugadores'), memberList(), bar(control, back())),
    !state.solo ? panel(el('h2', {}, 'Invitar a jugadores'), text(['Código de sala ', el('strong', {}, state.code)]),
      addresses.length ? invitations : text('Conecta el servidor a la wifi para obtener una dirección IP para los invitados.')) : document.createTextNode(''));
}
function openLocalInvitation() {
  const target = localInvitationTarget(location.hash);
  page('Invitación de STOP', target ? 'Conéctate a la misma wifi que el anfitrión.' : 'Pide al anfitrión un enlace nuevo.',
    target && panel(bar(el('a', { className: 'local-invite-link', href: target, referrerPolicy: 'no-referrer' }, 'Abrir partida local')),
      text('Si no abre, comprueba que STOP siga abierto en el dispositivo anfitrión.')), bar(back()));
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
  const answersBox = state.me.plays ? panel(el('div', { id: 'answers', className: 'fields' },
    state.config.categories.map((name, i) => field(name, box(values[i] || '', { maxLength: 80, autocomplete: 'off', enterKeyHint: 'next', onkeydown: answerKey, oninput: capture })))),
    bar(button('Entregar', () => submitAnswer('submit'), true, { id: 'submit' }),
      state.config.early && button('¡STOP!', () => submitAnswer('stop'), false, { id: 'stop' })),
    el('p', { className: 'hint', id: 'draft-status', role: 'status' })) : panel(text('Podrás revisar las respuestas una vez cerrada la ronda.'));
  main.replaceChildren(el('section', { className: 'gamebar' }, el('div', { className: 'letter', id: 'letter', 'aria-label': 'Letra de la ronda' }),
    el('div', {}, el('strong', { id: 'round-status' }), el('progress', { id: 'progress', max: state.config.seconds, value: 0, 'aria-label': 'Tiempo restante' })),
    el('strong', { id: 'time', className: 'time' })), state.me.host && bar(button('Volver a sortear',
      () => command('reroll', { round: state.round.id }), true, { id: 'lan-reroll', hidden: true })), answersBox,
    ...(state.me.host && !state.solo ? [panel(el('p', { id: 'lan-deliveries' }))] : []), el('div', { id: 'lan-prior-rounds' }));
  updateClock();
}
async function activateSound() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  sound ??= new Audio();
  stopVoice ??= fetch('./assets/stop.wav?v=4').then(response => response.ok ? response.arrayBuffer() : null)
    .then(bytes => bytes && sound.decodeAudioData(bytes)).catch(() => null);
  if (sound.state !== 'running') await sound.resume();
}
function unlockSound() {
  if (prefs.sound) void activateSound().catch(() => {});
}
function countdownWarning(clock, seconds) {
  if (seconds < 1 || seconds > 5 || (warningClock === clock && warningSecond <= seconds)) return;
  if (!prefs.sound || sound?.state !== 'running') return;
  warningClock = clock;
  warningSecond = seconds;
  playCountdown(sound, seconds);
}
function updateClock() {
  if (!$('time') || state?.phase !== 'round') return;
  const now = Date.now() + offset, intro = Math.max(0, state.round.starts - now), remain = Math.max(0, state.round.deadline - now);
  const spinning = intro > 3000 || (intro > 0 && now < redrawUntil);
  const seconds = Math.ceil((intro || remain) / 1000);
  const deliveries = $('lan-deliveries');
  if (deliveries) {
    const delivered = state.delivered || [];
    const summary = delivered.length + ' de ' + state.members.filter(player => player.plays).length + ' jugadores han entregado.';
    if (deliveries.textContent !== summary) deliveries.textContent = summary;
  }
  $('letter').textContent = spinning ? rouletteLetter(now) : state.round.letter;
  $('letter').classList.toggle('roulette', spinning);
  $('letter').classList.toggle('revealed', !spinning);
  $('time').textContent = seconds + ' s';
  const letterName = displayLetter(state.round.letter);
  const letterHint = !spinning && letterName !== state.round.letter ? ' · ' + letterName : '';
  $('round-status').textContent = (intro ? (spinning ? 'Sorteando la letra' : 'Preparados') : 'Ronda ' + state.round.number) + letterHint;
  if ($('lan-reroll')) $('lan-reroll').hidden = !intro;
  $('progress').value = intro ? state.config.seconds : remain / 1000;
  const writing = canWrite();
  for (const control of document.querySelectorAll('#answers input, #submit')) control.disabled = !writing;
  if ($('stop')) $('stop').disabled = !writing || currentValues().some(value => !value.trim());
  const status = $('draft-status');
  if (status) {
    const line = !online ? 'Sin conexión. El borrador local se enviará al reconectar si sigue abierta la ronda.'
      : state.own?.final ? 'Entrega confirmada.' : draft()?.dirty ? 'Guardando borrador…'
      : state.own ? 'Borrador recibido.' : 'Las respuestas se guardan mientras escribes.';
    if (status.textContent !== line) status.textContent = line;
  }
  if (!intro) countdownWarning('local:' + state.round.deadline, seconds);
}
const statuses = { unique: 'Única', duplicate: 'Repetida', invalid: 'Incorrecta', empty: 'Vacía', pending: 'Pendiente' };
function table(headers, rows) {
  return el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {},
    headers.map(name => el('th', { scope: 'col' }, name)))), el('tbody', {}, rows)));
}
const pointsLabel = points => points.toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' puntos';
function lookupLink(value, category) {
  if (!value) return null;
  const url = new URL('https://www.google.com/search');
  url.searchParams.set('q', value + ' ' + category);
  return el('a', { className: 'answer-lookup', href: url.href, target: android ? '_self' : '_blank',
    rel: 'noopener noreferrer', 'aria-label': 'Buscar en Google: ' + value + ' · ' + category }, '🔍');
}
function answersTable(rows, reviewing, categoryNames, onEdit) {
  return table(['Jugador', ...categoryNames, 'Total'], rows.map(row => el('tr', {},
    el('th', { scope: 'row' }, row.name), row.cells.map((cell, index) => {
      let hint = '';
      if (reviewing && cell.value) {
        if (recognized(categoryNames[index], cell.value)) hint = 'En el listado';
        else if (rows.some(other => other.id !== row.id && other.cells[index].value && similar(cell.value, other.cells[index].value))) hint = 'Hay una respuesta parecida';
      }
      const code = cell.pending ? 'pending' : cell.status;
      return el('td', {}, el('div', { className: 'answer-actions' },
        reviewing ? button(cell.value || '—', () => editCell(row, index), true) : el('span', {}, cell.value || '—'),
        lookupLink(cell.value || cell.original, categoryNames[index]),
        onEdit && button('Rectificar', () => onEdit(row, index), true, { 'aria-label': 'Rectificar ' + categoryNames[index] + ' de ' + row.name })),
        el('span', { className: 'status ' + code }, statuses[code]), el('small', {}, pointsLabel(cell.points)),
        cell.bonus && el('small', {}, '+' + pointsLabel(cell.bonus) + ' por ser la única válida'),
        cell.reason && el('small', {}, cell.reason), hint && el('small', {}, hint));
    }), el('td', {}, row.total, row.penalized && el('small', {}, 'Penalización por STOP')))));
}
function editAnswer({ row, index, categories: names, letter, strategic, save }) {
  const cell = row.cells[index];
  const value = box(cell.value, { maxLength: 80 }), group = box(cell.group, { maxLength: 80 });
  const valid = check(cell.valid || !cell.value), points = box(cell.override ?? '', { type: 'number', min: 0, max: 100 });
  points.disabled = !valid.checked;
  valid.addEventListener('change', () => { points.disabled = !valid.checked; });
  const reason = box(cell.reason, { maxLength: 160 });
  modal(names[index] + ' · ' + row.name,
    text('Letra ' + displayLetter(letter) + ' · Puntuación actual: ' + pointsLabel(cell.points)),
    cell.original && cell.original !== cell.value && text('Respuesta original: ' + cell.original),
    lookupLink(cell.value || cell.original, names[index]),
    el('form', { onsubmit: async event => {
    event.preventDefault();
    try {
      if (await save({ player: row.id, index, value: value.value, group: group.value, valid: valid.checked,
        points: strategic || !valid.checked || points.value === '' ? null : Number(points.value),
        reason: valid.checked && !cell.valid && reason.value === cell.reason ? '' : reason.value })) dialog.close();
    } catch (error) { notice(error.message); }
  } }, fields(field('Respuesta', value), field('Equivalencia', group), field('Válida', valid),
    !strategic && field('Puntuación manual', points), field('Motivo', reason)),
  text('Una respuesta marcada como incorrecta vale 0 puntos. Introduce la misma equivalencia en las respuestas que deban contar como repetidas.'),
  bar(el('button', { type: 'submit' }, 'Guardar'), close())));
}
function editCell(row, index) {
  const { id, letter } = state.round;
  editAnswer({ row, index, letter, categories: state.config.categories, strategic: state.config.scoring === 'strategic',
    save: input => command('edit', { ...input, round: id }) });
}
function reviseLocal(result, row, index) {
  editAnswer({ row, index, letter: result.letter, categories: result.categories, strategic: state.config.scoring === 'strategic',
    save: input => command('revise-result', { ...input, round: result.id, revision: result.revision || 0 }) });
}
const publishedTable = (result, rectify) => answersTable(result.rows, false, result.categories,
  rectify && ((row, index) => rectify(result, row, index)));
function syncPublished(target, results, rectify) {
  if (!target || !results.length) return;
  const signature = results.map(result => result.id + ':' + (result.revision || 0)).join('|') + Boolean(rectify);
  if (target.dataset.signature === signature) return;
  const current = target.querySelector('select')?.value || results.at(-1).id;
  const expanded = target.querySelector('details')?.open || false;
  const choice = select(results.map(result => [result.id, 'Ronda ' + result.number + ' · ' + displayLetter(result.letter)]), current);
  const content = el('div');
  const detail = el('details', { open: expanded }, el('summary', {}, 'Rondas anteriores'), field('Ronda', choice), content);
  function showResult() {
    const result = results.find(item => item.id === choice.value) || results.at(-1);
    content.replaceChildren(publishedTable(result, rectify));
  }
  choice.addEventListener('change', showResult);
  detail.addEventListener('toggle', () => { if (detail.open && !content.childElementCount) showResult(); });
  if (expanded) showResult();
  target.dataset.signature = signature;
  target.replaceChildren(detail);
}
function syncLocalRounds() {
  const results = ['results', 'finished'].includes(state.phase) ? state.results.slice(0, -1) : state.results;
  syncPublished($('lan-prior-rounds'), results, state.me.host && reviseLocal);
}
function reviewView() {
  main.replaceChildren(el('h1', {}, state.me.host ? 'Revisar ronda ' + state.round.number : 'Ronda cerrada'),
    text('Letra ' + displayLetter(state.round.letter)),
    state.me.host ? panel(answersTable(state.review, true, state.config.categories),
      text(state.config.correction === 'manual' ? 'Abre las respuestas pendientes para validarlas.' : 'Pulsa una respuesta para corregirla o agruparla. Al publicar se aceptan las propuestas pendientes.'),
      button('Confirmar y publicar', () => command('publish', { round: state.round.id })))
      : panel(text('El anfitrión está revisando las respuestas. La clasificación aparecerá cuando publique los resultados.')),
    el('div', { id: 'lan-prior-rounds' }));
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
  const previous = saved.find(item => item.code === state.code)?.results;
  if (previous?.length === state.results.length && previous.every((result, index) =>
    (result.revision || 0) === (state.results[index].revision || 0))) return;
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
  back, notice, copy, read, write, ranking, modal, dialog, resultButtons, answerKey, deliveryNotice, countdownWarning,
  lookupLink, editAnswer, publishedTable, syncPublished, stopAnnouncement, pointsLabel, confirmAction,
  isOnlinePage: () => screen === 'online' });
function openOnline() { onlineGame.menu(); }
function resultsView() {
  const finished = state.phase === 'finished', result = state.results.at(-1), item = record();
  const podium = finished ? el('div', { className: 'podium' }, state.ranking.filter(row => row.place <= 3).map(row =>
    el('article', {}, el('strong', {}, row.place + '. ' + row.name), text(row.total + ' puntos')))) : null;
  const self = result.rows.find(row => row.id === state.me.id), place = state.ranking.find(row => row.id === state.me.id);
  main.replaceChildren(el('h1', {}, finished ? 'Clasificación final' : 'Resultados de la ronda ' + result.number),
    self && text(self.total + ' puntos en la ronda · ' + place.total + ' acumulados · Puesto ' + place.place),
    ...(podium ? [podium] : []), panel(el('h2', {}, 'Clasificación general'), ranking(state.ranking)),
    panel(el('h2', {}, 'Respuestas · Ronda ' + result.number + ' · Letra ' + displayLetter(result.letter)), publishedTable(result, state.me.host && reviseLocal)),
    el('div', { id: 'lan-prior-rounds' }),
    resultButtons(item),
    bar(state.me.host && (!finished || state.canTiebreak) && button(finished ? 'Jugar desempate' : 'Siguiente ronda', () => command('next')),
      button('Exportar JSON', () => exportResult(item), true), button('Compartir', () => share(item), true), back()));
}
function historyView() {
  const saved = read('history', []);
  page('Historial de partidas', 'Partidas terminadas en este navegador.', panel(
    saved.length ? saved.map(item => panel(el('h2', {}, item.title), text(new Date(item.date).toLocaleString('es-ES')),
      ranking(item.ranking), bar(button('Exportar JSON', () => exportResult(item), true), button('Compartir', () => share(item), true)))) :
      text('Todavía no hay partidas guardadas.')), bar(back()));
}
function stats() {
  const played = read('history', []).map(item => ({ item, row: item.ranking.find(row => row.id === item.player) })).filter(({ row }) => row);
  const rounds = played.reduce((sum, { item }) => sum + item.results.length, 0), total = played.reduce((sum, { row }) => sum + row.total, 0);
  page('Estadísticas', 'Datos del historial de este navegador.', panel(el('ul', {}, [
    'Partidas jugadas · ' + played.length, 'Rondas · ' + rounds, 'Puntos · ' + total,
    'Media por ronda · ' + (rounds ? (total / rounds).toLocaleString('es-ES', { maximumFractionDigits: 1 }) : '0')
  ].map(line => el('li', {}, line)))), bar(back()));
}
$('home').addEventListener('click', menu);
$('settings').addEventListener('click', preferences);
$('theme').addEventListener('click', () => {
  prefs.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; applyPrefs();
});
document.addEventListener('click', unlockSound, { passive: true });
document.addEventListener('keydown', unlockSound, { passive: true });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void sendDraft(); else void poll(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyPrefs);
setInterval(poll, 750);
setInterval(updateClock, 100);
applyPrefs();
if (window.isSecureContext && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
    .catch(error => console.warn('Modo sin conexión:', error.message));
}
const saved = read(sessionKey, null);
if (location.hash.startsWith('#wifi=')) {
  openLocalInvitation();
} else if (onlineInvitation || leagueInvitation || android && params.has('online')) {
  onlineGame.menu(onlineInvitation, leagueInvitation);
} else if (saved && (!invitation || saved.code === invitation.toUpperCase())) {
  menu();
  enter(saved.mode, { action: 'state', code: saved.code }, saved).catch(() => {
    if (invitation) joinForm(invitation);
    else if (practiceEntry) createForm('solo');
    else if (hostEntry) createForm('local');
    else notice('No se pudo recuperar la última partida. Comprueba que el servidor esté abierto.');
  });
} else if (invitation) joinForm(invitation);
else if (practiceEntry) createForm('solo');
else if (hostEntry) createForm('local');
else menu();
