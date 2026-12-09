import { createRooms } from '../../public/rooms.js';

let rooms;
let saved = null;
export function start(initial) {
  rooms = createRooms({ initial, save: changes => { saved = changes; } });
}

export function request(body, token) {
  saved = null;
  let status = 200;
  let data;
  try {
    data = rooms.perform(JSON.parse(body), token);
  } catch (error) {
    status = error.status || (error instanceof SyntaxError ? 400 : 500);
    data = { error: error.status ? error.message : status === 400
      ? 'Solicitud incorrecta.' : 'No se pudo completar la operación.' };
  }
  return JSON.stringify({ status, data, saved });
}

if (typeof window !== 'undefined') {
  window.stopStart = start;
  window.stopRequest = request;
  window.stopReady = true;
}
