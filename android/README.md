# STOP para Android

Un APK con las opciones **Crear partida en este móvil**, **Unirme a una partida** y **Practicar en solitario**. Los invitados pueden usar la aplicación o el navegador. El botón **Guía** abre la edición de la guía dedicada a teléfonos, incluida dentro del APK.

## Compilación

Requisitos de desarrollo: Node.js 22 o superior, JDK 17 y Android SDK Platform 35 con Build-Tools 35.0.0. La compilación utiliza las herramientas instaladas en el equipo y no descarga dependencias.

```powershell
.\android\build.ps1 -Sdk 'C:\ruta\al\sdk' -Java 'C:\ruta\al\jdk-17'
```

El resultado aparece en `android/dist/` con la versión declarada en el manifiesto. El paquete es `com.orbe.stop`. Haz una copia privada de la clave y su contraseña dentro de `android/.signing/` antes de distribuir el APK. La misma firma será necesaria para actualizarlo. Aumenta `versionCode` en cada nueva entrega.

## Arquitectura

El servidor Android sirve los archivos de `public/` desde el puerto 8787. Ejecuta el mismo motor de salas que Windows y guarda las sesiones en almacenamiento privado. El motor y la vista de juego usan WebViews distintas. El motor solo recibe sus archivos empaquetados y la vista de juego se limita al origen local elegido. El modo de práctica puede arrancar con escucha exclusiva en el teléfono.

Android permite HTTP en este APK para comunicar los teléfonos de una red privada. Usa una red de confianza. Mantén la app del anfitrión visible mientras se juega. El APK mantiene su pantalla encendida mientras está alojando. Si el sistema cierra el anfitrión, sus invitados pierden temporalmente la conexión. La última sala puede recuperarse si se vuelve a iniciar en el mismo teléfono y conserva sus datos.

El modo por Internet y la integración nativa para exportar archivos o compartir siguen pendientes. El enlace de la sala puede abrirse en el navegador de los invitados con el QR.
