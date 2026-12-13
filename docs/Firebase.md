# Orbe STOP en Firebase Spark

Configuración del proyecto dedicado `orbe-stop`, con Realtime Database en Bélgica (`europe-west1`) y acceso anónimo. La aplicación usa las API REST de Authentication y Realtime Database. No requiere Cloud Functions, Cloud Storage, facturación ni servicios de pago. La configuración web aportada se integró en el cliente, sin claves administrativas.

## Reglas que debes pegar

1. Abre [Realtime Database → Reglas de Orbe STOP](https://console.firebase.google.com/project/orbe-stop/database/orbe-stop-default-rtdb/rules).
2. Abre [database.rules.json](../database.rules.json) y copia el JSON completo, incluidas las llaves exteriores. Antes de reemplazar las reglas guarda una copia de lo que ya hay en la consola de **Orbe STOP**.
3. Pega el JSON en el editor. Revisa primero que Firebase lo acepte y prueba los permisos en el emulador si lo tienes disponible. Pulsa **Publicar** cuando quieras habilitar las pruebas. STOP ha preparado el archivo localmente y la publicación corresponde al propietario del proyecto.
4. Abre **Jugar por Internet** y prueba desde dos navegadores o dispositivos distintos. Selecciona una sala en directo, únete con la invitación y revisa y publica una ronda. Después prueba una sala con plazo y una partida vinculada a una liga.

## Qué protege el código

Las reglas 0.2.8 incluyen los permisos de turnos individuales en diferido y del registro de entregas. También permiten rectificar resultados publicados sin crear otra entrada para la misma ronda.

| Ruta | Permiso |
| --- | --- |
| `stopV1/rooms/{código}/meta` | La sala solo se consulta cuando se pertenece a ella. Su anfitrión original queda fijado al crearse. |
| `members` | El alta exige conocer un código aleatorio de 128 bits. Cada participante solo puede crear o actualizar su propia ficha dentro de las condiciones de la sala. El alta en directo se cierra al comenzar la primera ronda. |
| `rounds` y `stops` | El anfitrión abre las rondas. Firebase compara el plazo con su reloj. STOP anticipado exige que el participante entregue y complete todas las categorías en la misma escritura. |
| `inputs` | Cada jugador ve sus propias respuestas. El anfitrión ve todas solo después del cierre. Una entrega final, un STOP o el vencimiento impiden cambios. |
| `results` | Solo el anfitrión publica tras el cierre y puede rectificar una ronda publicada. Cada rectificación avanza una revisión y conserva la fecha original. Los miembros autorizados pueden leer el resultado. |
| `leagues` | Los miembros con la invitación ven la liga. Su propietario enlaza resultados publicados de las partidas de esa liga. La clasificación suma esas rondas por UID. |

El código de invitación concede el acceso a la sala o liga. El propietario del código puede compartirlo y cualquier usuario que lo reciba puede unirse mientras la sala acepte altas. En modo con plazo se admiten altas mientras la sala siga activa. El anfitrión conserva la autoridad sobre la corrección y las puntuaciones. Un campeonato usa clasificación por puntos. El formato de eliminatorias queda pendiente.

Publica las reglas 0.2.8 para habilitar la puntuación estratégica, la penalización STOP en las nuevas salas y la rectificación de resultados por Internet. Las salas ya creadas mantienen la puntuación con la que empezaron.

Las reglas 0.2.10 añaden el nuevo sorteo antes del inicio, el borrado individual de salas por el anfitrión y el archivo de ligas por su propietario. Eliminar una sala enlazada retira sus puntos de la liga en la misma operación. Archivar una liga conserva la clasificación e impide nuevas altas y partidas vinculadas.

Las reglas 0.2.11 habilitan las solicitudes de revisión por Internet. Cada invitado puede crear una solicitud por casilla publicada y leer su resolución. Solo el anfitrión puede consultar todas y resolverlas. Aceptar una solicitud guarda la rectificación y su resolución juntas. Una solicitud pendiente impide abrir la siguiente ronda. Si la ronda ya está abierta, sigue su curso. Hasta publicar estas reglas se puede jugar con las anteriores y las solicitudes en línea permanecen desactivadas.

En una ronda diferida nueva, el anfitrión configura un plazo general y el tiempo por jugador. Al pulsar **Comenzar mi turno**, Firebase registra el inicio y permite ver la letra. Solo admite el inicio si queda tiempo para jugar el turno entero. **Entregar** cierra las respuestas de ese jugador. Al agotar el turno se conserva el último borrador que llegó a Firebase. El anfitrión puede pulsar **Cerrar y revisar las respuestas** cuando todos los inscritos han entregado o agotado su turno. Si quedan personas pendientes, la revisión se abre al llegar el plazo general. La lista **Entregas** y el aviso sonoro funcionan en la sala abierta en pantalla.

Las salas caducan para nuevas escrituras de juego como máximo en 31 días. La caducidad deja disponibles los resultados ya publicados. Firebase Spark no borra automáticamente los datos por esa fecha. Desde la consola del proyecto podrás eliminar salas antiguas cuando proceda, conservando las que estén vinculadas a una clasificación permanente.

## Probar las reglas localmente

En un equipo con Firebase CLI y Java compatible, desde `orbe-stop` ejecuta:

```powershell
firebase emulators:start --only auth,database --project demo-orbe-stop
```

En otra consola:

```powershell
node tools/check-firebase-emulator.mjs
```

El guion usa solamente `127.0.0.1` y comprueba acceso ajeno, borradores privados, STOP, publicación única y clasificación. `node --test` incluye pruebas sin red del contrato REST y de la generación del fichero. Estas pruebas de contrato no sustituyen al motor de reglas de Firebase.

## Invitaciones y resultados

- Las invitaciones de partida y liga abren directamente el formulario de entrada con el código. El APK y la web local usan por defecto [la PWA publicada](https://victorisacc.github.io/orbe-stop/). **Jugar por Internet → Dirección pública de la PWA** permite elegir otra dirección HTTPS si el proyecto cambia de sitio.
- Los resultados se comparten por WhatsApp como texto. La imagen se genera en el dispositivo y se comparte mediante el selector del sistema cuando admite archivos. La web puede descargar la imagen como alternativa.
- APK y PWA usan las mismas rutas de Firebase. Cada instalación conserva su propia identidad anónima. Borrar los datos de la app o del navegador elimina el acceso a esa identidad y a sus ligas como anfitrión.

## Publicación en GitHub Pages

El repositorio dedicado se llama `orbe-stop`, para que su dirección conserve el alcance `/orbe-stop/`. El flujo **Publicar STOP en GitHub Pages** comprueba el proyecto y publica la PWA junto con el APK firmado de `releases/STOP-Android.apk`. En el repositorio, selecciona **Settings → Pages → Source → GitHub Actions**. Los datos de salas, las credenciales de firma y los archivos internos del servidor quedan fuera del sitio.

Cuando la web responda, prueba un enlace `?en-linea=<código>` en una pestaña independiente. Debe mostrar el formulario de entrada, con el código ya rellenado. La prueba requiere una sala abierta y las reglas de Firebase publicadas para completar el acceso.

Fuentes oficiales:

- [Reglas de Realtime Database](https://firebase.google.com/docs/reference/security/database)
- [Authentication por REST](https://firebase.google.com/docs/reference/rest/auth)
- [Firebase Local Emulator Suite](https://firebase.google.com/docs/rules/emulator-setup)
- [Límites de Realtime Database](https://firebase.google.com/docs/database/usage/limits)
