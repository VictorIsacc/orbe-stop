# Seguimiento de STOP — By Orbe Technology

## Entrega 0.1.0

| Función | Estado |
| --- | --- |
| Proyecto independiente | Carpeta Git local `orbe-stop` y repositorio público [VictorIsacc/orbe-stop](https://github.com/VictorIsacc/orbe-stop). |
| Servidor de Windows | Implementado con Node.js nativo y lanzador BAT. |
| Partida en red local | Código privado, enlace, QR, preparación, reloj del servidor, borradores privados y recuperación de sesión implementados. |
| Rondas | Ambos modos de cierre, corrección semiautomática y manual, equivalencias, puntos acumulados y desempate implementados. |
| Contenido del juego | 21 categorías, categorías personalizadas, configuración favorita y banco original de ejemplos. Vocabulario ampliado pendiente. |
| Interfaz | Juego, tema claro y oscuro, escala de texto, avisos sonoros, historial, estadísticas, exportación JSON y guías integradas. |
| PWA | Manifiesto, iconos, service worker y recursos de instalación incluidos. Instalación real en PC, Android e iPhone pendiente de validar. |
| Firebase Spark | El propietario creó Orbe STOP en Spark, habilitó autenticación anónima y publicó las reglas. Se verificó que el bloque de STOP sigue visible tras recargar la consola. Pendiente una partida real contra la base de datos. |
| Partidas por Internet | Sala privada en directo o con plazo, revisión del anfitrión, STOP en directo y clasificación acumulada. APK y PWA comparten el cliente. Pendiente comprobar dos dispositivos contra Firebase. |
| Ligas y campeonatos | Agrupaciones permanentes por invitación y tabla acumulada basada en resultados publicados. Campeonatos por puntos. Eliminatorias pendientes. |
| WhatsApp | Invitaciones y resultados de texto. Imagen por el selector de Android o de un navegador compatible, con descarga en la web como alternativa. El enlace directo de invitación requiere una PWA pública HTTPS. |
| Android | APK 0.1.2 firmado como `com.orbe.stop`. Incluye modo anfitrión, invitado, práctica y guía de teléfonos. Víctor llegó a la sala de espera desde el móvil tras el cambio de empaquetado de 0.1.1 y vio dos enlaces con el mismo código. La versión 0.1.2 prioriza la IP de la wifi activa y devuelve una sola invitación. Falta validar la selección de IP en el teléfono y terminar una partida entre dos móviles. |
| Votación y listado público | Pendientes. Esta entrega usa salas privadas y revisión por el anfitrión. |
| GitHub Pages | Publicada en [victorisacc.github.io/orbe-stop](https://victorisacc.github.io/orbe-stop/) y verificada en Chrome. Un enlace de prueba abrió el formulario con el código de partida ya rellenado. |

## Resultado de las pruebas

- `node --test` pasó seis pruebas, incluida una partida con tres clientes simulados y otra de corrección manual. Se comprobó el rechazo de respuestas tardías y de accesos ajenos, la recuperación tras reiniciar, los puntos acumulados y la resolución del manifiesto.
- La matriz del QR para un enlace de sala se cotejó con la implementación independiente `qrcode` en la versión y máscara correspondientes.
- Víctor confirmó que STOP funciona en su red local con el PC anfitrión por Ethernet y el móvil por wifi, ambos en el mismo router.
- La variante automatizada por TCP quedó bloqueada por `EACCES` en el entorno de ejecución y la prueba automatizada con Edge agotó su tiempo. Queda por comprobar expresamente el juego con la salida a Internet del router desconectada.
- El modo red local entrega todos los recursos desde su propio servidor. Se verificó la lista completa de recursos desde el manejador HTTP usando peticiones simuladas, sin consultar servicios externos.
- El motor empaquetado para Android pasó las pruebas de creación, privacidad, STOP y recuperación de sesión. El paquete se compiló con el SDK 35 y se comprobó su firma.
- Se leyó el paquete de recursos desde el APK 0.1.1 firmado con el mismo lector que usa la aplicación. El servidor HTTP y las ocho pruebas del proyecto también pasaron. Esta comprobación no reproduce el arranque de Android en un teléfono.
- En la etapa online pasaron once pruebas, también en el flujo de publicación, y se comprobó el APK 0.2.0 firmado. Los intentos de ejecutar el emulador quedaron bloqueados por permisos de caché y acceso de red. La prueba contra el motor real de reglas sigue pendiente.
- La primera prueba real detectó un retraso en el móvil al enterarse de que el PC había abierto la ronda. El invitado ahora recibe el aviso de Firebase en directo, con consulta periódica de respaldo. Se dio un margen de 10 segundos antes de mostrar la letra. Queda por repetir la prueba entre ambos dispositivos.
- La vista previa web de las invitaciones usa el título «¿Jugamos a STOP?», la imagen del icono y el nombre STOP — By Orbe Technology. Los enlaces conservan el código individual de la partida.
- Android 0.2.2 y la web local usan la PWA publicada como dirección predeterminada al compartir por WhatsApp. Así las invitaciones de sala y liga llevan un enlace incluso cuando no hay una dirección guardada en los ajustes.

## Decisiones para retomar

- STOP 0.2.20 usa la muestra de Elvira en español de España confirmada por Víctor. El WAV incluye un ritmo de locución de 1,25× conservando el tono, 2,2 s de silencio al inicio y 1 s al final. Se reproduce a su velocidad nativa, después de los tres pitidos.
- STOP 0.2.19 cambia el aviso de sala a tres pitidos del mismo tono. La locución se reproduce a 1,25× con al menos 0,50 s de silencio al inicio y 0,60 s al final, medidos a esa velocidad. La PWA muestra y descarga el APK con su versión en el nombre del archivo.
- STOP 0.2.18 bloquea la apertura de la segunda ronda y las siguientes hasta que todos los invitados se marquen preparados para esa ronda. En red local lo verifica el servidor y en línea lo comprueba el cliente anfitrión con una lectura nueva de Firebase antes de abrir. Se usan las reglas ya publicadas en 0.2.17. El recordatorio del anfitrión añade una locución femenina de España para los invitados que aún deben confirmar, con silencio al principio y al final. Las notificaciones del sistema mantienen su sonido habitual.
- STOP 0.2.17 incorpora la preparación para cada ronda, recordatorios del anfitrión y avisos de invitados preparados. Los avisos del sistema requieren permiso y que STOP siga conectado. Las partidas por Internet requieren publicar las reglas 0.2.17 para usar estas opciones. El anfitrión puede eliminar salas desde «Salas recientes». Cualquier jugador puede quitar una entrada de su lista.

- STOP 0.2.16 permite guardar, cargar y eliminar varias configuraciones favoritas con nombre. Se conservan en el dispositivo y se guardan por separado para Internet y red local. La favorita local de versiones anteriores sigue disponible.

- STOP 0.2.15 usa la señal roja como título principal de la portada, con el lema debajo. La bienvenida muestra solo el sello de Orbe durante cinco segundos y se cierra automáticamente. Ambas versiones incluyen un botón Salir.

- STOP 0.2.14 incorpora los tres logos de Orbe: símbolo en la cabecera compacta, sello circular en el inicio web y Android y marca horizontal en información y recursos compartidos. STOP conserva su icono octogonal junto al nombre en la cabecera y como icono de la aplicación. El sello aparece durante 3,5 segundos al abrir la app y ofrece la opción de entrar antes.

- STOP 0.2.13 añade la firma verde agua a la cabecera web y al inicio de Android. Las invitaciones nuevas incluyen la firma en el texto y en la vista previa pública. APK 0.2.13 compilado con el SDK 35 y verificado con el certificado original de STOP.

- STOP 0.2.12 incorpora «Orbe Technology Company» y la firma «By Vigabar» en los inicios de la PWA y Android, los iconos y las imágenes para compartir. Usa las reglas de Firebase 0.2.11, publicadas y verificadas en la consola.
- STOP 0.2.11 amplía las instrucciones integradas en la PWA e incorpora solicitudes de revisión de invitados, incluidas las respuestas del anfitrión. Aceptar guarda la rectificación, recalcula la ronda y actualiza la clasificación. Las solicitudes pendientes bloquean la apertura de otra ronda y permiten terminar la que ya está en marcha. El modo por Internet requiere publicar las reglas 0.2.11.
- La lupa busca la grafía de la casilla entre comillas, junto a su categoría. Se verificaron la consulta de «Granadda» y la revisión de una respuesta del anfitrión desde dos pestañas con sesiones separadas. Pasaron 24 pruebas de Node.js y la partida de comprobación en Firebase Emulator, con bloqueo de apertura, rechazo, rectificación atómica y sincronización de la liga. Se verificó la firma del APK. Pendiente probar el instalador en un móvil y publicar las reglas en Firebase de producción.
- STOP 0.2.10 incorpora «Volver a sortear» en la cuenta atrás, eliminación individual de salas por el anfitrión y archivo de ligas con la clasificación conservada. La PWA ofrece el instalador Android firmado, instrucciones de instalación, pasos para jugar en wifi y las reglas de puntuación. El menú nativo del APK incorpora el icono de STOP y destaca la creación local. Las opciones de administración por Internet requieren las reglas de Firebase 0.2.10.

- STOP 0.2.9 comparte las invitaciones de wifi por WhatsApp como un enlace HTTPS pulsable. El invitado abre la página de STOP y pulsa «Abrir partida local» para conectar con el anfitrión en la misma red. El código y la IP están en el fragmento del enlace. El QR y la opción de copiar mantienen la dirección directa para jugar sin una conexión a Internet.

- STOP 0.2.8 añade la lupa en el corrector y los resultados, puntuación clásica o estratégica, STOP disponible al completar todas las categorías, penalización total si quien lo pulsa falla una respuesta, y rectificación exclusiva del anfitrión con recálculo de la clasificación. El aviso reproduce «Quieto, Parao. que stop sa pulsao» con voz femenina es-ES, entonación cómica, ritmo más pausado y 1,3 segundos de silencio inicial. La señal animada permanece visible mientras dura la voz, o tres segundos con el sonido desactivado. Hacen falta las reglas 0.2.8 para habilitar la nueva puntuación y la rectificación online. Las solicitudes de revisión no forman parte del alcance confirmado.
- En el modo estratégico, cada categoría parte de 10 puntos por participante. Las repetidas válidas reciben 5 cada una y las únicas válidas se reparten lo restante por igual, hasta dos decimales. Si no hay únicas, el sobrante queda sin asignar. En las rondas cerradas por tiempo no se aplica penalización.

- STOP 0.2.7 lleva el cartel octogonal con letras en movimiento al juego por Internet. En directo usa la cuenta atrás de la sala. En diferido, el sorteo al pulsar «Comenzar mi turno» ocurre antes de registrar el inicio, siempre que quede margen. El cartel pasa de rojo a dorado al fijar la letra, también en la partida local.

- STOP 0.2.6 fuerza la actualización de los módulos del sonido al navegar con conexión y conserva esos recursos para jugar sin Internet. «Ajustes → Probar sonido» reproduce el aviso de cuatro notas y la cuenta atrás. En directo, terminar de escribir o entregar antes de tiempo mantiene el contador de la ronda común hasta el cierre.

- STOP 0.2.5 distingue el aviso de entrega con cuatro notas y muestra quién respondió bajo el título «Respuestas recibidas». Avisa cada segundo durante los últimos cinco de las rondas en directo y de los turnos individuales en diferido. El sonido se puede desactivar en Ajustes. La revisión muestra puntos por respuesta, incluso si es provisional, y asigna cero al marcarla como incorrecta. La letra figura durante la ronda, en la revisión y en los resultados, con nombres para distinguir I y L.

- En la prueba del 11/12/2026, ambas respuestas definitivas quedaron guardadas con una sola confirmación de entrega. La ronda en diferido tenía el formato anterior, con plazo general y sin turno individual. STOP 0.2.4 impide que el cliente actualizado vuelva a crear ese formato, actualiza la caché de la PWA sin cerrar todas las ventanas y recupera las entregas antiguas para el anfitrión al cerrar el plazo. Prueba simulada de ambos formatos añadida. Sigue pendiente repetir la prueba con dos dispositivos en Firebase.
- Tras la confirmación del propietario, se eliminaron de Firebase las tres salas en diferido que solo contenían rondas antiguas. Se verificó que las ocho salas en directo seguían disponibles.

- La versión 0.2.3 mantiene los campos de respuesta al refrescar la sala, añade avisos de entrega, un turno individual en diferido y un extra opcional para la única respuesta válida aunque otros hayan escrito respuestas incorrectas. Las reglas actualizadas quedaron publicadas y se verificaron al recargar la consola. Falta comprobar un turno completo en PWA y APK.

- Incorporar a la PWA una guía completa y consultable desde el menú, con el contenido y la organización de la guía incluida en el APK. El usuario ha pedido dejar esta mejora para otra sesión.

1. Ejecutar la prueba por TCP y el protocolo sin Internet de [la guía](docs/Guia.md). Probar con dos móviles y un PC, incluidos Android e iPhone si están disponibles.
2. Ejecutar `tools/check-firebase-emulator.mjs` cuando el entorno lo permita y comprobar con dos clientes una sala en directo, otra con plazo y la clasificación de una liga. Las reglas ya están publicadas en Orbe STOP.
3. Instalar el APK en un teléfono y probarlo como anfitrión con otro teléfono como invitado. Repetir con Internet desconectado y comprobar la vuelta a la sala tras cerrar y reabrir la app.
4. Probar desde WhatsApp un enlace a una sala real y completar una ronda entre un móvil con el APK y otro con la PWA. El APK usa por defecto la URL de GitHub Pages y permite personalizarla en **Jugar por Internet → Dirección pública de la PWA**.

En carreras de tiempo, el servidor conserva la última revisión que recibió antes del cierre. Un cambio que solo permanezca en un navegador desconectado no se puede incorporar después a una ronda ya cerrada. La prueba física debe incluir la latencia de ese caso.
