# STOP — By Orbe Technology

Juego de palabras en español de España. Incluye servidor local Windows, aplicación web, APK Android anfitrión y cliente para partidas en línea. El modo Internet requiere las reglas de Orbe STOP y una verificación real con dos dispositivos.

## Empezar

1. Instala [Node.js 22 o superior](https://nodejs.org/) si el ordenador aún no lo tiene.
2. En esta carpeta, abre **Iniciar-STOP.bat** y deja abierta su ventana.
3. En el PC, entra en [http://localhost:8787/orbe-stop/](http://localhost:8787/orbe-stop/).
4. Elige **Jugar en red local → Crear partida**. Los demás entran con el enlace o QR de la sala desde la misma wifi.

El servidor y el juego local no necesitan instalar paquetes. Si el puerto 8787 ya está ocupado, puedes indicar otro mediante la variable de entorno `ORBE_STOP_PORT`. La consola mostrará la dirección correspondiente.

- [Cómo instalar, configurar y jugar](docs/Guia.md)
- [Guía de juego desde teléfonos](android/Guia.md)
- [Compilación y arquitectura Android](android/README.md)
- [Activación y pruebas del modo Internet con Firebase](docs/Firebase.md)
- [Arquitectura y publicación futura](docs/Arquitectura.md)
- [Seguimiento y pruebas](SEGUIMIENTO.md)

## Comprobar el proyecto

Ejecuta `node --test` desde esta carpeta. Por defecto, las pruebas llaman al manejador HTTP directamente y aíslan el proyecto de la red. Para ejecutar la misma batería a través de TCP en un PC con acceso a localhost, ejecuta en PowerShell:

```powershell
$env:ORBE_STOP_TEST_TCP = '1'
node --test
Remove-Item Env:ORBE_STOP_TEST_TCP
```

La ruta de publicación reservada es `/orbe-stop/`. El identificador del APK es `com.orbe.stop`.
