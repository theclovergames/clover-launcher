package fr.clovergames.client;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

/**
 * API locale du Clover Launcher, donnée au jeu par `CLOVER_LAUNCHER` (`127.0.0.1:<port>:<jeton>`) :
 * une requête JSON par ligne, réponse `{"ok": …}` ou `{"error": "…"}`. Sans cette variable (jeu
 * lancé par un autre launcher), rien de ce qui en dépend n'apparaît. Appels bloquants : jamais
 * depuis le thread du jeu.
 */
final class Launcher {
    private static final Gson GSON = new Gson();
    private static final String HOST;
    private static final int PORT;
    private static final String TOKEN;

    static {
        String[] parts = String.valueOf(System.getenv("CLOVER_LAUNCHER")).split(":");
        int port = -1;
        if (parts.length == 3) {
            try {
                port = Integer.parseInt(parts[1]);
            } catch (NumberFormatException ignored) {
                // Variable invalide : comme absente.
            }
        }
        HOST = port > 0 ? parts[0] : null;
        PORT = port;
        TOKEN = port > 0 ? parts[2] : null;
    }

    private Launcher() {}

    static boolean present() {
        return HOST != null;
    }

    /** `cmd` avec ses paramètres `args` (peut être `null`) ; rend la valeur de `ok`. */
    static JsonElement call(String cmd, JsonObject args) throws IOException {
        if (!present()) throw new IOException("Lance le jeu depuis le Clover Launcher pour ça.");
        JsonObject request = args == null ? new JsonObject() : args;
        request.addProperty("token", TOKEN);
        request.addProperty("player", Friends.myId());
        request.addProperty("cmd", cmd);
        try (Socket socket = new Socket()) {
            try {
                socket.connect(new InetSocketAddress(HOST, PORT), 2_000);
            } catch (IOException e) {
                throw new IOException("Ouvre le Clover Launcher pour ça.", e);
            }
            // Connexion Microsoft dans le navigateur : jusqu'à 5 min côté launcher.
            socket.setSoTimeout(cmd.equals("login") ? 330_000 : 30_000);
            OutputStream out = socket.getOutputStream();
            out.write((GSON.toJson(request) + "\n").getBytes(StandardCharsets.UTF_8));
            out.flush();
            String line = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8)).readLine();
            if (line == null) throw new IOException("launcher : pas de réponse");
            JsonObject reply = GSON.fromJson(line, JsonObject.class);
            if (reply.has("error")) throw new IOException(reply.get("error").getAsString());
            return reply.get("ok");
        }
    }
}
