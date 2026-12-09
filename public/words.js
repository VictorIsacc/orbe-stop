// Selección original de ejemplos para orientar la revisión. Licencia CC0-1.0.
import { normalize } from './game.js';
const bank = {
  Nombre: 'Ana,Antonio,Beatriz,Carmen,Daniel,Elena,Francisco,Julia,Laura,Lucía,Manuel,María,Pablo,Pedro,Raúl,Sara,Víctor',
  Ciudad: 'Almería,Barcelona,Bilbao,Cádiz,Córdoba,Granada,Huelva,Jaén,Madrid,Málaga,Murcia,Oviedo,Pamplona,Sevilla,Toledo,Valencia,Vigo,Zaragoza',
  País: 'Alemania,Argentina,Bélgica,Chile,Colombia,España,Francia,Grecia,Italia,Japón,México,Noruega,Portugal,Suecia,Uruguay',
  Animal: 'Águila,Burro,Caballo,Conejo,Delfín,Elefante,Gato,León,Lobo,Perro,Rana,Tigre,Zorro',
  Fruta: 'Albaricoque,Cereza,Ciruela,Fresa,Kiwi,Limón,Mandarina,Manzana,Melocotón,Melón,Naranja,Pera,Plátano,Sandía,Uva',
  Verdura: 'Acelga,Calabacín,Cebolla,Col,Espinaca,Lechuga,Pepino,Pimiento,Zanahoria',
  Comida: 'Arroz,Croqueta,Ensalada,Gazpacho,Lentejas,Migas,Paella,Pizza,Salmorejo,Sopa,Tortilla',
  Bebida: 'Agua,Café,Horchata,Leche,Limonada,Té,Zumo',
  Color: 'Amarillo,Azul,Blanco,Gris,Marrón,Morado,Naranja,Negro,Rojo,Rosa,Verde,Violeta',
  Deporte: 'Atletismo,Baloncesto,Ciclismo,Fútbol,Natación,Pádel,Tenis,Voleibol'
};
const known = new Map(Object.entries(bank).map(([category, words]) => [normalize(category), new Set(words.split(',').map(normalize))]));
export function recognized(category, value) {
  return known.get(normalize(category))?.has(normalize(value)) ?? false;
}
export function similar(a, b) {
  const x = normalize(a);
  const y = normalize(b);
  if (x === y || Math.min(x.length, y.length) < 3 || Math.abs(x.length - y.length) > 2) return false;
  if (x + 's' === y || y + 's' === x || x + 'es' === y || y + 'es' === x) return true;
  if ([...x].filter(c => c === 'ñ').length !== [...y].filter(c => c === 'ñ').length) return false;
  let left = x;
  let right = y;
  if (left.length > right.length) [left, right] = [right, left];
  const i = [...left].findIndex((c, j) => c !== right[j]);
  if (i < 0) return right.length - left.length === 1;
  return left.length === right.length ? left.slice(i + 1) === right.slice(i + 1)
    : left.slice(i) === right.slice(i + 1);
}