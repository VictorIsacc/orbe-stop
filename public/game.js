export const categories = ['Nombre', 'Apellido', 'Ciudad', 'País', 'Animal', 'Fruta', 'Verdura', 'Comida', 'Bebida', 'Objeto o cosa', 'Profesión', 'Color', 'Marca comercial', 'Marca de automóvil', 'Deporte', 'Planta', 'Película', 'Serie', 'Cantante', 'Personaje famoso', 'Personaje ficticio'];
export const alphabet = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
export const defaults = {
  title: 'Partida STOP', max: 8, rounds: 5, seconds: 60,
  categories: ['Ciudad', 'Animal', 'Fruta', 'Comida', 'Objeto o cosa'],
  letters: 'ABCDEFGHILMNOPRSTUV', repeat: false, early: true,
  unique: 10, duplicate: 5, invalid: 0, hostPlays: true, correction: 'assisted', soleValidBonus: false
};
export const roundClosed = (round, now) => now >= round.deadline;
export const displayLetter = letter => ({ I: 'I (i latina)', L: 'L (ele)' }[letter] || letter);
export const rouletteLetter = now => alphabet[Math.floor(now / 95) % alphabet.length];
export const clean = (value, limit = 80) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
export function normalize(value) {
  return value.trim().toLocaleLowerCase('es-ES').replace(/\s+/gu, ' ')
    .normalize('NFD').replace(/n\u0303/gu, 'ñ').replace(/\p{M}/gu, '').normalize('NFC');
}
const bounded = (value, min, max, fallback) => Number.isInteger(value) && value >= min && value <= max ? value : fallback;
export function settings(input = {}) {
  const values = Array.isArray(input.categories) ? input.categories.map(value => clean(value, 40)).filter(Boolean) : [];
  const selected = [...new Map(values.map(value => [normalize(value), value])).values()].slice(0, 21);
  const letters = [...new Set([...clean(input.letters, 100).toUpperCase()].filter(letter => alphabet.includes(letter)))].join('');
  return {
    title: clean(input.title, 40) || defaults.title, max: bounded(input.max, 1, 16, defaults.max),
    rounds: bounded(input.rounds, 1, 27, defaults.rounds), seconds: bounded(input.seconds, 10, 300, defaults.seconds),
    categories: selected.length ? selected : [...defaults.categories], letters: letters || defaults.letters,
    repeat: !!input.repeat, early: input.early !== false, hostPlays: input.hostPlays !== false,
    unique: bounded(input.unique, 0, 100, 10), duplicate: bounded(input.duplicate, 0, 100, 5),
    invalid: bounded(input.invalid, 0, 100, 0), correction: input.correction === 'manual' ? 'manual' : 'assisted',
    soleValidBonus: input.soleValidBonus === true
  };
}
export function answers(raw, count) {
  return Array.from({ length: count }, (_, index) => clean(raw?.[index]));
}
export function score(config, round) {
  const groups = config.categories.map(() => new Map());
  const validAnswers = config.categories.map(() => 0);
  const rows = round.players.map(player => ({
    ...player,
    cells: config.categories.map((category, index) => {
      const original = round.entries[player.id]?.values[index] || '';
      const edit = round.edits[player.id]?.[index] || {};
      const value = edit.value ?? original;
      const key = normalize(edit.group || value);
      const starts = normalize(value).startsWith(normalize(round.letter));
      const valid = !!value && (edit.valid ?? starts);
      const pending = !!value && edit.valid == null && (config.correction === 'manual' || starts);
      if (valid) {
        validAnswers[index]++;
        groups[index].set(key, (groups[index].get(key) || 0) + 1);
      }
      return { original, value, key, valid, pending, group: edit.group || '',
        override: edit.valid === false ? undefined : edit.points, points: edit.valid === false ? 0 : undefined,
        reason: edit.reason || (value && !starts && !valid ? 'No empieza por la letra de la ronda' : '') };
    })
  }));
  for (const row of rows) {
    row.total = 0;
    row.cells.forEach((cell, index) => {
      cell.status = !cell.value ? 'empty' : !cell.valid ? 'invalid' : groups[index].get(cell.key) > 1 ? 'duplicate' : 'unique';
      cell.points ??= cell.override ?? (cell.valid ? config[cell.status] : config.invalid);
      if (config.soleValidBonus && cell.override == null && cell.valid && validAnswers[index] === 1 && rows.length > 1) {
        cell.bonus = config.unique * (rows.length - 1);
        cell.points += cell.bonus;
      }
      row.total += cell.points;
    });
  }
  return rows;
}
export function standings(results) {
  const totals = new Map();
  for (const result of results) {
    for (const row of result.rows) {
      totals.set(row.id, { id: row.id, name: row.name, total: (totals.get(row.id)?.total || 0) + row.total });
    }
  }
  const ranked = [...totals.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'es'));
  return ranked.map((row, i) => ({...row, place: i > 0 && ranked[i - 1].total === row.total
    ? ranked.findIndex(other => other.total === row.total) + 1 : i + 1 }));
}
