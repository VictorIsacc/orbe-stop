package com.orbe.stop;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.content.res.ColorStateList;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.text.InputType;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.text.style.StyleSpan;
import android.util.AtomicFile;
import android.view.Gravity;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

public final class MainActivity extends Activity {
    private static final long WELCOME_DURATION_MS = 5000;
    private static final String ENGINE = "https://orbe-stop-engine.invalid";
    private static final String ENGINE_PAGE = ENGINE + "/android/engine/index.html";
    private static final String HOME = LocalServer.url(LocalServer.LOOPBACK);
    private LinearLayout root;
    private WebView engine;
    private WebView browser;
    private volatile LocalServer server;
    private volatile boolean engineReady;
    private boolean host;
    private boolean closing;
    private boolean starting;
    private String entry = "";
    private Map<String, byte[]> assets;
    private GameFiles files;
    private AtomicFile rooms;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(20, 25, 31));
        getWindow().setNavigationBarColor(Color.rgb(20, 25, 31));
        rooms = new AtomicFile(new File(getFilesDir(), "rooms.json"));
        try {
            files = GameFiles.load(getResources().openRawResource(R.raw.stop_payload));
            assets = new HashMap<>();
            for (String name : LocalServer.ASSETS) assets.put(name, files.get("game/" + name));
        } catch (IOException | android.content.res.Resources.NotFoundException error) {
            android.util.Log.e("STOP", "Error leyendo los recursos incluidos", error);
            root();
            root.addView(label("No se pudo iniciar STOP", 24));
            root.addView(label("Error al leer los recursos incluidos. " + error.getMessage(), 16));
            root.addView(button("Cerrar", this::finish));
            return;
        }
        if (state == null) showWelcome();
        else showHome();
    }

    private void root() {
        if (browser != null) {
            root.removeView(browser);
            browser.destroy();
            browser = null;
        }
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(32, 40, 50));
        setContentView(root);
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private Button button(String text, Runnable action) {
        Button button = new Button(this);
        button.setAllCaps(false);
        button.setText(text);
        button.setOnClickListener(view -> action.run());
        return button;
    }

    private TextView label(String text, int size) {
        TextView view = new TextView(this);
        view.setTextColor(Color.rgb(255, 248, 235));
        view.setTextSize(size);
        view.setText(text);
        view.setPadding(dp(6), dp(6), dp(6), dp(6));
        return view;
    }

    private void showWelcome() {
        root();
        LinearLayout welcome = root;
        welcome.setGravity(Gravity.CENTER);
        welcome.setBackgroundColor(Color.rgb(20, 25, 31));
        ImageView seal = new ImageView(this);
        seal.setImageResource(R.drawable.orbe_seal);
        seal.setContentDescription("Orbe Technology Company, by Vigabar®");
        welcome.addView(seal, new LinearLayout.LayoutParams(dp(216), dp(216)));
        welcome.postDelayed(() -> {
            if (root == welcome && !isFinishing() && !isDestroyed()) showHome();
        }, WELCOME_DURATION_MS);
    }

    private void showHome() {
        root();
        root.setBackgroundColor(Color.rgb(20, 25, 31));
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        root.addView(scroll);
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(20), dp(20), dp(20), dp(28));
        scroll.addView(content);
        LinearLayout identity = new LinearLayout(this);
        identity.setGravity(Gravity.CENTER_VERTICAL);
        identity.setPadding(dp(18), dp(16), dp(18), dp(16));
        identity.setBackground(homeSurface(Color.rgb(43, 31, 39)));
        LinearLayout gameBrand = new LinearLayout(this);
        gameBrand.setOrientation(LinearLayout.VERTICAL);
        gameBrand.setPadding(0, 0, dp(8), 0);
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.stop_icon);
        logo.setContentDescription("STOP");
        gameBrand.addView(logo, new LinearLayout.LayoutParams(-1, dp(100)));
        gameBrand.addView(label("Una letra para todos. ¿Cuántas palabras puedes encontrar?", 14));
        identity.addView(gameBrand, new LinearLayout.LayoutParams(0, -2, 1));
        ImageView seal = new ImageView(this);
        seal.setImageResource(R.drawable.orbe_seal);
        seal.setContentDescription("Orbe Technology Company, by Vigabar®");
        identity.addView(seal, new LinearLayout.LayoutParams(dp(92), dp(92)));
        content.addView(identity, new LinearLayout.LayoutParams(-1, -2));

        homeAction(content, server != null && host ? "Volver a la sala de este móvil" : "Crear partida en este móvil",
                "Haz de anfitrión en la misma wifi", true, () -> start(true));
        homeAction(content, "Unirme a una partida", "Usa el enlace o la dirección del anfitrión", false, this::join);
        homeAction(content, "Jugar por Internet", "Partidas en directo, con plazo y ligas", false, () -> start(false, "online"));
        homeAction(content, "Practicar en solitario", "Juega a tu ritmo", false, () -> start(false));
        homeAction(content, "Guía del juego", "Configuración, partidas y puntuación", false, this::guide);
        if (server != null && host) homeAction(content, "Detener servidor", "Cierra la conexión con los invitados", false, () ->
            new AlertDialog.Builder(this).setTitle("Detener servidor")
                .setMessage("Los demás jugadores perderán la conexión. Podrás recuperar la sala desde este móvil al volver a abrirla.")
                .setPositiveButton("Detener", (dialog, selected) -> { stop(); showHome(); })
                .setNegativeButton("Continuar jugando", null).show());
        homeAction(content, "Salir", "Cerrar STOP", false, this::exitGame);
    }

    private GradientDrawable homeSurface(int color) {
        GradientDrawable surface = new GradientDrawable();
        surface.setCornerRadius(dp(18));
        surface.setColor(color);
        surface.setStroke(dp(1), Color.rgb(67, 75, 88));
        return surface;
    }

    private void homeAction(LinearLayout parent, String title, String detail, boolean featured, Runnable action) {
        Button control = button(title, action);
        int detailStart = title.length() + 1;
        SpannableString copy = new SpannableString(title + "\n" + detail);
        copy.setSpan(new StyleSpan(Typeface.BOLD), 0, title.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        copy.setSpan(new RelativeSizeSpan(.82f), detailStart, copy.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        copy.setSpan(new ForegroundColorSpan(featured ? 0xFFFFE0DE : 0xFFBBC7D6),
                detailStart, copy.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        control.setText(copy);
        control.setTextSize(17);
        control.setTextColor(Color.WHITE);
        control.setGravity(Gravity.CENTER_VERTICAL | Gravity.START);
        control.setPadding(dp(16), dp(11), dp(16), dp(11));
        control.setMinHeight(dp(68));
        control.setStateListAnimator(null);
        control.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33FFFFFF),
                homeSurface(featured ? 0xFFAA2A36 : 0xFF232D39), null));
        LinearLayout.LayoutParams row = new LinearLayout.LayoutParams(-1, -2);
        row.topMargin = dp(10);
        parent.addView(control, row);
    }

    private void start(boolean lan) {
        start(lan, lan ? "crear" : "practica");
    }

    private void start(boolean lan, String destination) {
        if (starting) return;
        entry = destination;
        if (server != null && (host || !lan)) {
            showGame(HOME + "?" + entry + "=1");
            return;
        }
        if (server != null) stop();
        starting = true;
        host = lan;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (engineReady) {
            launchServer();
            return;
        }
        if (engine == null) {
            try { prepareEngine(); }
            catch (RuntimeException error) { failStart("Actualiza Android System WebView para ejecutar STOP."); }
        }
    }

    private void launchServer() {
        try {
            server = new LocalServer(host, assets, this::evaluate, () -> WifiAddress.find(this));
            starting = false;
            showGame(HOME + "?" + entry + "=1");
        } catch (IOException error) {
            failStart("No se pudo abrir el puerto 8787 en este móvil. Cierra la otra instancia y vuelve a intentarlo.");
        }
    }

    private void failStart(String error) {
        starting = false;
        host = false;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        message(error);
    }

    private void prepareEngine() {
        engine = webView(this);
        engine.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.getUrl().toString().equals(ENGINE_PAGE);
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (url.equals(ENGINE + "/public/rooms.js")) return response("rooms.js", assets.get("rooms.js"));
                if (url.equals(ENGINE + "/public/game.js") || url.equals(ENGINE + "/public/game.js?v=0.2.8")) {
                    return response("game.js", assets.get("game.js"));
                }
                String file;
                if (url.equals(ENGINE_PAGE)) file = "engine/index.html";
                else if (url.equals(ENGINE + "/android/engine/engine.js")) file = "engine/engine.js";
                else return blocked();
                try { return response(file, files.get(file)); }
                catch (IOException error) { return blocked(); }
            }

            @Override public void onPageFinished(WebView view, String url) {
                if (url.equals(ENGINE_PAGE)) initEngine(view, 0);
            }
        });
        engine.loadUrl(ENGINE_PAGE);
    }

    private void initEngine(WebView view, int attempt) {
        if (closing || view != engine || engineReady) return;
        view.evaluateJavascript("Boolean(window.stopReady)", ready -> {
            if (closing || view != engine || engineReady) return;
            if (!"true".equals(ready)) {
                if (attempt < 25) getWindow().getDecorView().postDelayed(() -> initEngine(view, attempt + 1), 100);
                else {
                    engine = null;
                    view.destroy();
                    failStart("El motor no pudo iniciarse. Comprueba que Android System WebView esté actualizado.");
                }
                return;
            }
            String saved = "[]";
            if (rooms.getBaseFile().exists()) {
                try { saved = new JSONArray(new String(rooms.readFully(), "UTF-8")).toString(); }
                catch (Exception error) { message("No se pudieron recuperar las salas guardadas."); }
            }
            view.evaluateJavascript("window.stopStart(" + saved + "); true", initialized -> {
                if (closing || view != engine) return;
                if ("true".equals(initialized)) {
                    engineReady = true;
                    if (starting) launchServer();
                } else failStart("No se pudo iniciar el motor de STOP.");
            });
        });
    }

    private LocalServer.Reply evaluate(String body, String token) throws Exception {
        CompletableFuture<LocalServer.Reply> reply = new CompletableFuture<>();
        AtomicBoolean expired = new AtomicBoolean();
        runOnUiThread(() -> {
            if (expired.get() || !engineReady || engine == null || closing || server == null) {
                reply.completeExceptionally(new IOException("Servidor detenido"));
                return;
            }
            String script = "window.stopRequest(" + JSONObject.quote(body) + "," + JSONObject.quote(token) + ")";
            engine.evaluateJavascript(script, output -> {
                try {
                    Object value = new JSONTokener(output).nextValue();
                    if (!(value instanceof String)) throw new IOException("Respuesta del motor");
                    JSONObject response = new JSONObject((String) value);
                    JSONArray saved = response.optJSONArray("saved");
                    if (saved != null) save(saved);
                    reply.complete(new LocalServer.Reply(response.getInt("status"), response.getJSONObject("data").toString()));
                } catch (Exception error) { reply.completeExceptionally(error); }
            });
        });
        try { return reply.get(3, TimeUnit.SECONDS); }
        finally { expired.set(true); }
    }

    private void save(JSONArray state) throws IOException {
        FileOutputStream file = rooms.startWrite();
        try {
            file.write(state.toString().getBytes("UTF-8"));
            rooms.finishWrite(file);
        } catch (IOException error) {
            rooms.failWrite(file);
            throw error;
        }
    }

    private void join() {
        EditText link = new EditText(this);
        link.setSingleLine(true);
        link.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        link.setHint("http://192.168.1.34:8787/orbe-stop/");
        link.setText(getPreferences(MODE_PRIVATE).getString("address", ""));
        AlertDialog form = new AlertDialog.Builder(this).setTitle("Dirección del anfitrión")
            .setMessage("Pega el enlace de la sala o escribe la IP del dispositivo anfitrión.")
            .setView(link).setPositiveButton("Conectar", null).setNegativeButton("Cancelar", null).create();
        form.setOnShowListener(dialog -> form.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(view -> {
            String address = joinAddress(link.getText().toString());
            if (address == null) { link.setError("Usa una dirección IP privada de tu red."); return; }
            getPreferences(MODE_PRIVATE).edit().putString("address", address).apply();
            form.dismiss();
            showGame(address);
        }));
        form.show();
    }

    private static String joinAddress(String input) {
        String address = input.trim();
        if (!address.contains("://")) address = "http://" + address;
        try {
            Uri parsed = Uri.parse(address);
            if (!"http".equals(parsed.getScheme()) || !LocalServer.privateIp(parsed.getHost())
                || LocalServer.LOOPBACK.equals(parsed.getHost()) || parsed.getEncodedUserInfo() != null
                || parsed.getFragment() != null) return null;
            int port = parsed.getPort() == -1 ? LocalServer.PORT : parsed.getPort();
            if (port < 1 || port > 65535 || !parsed.getEncodedAuthority().equals(parsed.getHost()
                + (parsed.getPort() == -1 ? "" : ":" + port))) return null;
            String path = parsed.getEncodedPath();
            if (path != null && !path.isEmpty() && !path.equals("/") && !path.equals("/orbe-stop")
                && !path.equals(LocalServer.PATH)) return null;
            String query = parsed.getEncodedQuery();
            if (query != null && !query.matches("sala=[0-9A-Fa-f]{10}")) return null;
            return "http://" + parsed.getHost() + ":" + port + LocalServer.PATH + (query == null ? "" : "?" + query);
        } catch (RuntimeException error) { return null; }
    }

    private void shareLocalLink(String value) {
        Uri link = Uri.parse(value);
        String fragment = link.getEncodedFragment();
        if (!"https".equals(link.getScheme()) || !"victorisacc.github.io".equals(link.getEncodedAuthority())
                || !LocalServer.PATH.equals(link.getEncodedPath()) || link.getEncodedQuery() != null
                || fragment == null || !fragment.matches("wifi=[0-9.]{7,15}:[1-9][0-9]{0,4}/[0-9A-Fa-f]{10}")) {
            throw new IllegalArgumentException("Invitación incorrecta");
        }
        String[] parts = fragment.substring("wifi=".length()).split("/");
        if (joinAddress("http://" + parts[0] + LocalServer.PATH + "?sala=" + parts[1]) == null) {
            throw new IllegalArgumentException("Dirección de sala incorrecta");
        }
        Intent share = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, value + "\nOrbe Technology Company · By Vigabar");
        for (String packageName : new String[] { "com.whatsapp", "com.whatsapp.w4b" }) {
            try {
                startActivity(new Intent(share).setPackage(packageName));
                return;
            } catch (ActivityNotFoundException ignored) {
                // Try WhatsApp Business or the system share sheet.
            }
        }
        startActivity(Intent.createChooser(share, "Compartir invitación de STOP"));
    }

    private void showGame(String address) {
        root();
        LinearLayout bar = new LinearLayout(this);
        root.addView(bar);
        bar.addView(button("Inicio", this::showHome));
        bar.addView(button("Guía", this::guide));
        bar.addView(button("Salir", this::exitGame));
        browser = webView(this);
        WebSettings settings = browser.getSettings();
        settings.setUserAgentString(settings.getUserAgentString() + " OrbeSTOPAndroid");
        final Uri allowed = Uri.parse(address);
        browser.setWebChromeClient(new android.webkit.WebChromeClient() {
            @Override public boolean onJsPrompt(WebView view, String url, String message, String value, android.webkit.JsPromptResult result) {
                Uri source = Uri.parse(url);
                boolean inGame = "http".equals(source.getScheme()) && allowed.getEncodedAuthority().equals(source.getEncodedAuthority())
                    && source.getEncodedPath() != null && source.getEncodedPath().startsWith(LocalServer.PATH);
                if (inGame && "orbe-stop:notification-permission".equals(message)) {
                    NotificationManager manager = getSystemService(NotificationManager.class);
                    if (manager.areNotificationsEnabled()) result.confirm("ok");
                    else if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[] { android.Manifest.permission.POST_NOTIFICATIONS }, 11);
                        result.confirm("requested");
                    } else result.confirm("disabled");
                    return true;
                }
                if (inGame && "orbe-stop:room-notification".equals(message)) {
                    try {
                        roomNotification(new JSONObject(value));
                        result.confirm("ok");
                    } catch (org.json.JSONException | SecurityException error) { result.cancel(); }
                    return true;
                }
                if (host && url.startsWith(HOME) && "orbe-stop:share-local".equals(message)) {
                    try {
                        shareLocalLink(value);
                        result.confirm("ok");
                    } catch (IllegalArgumentException | ActivityNotFoundException error) {
                        result.cancel();
                    }
                    return true;
                }
                if (!url.startsWith(HOME) || !"orbe-stop:share-png".equals(message)) return false;
                try {
                    ResultsProvider.share(MainActivity.this, value);
                    result.confirm("ok");
                } catch (IOException | IllegalArgumentException | ActivityNotFoundException error) {
                    result.cancel();
                }
                return true;
            }
        });
        browser.setWebViewClient(new WebViewClient() {
            private boolean allowedOrigin(Uri uri) {
                return "http".equals(uri.getScheme()) && allowed.getEncodedAuthority().equals(uri.getEncodedAuthority())
                    && uri.getEncodedPath() != null && uri.getEncodedPath().startsWith(LocalServer.PATH);
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                boolean whatsapp = "wa.me".equals(url.getEncodedAuthority()) && "/".equals(url.getPath());
                boolean lookup = "www.google.com".equals(url.getEncodedAuthority()) && "/search".equals(url.getPath());
                if (request.isForMainFrame() && request.hasGesture() && "https".equals(url.getScheme()) && (whatsapp || lookup)) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
                    catch (ActivityNotFoundException error) { message("No hay una aplicación para abrir el enlace."); }
                    return true;
                }
                return !allowedOrigin(request.getUrl());
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return allowedOrigin(request.getUrl()) || allowedCloud(request) ? null : blocked();
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) message("No se pudo abrir el juego. Comprueba la red y mantén STOP abierto en el anfitrión.");
            }
        });
        root.addView(browser, new LinearLayout.LayoutParams(-1, 0, 1));
        browser.loadUrl(address);
    }

    private void roomNotification(JSONObject data) {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return;
        String title = data.optString("title");
        String body = data.optString("body");
        if (title.isEmpty() || title.length() > 80 || body.isEmpty()) return;
        body = body.substring(0, Math.min(body.length(), 300));
        boolean silent = data.optBoolean("silent", true);
        String channel = silent ? "stop-room-silent" : "stop-room";
        manager.createNotificationChannel(new NotificationChannel(channel, silent ? "Avisos silenciosos de STOP" : "Avisos de partida",
            silent ? NotificationManager.IMPORTANCE_LOW : NotificationManager.IMPORTANCE_DEFAULT));
        Intent launch = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent open = PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE);
        manager.notify(1, new Notification.Builder(this, channel).setSmallIcon(R.drawable.stop_icon)
            .setContentTitle(title).setContentText(body).setContentIntent(open).setAutoCancel(true).build());
    }

    private static boolean allowedCloud(WebResourceRequest request) {
        Uri url = request.getUrl();
        if (request.isForMainFrame() || !"https".equals(url.getScheme())) return false;
        String authority = url.getEncodedAuthority();
        return "identitytoolkit.googleapis.com".equals(authority)
            || "securetoken.googleapis.com".equals(authority)
            || "orbe-stop-default-rtdb.europe-west1.firebasedatabase.app".equals(authority);
    }

    private static WebView webView(Context context) {
        WebView view = new WebView(context);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, false);
        return view;
    }

    private static WebResourceResponse response(String file, byte[] bytes) {
        return new WebResourceResponse(LocalServer.mime(file).split(";")[0], "UTF-8", new ByteArrayInputStream(bytes));
    }

    private static WebResourceResponse blocked() {
        return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", new HashMap<>(),
            new ByteArrayInputStream(new byte[0]));
    }

    private void guide() {
        WebView manual = new WebView(this);
        manual.getSettings().setAllowFileAccess(false);
        manual.getSettings().setAllowContentAccess(false);
        manual.getSettings().setBlockNetworkLoads(true);
        try { manual.loadDataWithBaseURL(null, new String(files.get("guide/Guia.html"), "UTF-8"), "text/html", "UTF-8", null); }
        catch (IOException error) { message("La guía no está disponible."); return; }
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle("Guía de STOP").setView(manual)
            .setPositiveButton("Cerrar", null).create();
        dialog.setOnDismissListener(ignored -> manual.destroy());
        dialog.show();
    }

    private void message(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    private void stop() {
        LocalServer previous = server;
        server = null;
        host = false;
        starting = false;
        if (previous != null) {
            try { previous.close(); } catch (IOException ignored) { }
        }
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private void exitGame() {
        if (server != null && host || browser != null) {
            new AlertDialog.Builder(this).setTitle("Salir de STOP")
                .setMessage(server != null && host
                    ? "Si sales, los demás jugadores perderán la conexión."
                    : "¿Quieres cerrar el juego?")
                .setPositiveButton("Salir", (dialog, which) -> finish())
                .setNegativeButton("Seguir jugando", null).show();
        } else finish();
    }

    @Override public void onBackPressed() {
        if (browser != null) showHome();
        else exitGame();
    }

    @Override protected void onDestroy() {
        closing = true;
        stop();
        if (browser != null) { root.removeView(browser); browser.destroy(); }
        if (engine != null) engine.destroy();
        super.onDestroy();
    }
}
