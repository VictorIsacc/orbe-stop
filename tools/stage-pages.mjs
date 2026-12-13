import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const base = new URL(process.argv[2] || 'https://victorisacc.github.io/orbe-stop/');
if (base.protocol !== 'https:' || !['/orbe-stop', '/orbe-stop/'].includes(base.pathname) || base.search || base.hash) {
  throw new Error('Publica STOP en HTTPS bajo /orbe-stop/.');
}
base.pathname = '/orbe-stop/';
const target = new URL('../.pages-build/', import.meta.url);
await cp(new URL('../public/', import.meta.url), target, { recursive: true, force: true });
const downloads = new URL('descargas/', target);
await mkdir(downloads, { recursive: true });
await cp(new URL('../releases/STOP-Android.apk', import.meta.url), new URL('STOP-Android.apk', downloads));
const html = new URL('index.html', target);
const source = await readFile(html, 'utf8');
await writeFile(html, source.replace(/content="(\.\/assets\/share\.png[^"]*)"/, (_, image) => 'content="' + new URL(image, base).href + '"'));
await writeFile(new URL('.nojekyll', target), '');
console.log('PWA preparada para ' + base.href);
