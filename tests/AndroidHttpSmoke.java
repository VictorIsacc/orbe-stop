package com.orbe.stop;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

public final class AndroidHttpSmoke {
    public static void main(String[] args) throws Exception {
        if (args.length > 0) checkPackagedFiles(args[0]);
        byte[] html = "<h1>STOP</h1>".getBytes(StandardCharsets.UTF_8);
        try (LocalServer server = new LocalServer(false, 0, Collections.singletonMap("index.html", html),
                (body, token) -> new LocalServer.Reply(token.equals("own") ? 200 : 403, body), () -> "192.168.1.34")) {
            String host = "127.0.0.1:" + server.port();
            String headers = " HTTP/1.1\r\nHost: " + host + "\r\n";
            String root = send(server, "GET /orbe-stop/" + headers + "\r\n");
            require(root.startsWith("HTTP/1.1 200") && root.endsWith("<h1>STOP</h1>"));
            String info = send(server, "GET /orbe-stop/api/info" + headers + "\r\n");
            require(info.endsWith("{\"urls\":[]}"));
            String url = "POST /orbe-stop/api/room" + headers + "Content-Type: application/json\r\nContent-Length: 2\r\n";
            require(send(server, url + "Origin: http://" + host + "\r\nAuthorization: Bearer own\r\n\r\n{}").startsWith("HTTP/1.1 200"));
            require(send(server, url + "Origin: http://otro.local\r\n\r\n{}").startsWith("HTTP/1.1 403"));
            require(send(server, "GET /orbe-stop/../rooms.json" + headers + "\r\n").startsWith("HTTP/1.1 404"));
            require(!LocalServer.privateIp("8.8.8.8") && LocalServer.privateIp("192.168.1.34"));
        }
        try (LocalServer lan = new LocalServer(true, 0, Collections.emptyMap(),
                (body, token) -> new LocalServer.Reply(200, body), () -> "192.168.1.34")) {
            String info = send(lan, "GET /orbe-stop/api/info HTTP/1.1\r\nHost: 127.0.0.1:" + lan.port() + "\r\n\r\n");
            require(info.endsWith("{\"urls\":[\"http://192.168.1.34:" + lan.port() + "/orbe-stop/\"]}"));
        }
        System.out.println("Servidor HTTP Android comprobado.");
    }

    private static void checkPackagedFiles(String apk) throws Exception {
        try (ZipFile file = new ZipFile(apk)) {
            ZipEntry payload = file.getEntry("res/raw/stop_payload.zip");
            require(payload != null && payload.getMethod() == ZipEntry.STORED);
            GameFiles resources = GameFiles.load(file.getInputStream(payload));
            for (String required : LocalServer.ASSETS) resources.get("game/" + required);
            require(new String(resources.get("engine/engine.js"), StandardCharsets.UTF_8).contains("stopRequest"));
            require(new String(resources.get("guide/Guia.html"), StandardCharsets.UTF_8).contains("Crear partida en este móvil"));
        }
        System.out.println("Juego, motor y guía leídos desde el APK firmado.");
    }

    private static String send(LocalServer server, String request) throws Exception {
        ByteArrayOutputStream response = new ByteArrayOutputStream();
        server.handle(new ByteArrayInputStream(request.getBytes(StandardCharsets.UTF_8)), response, "127.0.0.1");
        return response.toString("UTF-8");
    }

    private static void require(boolean passed) {
        if (!passed) throw new AssertionError();
    }
}
