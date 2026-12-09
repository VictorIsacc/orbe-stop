import { readFile, writeFile } from 'node:fs/promises';

const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = text => escape(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
const source = await readFile(new URL('./Guia.md', import.meta.url), 'utf8');
const parts = [];
let list;
for (const line of source.split(/\r?\n/)) {
  const item = /^(?:(-)|(\d+)\.) (.+)$/.exec(line);
  const type = item?.[1] ? 'ul' : item ? 'ol' : undefined;
  if (list && list !== type) parts.push('</' + list + '>');
  if (type && list !== type) parts.push('<' + type + '>');
  list = type;
  if (item) parts.push('<li>' + inline(item[3]) + '</li>');
  else if (line.startsWith('## ')) parts.push('<h2>' + inline(line.slice(3)) + '</h2>');
  else if (line.startsWith('# ')) parts.push('<h1>' + inline(line.slice(2)) + '</h1>');
  else if (line.trim()) parts.push('<p>' + inline(line) + '</p>');
}
if (list) parts.push('</' + list + '>');
const html = '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
  + '<style>body{font-family:system-ui,sans-serif;background:#fff9ed;color:#222b34;padding:14px;line-height:1.55}h1{font-size:1.4rem}h2{font-size:1.15rem;color:#8f2b24}li{margin-bottom:8px}ul,ol{padding-left:24px}@media(prefers-color-scheme:dark){body{background:#202832;color:#fff4df}h2{color:#ffd782}}</style>'
  + '<body>' + parts.join('\n') + '</body></html>';
await writeFile(process.argv[2], html);