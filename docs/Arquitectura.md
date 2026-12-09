# Arquitectura

| Componente | Responsabilidad |
| --- | --- |
| `public/game.js` | Configuración, normalización, puntuación y clasificación. |
| `public/rooms.js` | Motor de salas, fases, sesiones, recepción de borradores y publicación idempotente. |
| `public/transport.js` | Contrato `info()` y `send(acción, token)`. Adapta HTTP local y práctica en el navegador. |
| `public/cloud.js` y `public/online-ui.js` | Cliente anónimo y partidas por Internet. Comparten categorías, cálculo de puntos y clasificación con el modo local. |
| `public/app.js` | Interfaz y recuperación de borradores en el dispositivo. |
| `server/index.mjs` | HTTP de Node, entrega de recursos mediante lista permitida, reloj autoritativo y persistencia en disco. |
| `public/sw.js` | Recursos de la PWA en un contexto seguro. Las peticiones de salas quedan fuera de la caché. |

El navegador consulta el estado de su sala periódicamente a través de la misma dirección que sirvió la página. Cada sesión local recibe un token aleatorio. Los jugadores solo reciben sus borradores durante una ronda. El servidor comprueba la fase, el plazo, la revisión del borrador y si la entrega ya quedó cerrada. El anfitrión recibe las respuestas para corregirlas al cerrar. Los invitados reciben la tabla con la publicación.

El cliente en línea consulta ramas separadas en Firebase y usa reglas para limitar quién puede leer y escribir cada una. Firebase comprueba el plazo en el servidor. El cliente del anfitrión calcula y publica las puntuaciones una sola vez. Las ligas indexan las publicaciones y calculan la clasificación con ellas. La red local y la práctica no necesitan llamar a Firebase.

Los cambios se escriben en `data/rooms.json` mediante un archivo temporal y renombrado. Las salas caducan tras 24 horas desde su última modificación. Los archivos de datos solo se leen desde el servidor. La comunicación local usa HTTP y está pensada para una wifi privada de confianza. El programa no configura el router ni abre puertos externos.

## Instalación web y publicación posterior

La web está preparada para servirse en la carpeta `/orbe-stop/`. En un repositorio de proyecto GitHub Pages llamado `orbe-stop`, los contenidos de `public/` deben ser la raíz del artefacto publicado. El manifiesto declara `id`, `start_url` y `scope` como `/orbe-stop/`. El service worker se registra en la misma carpeta y elimina únicamente sus propias cachés.

Antes de publicar, ajusta `og:image` en `public/index.html` para usar la URL HTTPS absoluta de la imagen de previsualización y comprueba su lectura en WhatsApp. Mantén `data/`, el servidor, pruebas y claves fuera del artefacto público. Comprueba que una instalación vecina utiliza su propio ID y alcance.

## Android

El APK `com.orbe.stop` incluye un servidor HTTP en Java con el mismo contrato que Windows. Puede alojar una sala desde el móvil o conectarse a un anfitrión de la red. El motor JavaScript empaquetado se ejecuta en una WebView interna que solo carga recursos propios. La WebView visible usa la dirección local seleccionada. La práctica funciona con el puerto restringido al dispositivo cuando no hay un servidor anfitrión abierto.

La firma de actualización de Android se conserva fuera del control de versiones. Queda por probar el APK con teléfonos reales, incluidos suspensión, punto de acceso y recuperación de la sala. Los detalles de compilación están en [Android](../android/README.md).
