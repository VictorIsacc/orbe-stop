"""Exercise the solo UI with Edge and a temporary, network-free fixture."""
import base64
import functools
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
EDGE = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")
PUBLIC = ROOT / "public"

@functools.cache
def module_url(name):
    source = (PUBLIC / name.split("?", 1)[0]).read_text(encoding="utf-8")
    bundle = re.sub(r"from '\./([^']+)'", lambda part: "from '" + module_url(part[1]) + "'", source)
    return "data:text/javascript;base64," + base64.b64encode(bundle.encode()).decode()

script = """
const result = document.createElement('output');
result.id = 'smoke-result';
document.body.append(result);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function click(name) {
  const button = [...document.querySelectorAll('button')].find(item => item.textContent === name);
  if (!button || button.disabled) throw Error('Botón no disponible: ' + name);
  button.click();
}
try {
  await import(MODULE);
  click('Instrucciones del juego');
  if (!document.body.textContent.includes('Solicitar la revisión de una respuesta')) throw Error('Falta la guía ampliada.');
  click('Menú principal');
  click('Practicar en solitario');
  document.querySelectorAll('form input')[0].value = 'Víctor';
  document.querySelector('form').requestSubmit();
  await sleep(10450);
  const fields = document.querySelectorAll('#answers input');
  if (fields.length !== 5 || fields[0].disabled) throw Error('No se abrió el formulario de ronda.');
  const letter = document.getElementById('letter').textContent;
  for (const field of fields) {
    field.value = letter + 'aro';
    field.dispatchEvent(new Event('input'));
  }
  click('¡STOP!');
  await sleep(350);
  click('Confirmar y publicar');
  await sleep(350);
  if (!document.body.textContent.includes('50 puntos en la ronda')) throw Error('Puntuación distinta de la esperada.');
  document.getElementById('settings').click();
  if (!document.querySelector('dialog').open) throw Error('Ajustes no abre.');
  result.textContent = 'STOP_BROWSER_OK';
} catch (error) {
  result.textContent = 'ERROR: ' + error.message;
}
"""
if not EDGE.is_file():
    raise SystemExit("Microsoft Edge no está instalado en la ruta habitual.")
html = (PUBLIC / "index.html").read_text(encoding="utf-8")
html = re.sub(r'<script type="module" src="./app\.js[^"]*"></script>', '', html)
script = script.replace("MODULE", '"' + module_url("app.js") + '"')
html = html.replace("</body>", '<script type="module">' + script + '</script></body>')
with tempfile.TemporaryDirectory(prefix="orbe-stop-ui-") as directory:
    fixture = Path(directory) / "stop-smoke.html"
    fixture.write_text(html, encoding="utf-8")
    try:
        run = subprocess.run(
            [str(EDGE), "--headless=new", "--no-first-run", "--disable-background-networking",
             "--disable-component-update", "--disable-sync", "--no-proxy-server",
             "--virtual-time-budget=14500", "--dump-dom",
             "--user-data-dir=" + str(Path(directory) / "profile"), fixture.as_uri()],
            capture_output=True, timeout=30, encoding="utf-8", errors="replace",
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
    except subprocess.TimeoutExpired:
        raise SystemExit("Edge no completó la prueba en 30 segundos.") from None
    result = re.search(r'<output id="smoke-result">(.*?)</output>', run.stdout)
    if not result or result[1] != "STOP_BROWSER_OK":
        raise SystemExit(result[1] if result else run.stderr[-2500:] or "Edge no devolvió el resultado.")
    print("Partida de práctica, STOP, publicación, puntuación e instrucciones comprobadas en Edge.")
