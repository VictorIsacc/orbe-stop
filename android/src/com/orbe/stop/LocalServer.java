package com.orbe.stop;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

final class LocalServer implements AutoCloseable {
    static final String PATH = "/orbe-stop/";
    static final int PORT = 8787;
    static final String LOOPBACK = "127.0.0.1";
    static final String[] ASSETS = {
        "index.html", "style.css", "app.js", "game.js", "rooms.js", "transport.js", "qr.js",
        "words.js", "online-ui.js", "cloud.js", "firebase-config.js", "sounds.js", "lan-invite.js", "manifest.webmanifest", "sw.js", "assets/logo.svg", "assets/icon-192.png",
        "assets/icon-512.png", "assets/icon-maskable.png", "assets/apple-touch.png", "assets/share.png", "assets/orbe-symbol.webp", "assets/orbe-seal.webp", "assets/orbe-wordmark.webp",
        "assets/stop.wav", "assets/siguiente-ronda.wav"
    };
    private static final String JSON = "application/json; charset=utf-8";
    private final ServerSocket listener;
    private final ThreadPoolExecutor workers = new ThreadPoolExecutor(4, 12, 45, TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(32));
    private final Map<String, byte[]> assets;
    private final Bridge bridge;
    private final Supplier<String> invitationIp;

    interface Bridge {
        Reply run(String json, String token) throws Exception;
    }

    static final class Reply {
        final int status;
        final String body;
        Reply(int status, String body) { this.status = status; this.body = body; }
    }

    LocalServer(boolean lan, Map<String, byte[]> assets, Bridge bridge, Supplier<String> invitationIp) throws IOException {
        this(lan, PORT, assets, bridge, invitationIp);
    }

    LocalServer(boolean lan, int port, Map<String, byte[]> assets, Bridge bridge, Supplier<String> invitationIp) throws IOException {
        this.assets = assets;
        this.bridge = bridge;
        this.invitationIp = invitationIp;
        listener = new ServerSocket();
        try {
            listener.setReuseAddress(true);
            listener.bind(new InetSocketAddress(lan ? "0.0.0.0" : LOOPBACK, port));
        } catch (IOException error) {
            listener.close();
            throw error;
        }
        new Thread(this::accept, "STOP-LAN").start();
    }

    int port() { return listener.getLocalPort(); }

    private void accept() {
        while (!listener.isClosed()) {
            try {
                Socket socket = listener.accept();
                try { workers.execute(() -> serve(socket)); }
                catch (RejectedExecutionException error) { socket.close(); }
            } catch (IOException error) {
                if (!listener.isClosed()) {
                    try { close(); } catch (IOException ignored) { }
                }
            }
        }
    }

    private void serve(Socket socket) {
        try (Socket connection = socket) {
            if (!privateIp(connection.getInetAddress().getHostAddress())) return;
            connection.setSoTimeout(2500);
            InputStream in = new BufferedInputStream(connection.getInputStream());
            OutputStream out = connection.getOutputStream();
            try {
                handle(in, out, connection.getLocalAddress().getHostAddress());
            } catch (IllegalArgumentException | EOFException error) {
                error(out, 400, "Solicitud incorrecta.");
            }
        } catch (IOException ignored) {
            // The browser may cancel a request when a player leaves or switches networks.
        }
    }

    void handle(InputStream in, OutputStream out, String localIp) throws IOException {
        String[] request = line(in).split(" ", -1);
        if (request.length != 3 || (!request[2].equals("HTTP/1.1") && !request[2].equals("HTTP/1.0"))) {
            error(out, 400, "Solicitud incorrecta.");
            return;
        }
        Map<String, String> headers = new HashMap<>();
        boolean ended = false;
        for (int i = 0; i < 40; i++) {
            String header = line(in);
            if (header.isEmpty()) { ended = true; break; }
            int colon = header.indexOf(':');
            if (colon < 1) throw new IllegalArgumentException();
            String key = header.substring(0, colon).toLowerCase(Locale.ROOT);
            if (headers.putIfAbsent(key, header.substring(colon + 1).trim()) != null) {
                // A repeated ordinary header is harmless. Authority and framing headers are unique.
                if (key.equals("host") || key.equals("origin") || key.equals("content-length")
                        || key.equals("authorization") || key.equals("transfer-encoding")) {
                    throw new IllegalArgumentException();
                }
            }
        }
        if (!ended || headers.containsKey("transfer-encoding")) throw new IllegalArgumentException();
        String host = headers.get("host");
        if (!(localIp + ":" + port()).equals(host) || headers.containsKey("origin")
                && !("http://" + host).equals(headers.get("origin"))) {
            error(out, 403, "Usa la dirección local indicada en STOP.");
            return;
        }
        URI target = URI.create(request[1]);
        if (target.isAbsolute() || target.getRawAuthority() != null || target.getRawFragment() != null) {
            throw new IllegalArgumentException();
        }
        String method = request[0];
        String path = target.getRawPath();
        if (method.equals("GET") && "/".equals(path)) {
            respond(out, 302, JSON, new byte[0], "Location: " + PATH + "\r\n");
            return;
        }
        if (method.equals("GET") && (PATH + "api/info").equals(path)) {
            String ip = localIp.equals(LOOPBACK) && !listener.getInetAddress().isLoopbackAddress()
                ? invitationIp.get() : localIp;
            String link = privateIp(ip) && !LOOPBACK.equals(ip) ? "\"" + localUrl(ip) + "\"" : "";
            sendJson(out, 200, "{\"urls\":[" + link + "]}");
            return;
        }
        if (method.equals("POST") && (PATH + "api/room").equals(path)) {
            String contentType = headers.getOrDefault("content-type", "");
            if (!contentType.equals("application/json") && !contentType.startsWith("application/json;")) {
                error(out, 415, "Formato de solicitud incorrecto.");
                return;
            }
            int length = Integer.parseInt(headers.getOrDefault("content-length", "-1"));
            if (length < 0) throw new IllegalArgumentException();
            if (length > 16000) { error(out, 413, "Solicitud demasiado grande."); return; }
            byte[] data = new byte[length];
            for (int offset = 0; offset < length;) {
                int count = in.read(data, offset, length - offset);
                if (count < 0) throw new EOFException();
                offset += count;
            }
            String authorization = headers.getOrDefault("authorization", "");
            String token = authorization.startsWith("Bearer ") ? authorization.substring(7) : "";
            Reply reply;
            try {
                reply = bridge.run(new String(data, StandardCharsets.UTF_8), token);
            } catch (Exception failure) {
                error(out, 503, "El anfitrión no está disponible. Mantén STOP abierto en el móvil.");
                return;
            }
            sendJson(out, reply.status, reply.body);
            return;
        }
        String asset = PATH.equals(path) ? "index.html" : path != null && path.startsWith(PATH)
            ? path.substring(PATH.length()) : "";
        byte[] content = assets.get(asset);
        if (!method.equals("GET") || content == null) {
            error(out, 404, "Página no encontrada.");
            return;
        }
        respond(out, 200, mime(asset), content, "");
    }

    static boolean privateIp(String ip) {
        if (ip == null) return false;
        String[] parts = ip.split("\\.", -1);
        if (parts.length != 4) return false;
        int[] number = new int[4];
        for (int i = 0; i < parts.length; i++) {
            if (!parts[i].matches("0|[1-9][0-9]{0,2}")) return false;
            number[i] = Integer.parseInt(parts[i]);
            if (number[i] > 255) return false;
        }
        return ip.equals(LOOPBACK) || number[0] == 10 || number[0] == 192 && number[1] == 168
            || number[0] == 172 && number[1] >= 16 && number[1] <= 31
            || number[0] == 169 && number[1] == 254;
    }

    static String url(String ip) { return "http://" + ip + ":" + PORT + PATH; }
    private String localUrl(String ip) { return "http://" + ip + ":" + port() + PATH; }

    private static String line(InputStream in) throws IOException {
        ByteArrayOutputStream result = new ByteArrayOutputStream();
        while (result.size() < 4096) {
            int value = in.read();
            if (value < 0) throw new EOFException();
            if (value == '\r') {
                if (in.read() != '\n') throw new IllegalArgumentException();
                return result.toString("US-ASCII");
            }
            if (value < 32 && value != '\t' || value > 126) throw new IllegalArgumentException();
            result.write(value);
        }
        throw new IllegalArgumentException();
    }

    static String mime(String name) {
        if (name.endsWith(".js")) return "text/javascript; charset=utf-8";
        if (name.endsWith(".html")) return "text/html; charset=utf-8";
        if (name.endsWith(".css")) return "text/css; charset=utf-8";
        if (name.endsWith(".png")) return "image/png";
        if (name.endsWith(".webp")) return "image/webp";
        if (name.endsWith(".wav")) return "audio/wav";
        if (name.endsWith(".svg")) return "image/svg+xml";
        return "application/manifest+json";
    }

    private static void error(OutputStream out, int status, String message) throws IOException {
        sendJson(out, status, "{\"error\":\"" + message + "\"}");
    }

    private static void sendJson(OutputStream out, int status, String body) throws IOException {
        respond(out, status, JSON, body.getBytes(StandardCharsets.UTF_8), "");
    }

    private static void respond(OutputStream out, int status, String type, byte[] body, String extra) throws IOException {
        String headers = "HTTP/1.1 " + status + " STOP\r\nConnection: close\r\n"
            + "Content-Type: " + type + "\r\nContent-Length: " + body.length + "\r\n"
            + "Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\n"
            + "Content-Security-Policy: default-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' https://orbe-stop-default-rtdb.europe-west1.firebasedatabase.app https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'\r\n"
            + extra + "\r\n";
        out.write(headers.getBytes(StandardCharsets.US_ASCII));
        out.write(body);
        out.flush();
    }

    @Override public void close() throws IOException {
        try { listener.close(); }
        finally { workers.shutdown(); }
    }
}
