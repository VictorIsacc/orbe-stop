# Cómo instalar, configurar y jugar

## 1. Arrancar y conectar los dispositivos

1. Instala Node.js 22 o superior en el PC anfitrión.
2. Abre **Iniciar-STOP.bat** y deja la ventana abierta mientras se juega.
3. En el PC anfitrión, abre `http://localhost:8787/orbe-stop/`.
4. Conecta los teléfonos, tablets y demás ordenadores a la misma wifi. Puede ser un router doméstico o un punto de acceso móvil que permita la comunicación entre dispositivos.
5. Cada invitado abre la dirección IP del PC que aparece en la consola o escanea el QR que enseña el anfitrión. La dirección que empieza por `localhost` solo sirve en el propio PC.

Si un teléfono no puede abrir el enlace, comprueba el permiso de Windows para Node.js en redes privadas, evita la red de invitados del router y prueba otra wifi si el punto de acceso aísla los dispositivos. Si aparecen varias IP en la consola, usa la que corresponda a la conexión wifi o de red que compartís. Mantén el PC despierto mientras dure la partida.

## 2. Configurar una partida

Entra en **Jugar en red local → Crear partida**. Escribe tu alias y el nombre de la partida. Este formulario permite ajustar:

| Ajuste | Qué cambia |
| --- | --- |
| Máximo de jugadores | De 2 a 16 plazas. Un anfitrión que solo modera no ocupa una plaza. |
| Rondas y segundos | De 1 a 27 rondas y de 10 a 300 segundos por ronda. |
| Letras permitidas y excluidas | El sorteo usa las permitidas tras quitar las excluidas. Para jugar sin repetir, incluye al menos tantas letras como rondas. |
| Categorías | Añade categorías de la lista, crea las tuyas y cambia el nombre o el orden de cada una. |
| Puntos | Por defecto, 10 por válida única, 5 por válida repetida y 0 por vacía o incorrecta. |
| Corrección semiautomática | La app propone resultados. El anfitrión puede revisarlos y confirmarlos en bloque. |
| Corrección manual | El anfitrión debe revisar las respuestas con contenido antes de publicar. |
| STOP anticipado | Permite cerrar la ronda para todos si alguien completa todas las categorías y pulsa **¡STOP!**. |
| El anfitrión también juega | Si se desactiva, el anfitrión solo organiza y corrige. |

**Guardar como favorita** conserva esta configuración en el navegador. Cada invitado elige su alias al unirse y marca **Estoy preparado**. El anfitrión puede empezar cuando estén preparados todos los jugadores de la sala y haya al menos dos.

## 3. Jugar una ronda

1. Sale una letra y comienza la cuenta atrás. Cuando termina, se habilitan las casillas.
2. Escribe una palabra por categoría. Puedes cambiarla mientras haya tiempo y no hayas pulsado **Entregar**.
3. Los borradores se guardan mientras escribes. Al vencer el plazo o pulsar alguien STOP, cuentan los datos que haya recibido el servidor hasta ese momento. Si se corta la conexión, al volver se reenvía el borrador local mientras la ronda siga abierta.
4. Si necesitas recargar, usa el mismo navegador y la misma dirección de la sala. Conserva así la sesión y el alias sin volver a ocupar otra plaza.
5. El anfitrión revisa, publica y pasa a la siguiente ronda. Si hay empate en el primer puesto al final, puede iniciar un desempate.

## 4. Corregir y publicar

Pulsa la respuesta para editarla, marcarla como válida o incorrecta y explicar el motivo. Si dos variantes deben contar como la misma palabra, introduce la misma **Equivalencia** en las dos. Una puntuación manual exige un motivo.

Las mayúsculas, las tildes y los espacios redundantes se normalizan. La Ñ cuenta como letra distinta de la N. El listado local es una ayuda. Una palabra ausente del listado puede ser válida. Las semejanzas como singular y plural requieren confirmación del anfitrión.

Pulsa **Confirmar y publicar** para que se muestre la clasificación y las respuestas en todos los dispositivos. Al terminar puedes exportar el detalle a JSON o compartir el resumen. **Historial de partidas** y **Estadísticas** leen los datos guardados en el mismo navegador.

## 5. Personalizar e instalar

Usa **Ajustes** en el extremo superior derecho para cambiar el tema, ampliar el texto o silenciar los avisos. El botón contiguo alterna directamente entre claro y oscuro.

- **PC anfitrión.** Abre localhost. Si tu navegador ofrece instalar la aplicación, usa esa opción desde la barra de direcciones o el menú.
- **Android e iPhone en wifi local.** Abre el enlace o QR en el navegador. Una IP privada por HTTP permite jugar, pero el navegador puede limitar la instalación y el uso de service workers.
- **Instalación móvil por HTTPS.** Está prevista para cuando se publique la PWA. En Android se usará la opción de instalación del navegador compatible y en iPhone, **Compartir → Añadir a pantalla de inicio** en Safari.
- **Práctica.** Elige **Practicar en solitario** en el menú. Usa la misma lógica de rondas y puedes revisar tus propias palabras.

## Comprobar la wifi sin Internet

1. Mantén la red wifi activa y desconecta únicamente la salida a Internet del router. Si usas un punto de acceso móvil, desactiva los datos móviles si el dispositivo permite mantenerlo encendido así.
2. Arranca o recarga STOP en el PC. En un teléfono conectado a esa misma wifi, abre el enlace local desde una pestaña nueva.
3. Crea y juega al menos dos rondas. Haz una con STOP anticipado y deja agotar el tiempo en la otra. Confirma los resultados en ambos dispositivos.
4. Durante una ronda, corta unos segundos la wifi de un invitado y vuelve a conectarla. Comprueba que conserva su alias y los borradores ya recibidos.
5. Si los teléfonos pasan a datos móviles al detectar una wifi sin Internet, vuelve a seleccionar la wifi y mantén la conexión local cuando el sistema pregunte.