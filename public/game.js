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
const invalidInput = message => Object.assign(new Error(message), { status: 400 });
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
    soleValidBonus: input.soleValidBonus === true,
    scoring: input.scoring === 'strategic' ? 'strategic' : 'classic',
    stopPenalty: input.stopPenalty !== false
  };
}
export function answers(raw, count) {
  return Array.from({ length: count }, (_, index) => clean(raw?.[index]));
}
export function score(config, round) {
  const groups = config.categories.map(() => new Map());
  const validAnswers = config.categories.map(() => 0);
  const strategic = config.scoring === 'strategic';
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
      return { original, value, key, valid, pending, group: edit.group || '',
        rejected: edit.valid === false, override: edit.valid === false ? undefined : edit.points,
        reason: edit.reason || (value && !starts && !valid ? 'No empieza por la letra de la ronda' : '') };
    })
  }));
  const stopped = config.stopPenalty && rows.find(row => row.id === round.stoppedBy);
  if (stopped?.cells.some(cell => !cell.valid)) stopped.penalized = true;
  for (const row of rows) {
    if (row.penalized) continue;
    row.cells.forEach((cell, index) => {
      if (!cell.valid) return;
      validAnswers[index]++;
      groups[index].set(cell.key, (groups[index].get(cell.key) || 0) + 1);
    });
  }
  const shares = groups.map(group => {
    const repeats = [...group.values()].filter(count => count > 1).reduce((total, count) => total + count, 0);
    const unique = group.size - [...group.values()].filter(count => count > 1).length;
    return unique ? Math.floor((rows.length * 10 - repeats * 5) * 100 / unique) / 100 : 0;
  });
  for (const row of rows) {
    row.total = 0;
    row.cells.forEach((cell, index) => {
      cell.status = !cell.value ? 'empty' : !cell.valid ? 'invalid' : groups[index].get(cell.key) > 1 ? 'duplicate' : 'unique';
      if (row.penalized || cell.rejected) cell.points = 0;
      else if (strategic) cell.points = !cell.valid ? 0 : cell.status === 'duplicate' ? 5 : shares[index];
      else cell.points = cell.override ?? (cell.valid ? config[cell.status] : config.invalid);
      if (!strategic && !row.penalized && config.soleValidBonus && cell.override == null && cell.valid && validAnswers[index] === 1 && rows.length > 1) {
        cell.bonus = config.unique * (rows.length - 1);
        cell.points += cell.bonus;
      }
      row.total = pointTotal(row.total + cell.points);
    });
  }
  return rows;
}
const pointTotal = value => Math.round(value * 100) / 100;

export function publishedRound(config, round, revision = 0) {
  const rows = score(config, round);
  if (config.correction === 'manual' && rows.some(row => row.cells.some(cell => cell.pending))) {
    throw invalidInput('Valida las respuestas pendientes antes de publicar.');
  }
  for (const row of rows) for (const cell of row.cells) cell.pending = false;
  return { id: round.id, number: round.number, letter: round.letter, categories: config.categories, rows, revision,
    ...(round.stoppedBy ? { stoppedBy: round.stoppedBy } : {}) };
}

export function correctionData(input) {
  const correction = { value: clean(input.value), group: clean(input.group), reason: clean(input.reason, 160), valid: input.valid === true };
  if (correction.value && !correction.valid && !correction.reason) throw invalidInput('Indica el motivo de la invalidación.');
  if (correction.value && correction.valid && input.points != null) {
    if (!Number.isInteger(input.points) || input.points < 0 || input.points > 100 || !correction.reason) {
      throw invalidInput('Indica de 0 a 100 puntos y justifica el cambio.');
    }
    correction.points = input.points;
  }
  return correction;
}

export function reviseResult(config, result, player, index, input) {
  if (!Number.isInteger(index) || !result.rows.some(row => row.id === player && row.cells[index])) throw invalidInput('Respuesta desconocida.');
  const players = result.rows.map(({ id, name }) => ({ id, name }));
  const entries = Object.fromEntries(result.rows.map(row => [row.id, { values: row.cells.map(cell => cell.original ?? cell.value) }]));
  const edits = Object.fromEntries(result.rows.map(row => [row.id, row.cells.map(cell => ({
    value: cell.value, group: cell.group, reason: cell.reason, points: cell.override,
    valid: cell.valid ? true : cell.rejected || (cell.value && normalize(cell.value).startsWith(normalize(result.letter))) ? false : undefined
  }))]));
  edits[player][index] = correctionData(input);
  return publishedRound({ ...config, categories: result.categories, correction: 'assisted' },
    { ...result, players, entries, edits }, (result.revision || 0) + 1);
}

export function standings(results) {
  const totals = new Map();
  for (const result of results) {
    for (const row of result.rows) {
      totals.set(row.id, { id: row.id, name: row.name, total: pointTotal((totals.get(row.id)?.total || 0) + row.total) });
    }
  }
  const ranked = [...totals.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'es'));
  return ranked.map((row, i) => ({...row, place: i > 0 && ranked[i - 1].total === row.total
    ? ranked.findIndex(other => other.total === row.total) + 1 : i + 1 }));
}
