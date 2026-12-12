import { createRooms } from './rooms.js?v=0.2.10';

export function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem('orbe-stop:' + key)) ?? fallback; }
  catch { return fallback; }
}
export function write(key, value) {
  try { localStorage.setItem('orbe-stop:' + key, JSON.stringify(value)); return true; }
  catch { return false; }
}

const solo = createRooms({
  initial: read('solo-rooms', []).filter(room => room.phase !== 'finished'),
  save: rooms => write('solo-rooms', rooms.filter(room => room.phase !== 'finished'))
});
export function transport(mode) {
  if (mode === 'solo') return {
    info: async () => ({ urls: [] }),
    send: async (data, token) => solo.perform({ ...data, solo: true }, token)
  };
  return {
    async info() {
      const result = await fetch('./api/info', { signal: AbortSignal.timeout(3000), cache: 'no-store' });
      if (!result.ok || !result.headers.get('content-type')?.includes('application/json')) throw new Error('Abre STOP desde el servidor local de Windows. Usa la dirección que aparece al ejecutar Iniciar-STOP.bat.');
      return result.json();
    },
    async send(data, token) {
      const response = await fetch('./api/room', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
        body: JSON.stringify(data), signal: AbortSignal.timeout(4000), cache: 'no-store'
      });
      const result = await response.json();
      if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
      return result;
    }
  };
}
