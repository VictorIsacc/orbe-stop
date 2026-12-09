// QR Model 2, version 5-L, byte mode. One block of 108 data and 26 parity codewords.
const size = 37;
const degree = 26;
function multiply(a, b) {
  let result = 0;
  while (b) {
    if (b & 1) result ^= a;
    a = (a << 1) ^ (a & 128 ? 0x11d : 0);
    b >>>= 1;
  }
  return result;
}
function parity(data) {
  let polynomial = [1];
  for (let i = 0, root = 1; i < degree; i++, root = multiply(root, 2)) {
    const next = new Uint8Array(polynomial.length + 1);
    polynomial.forEach((value, j) => {
      next[j] ^= value;
      next[j + 1] ^= multiply(value, root);
    });
    polynomial = next;
  }
  const remainder = Uint8Array.from([...data, ...new Uint8Array(degree)]);
  for (let i = 0; i < data.length; i++) {
    const lead = remainder[i];
    polynomial.forEach((value, j) => { remainder[i + j] ^= multiply(value, lead); });
  }
  return remainder.slice(data.length);
}
export function matrix(value) {
  const bytes = new TextEncoder().encode(value);
  if (bytes.length > 106) return null;
  const bits = [];
  function push(value, count) {
    for (let i = count - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  }
  push(4, 4);
  push(bytes.length, 8);
  for (const byte of bytes) push(byte, 8);
  push(0, Math.min(4, 864 - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let i = 0; bits.length < 864; i++) push(i % 2 ? 17 : 236, 8);
  const data = Array.from({ length: 108 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((a, b) => a * 2 + b, 0));
  for (const byte of parity(data)) push(byte, 8);
  const grid = Array.from({ length: size }, () => Array(size).fill(null));
  function set(x, y, dark) { if (x >= 0 && x < size && y >= 0 && y < size) grid[y][x] = Number(dark); }
  for (let i = 0; i < size; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      set(cx + dx, cy + dy, d !== 2 && d !== 4);
    }
  }
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    set(30 + dx, 30 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const formatBit = bit => (0x77c4 >>> bit) & 1; // Level L, mask 0.
  for (let i = 0; i <= 5; i++) set(8, i, formatBit(i));
  set(8, 7, formatBit(6)); set(8, 8, formatBit(7)); set(7, 8, formatBit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, formatBit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, formatBit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, formatBit(i));
  set(8, size - 8, 1);
  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const y = ((right + 1) & 2) === 0 ? size - 1 - i : i;
      for (let x = right; x >= right - 1; x--) {
        if (grid[y][x] === null) grid[y][x] = (bits[index++] || 0) ^ ((x + y) % 2 === 0);
      }
    }
  }
  return grid;
}
export function drawQr(value) {
  const grid = matrix(value);
  if (!grid) return null;
  const canvas = document.createElement('canvas');
  canvas.className = 'qrcode';
  canvas.width = canvas.height = (size + 8) * 5;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Código QR para unirse a la partida');
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000';
  grid.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) context.fillRect((x + 4) * 5, (y + 4) * 5, 5, 5);
  }));
  return canvas;
}