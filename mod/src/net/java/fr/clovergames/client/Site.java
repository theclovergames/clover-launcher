package fr.clovergames.client;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import com.mojang.authlib.exceptions.AuthenticationException;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Échanges avec clovergames.fr : présence, amis et messages du menu Clover, sans le launcher.
 *
 * <p>Le mod prouve le compte du joueur comme un serveur Minecraft le ferait, par la même route que
 * le launcher (`/api/launcher/session`) : il appelle `join` chez Mojang avec un `serverId` donné
 * par le site, qui vérifie par `hasJoined`. Le jeton Minecraft ne part que chez Mojang ; le jeton
 * court rendu par le site reste en mémoire le temps de la partie. `HttpURLConnection` plutôt que
 * `java.net.http` : les plus anciennes versions de Minecraft tournent en Java 8. Aucune classe de
 * Minecraft ici : le même fichier sert aux JAR modernes et à ceux de Legacy Fabric (`legacy/`), dont
 * le Gson date de la 1.7.10.
 */
final class Site {
    /** Compte de la partie en cours, fourni par chaque version de Minecraft. */
    interface Account {
        UUID id();

        String name();

        /** `joinServer` de Mojang avec le jeton de la partie, qui ne quitte pas le jeu. */
        void join(String serverId) throws AuthenticationException;
    }

    /** Adresse du site, ou celle donnée au launcher en développement (`CLOVER_SITE_URL`). */
    private static final String SITE_URL = siteUrl();
    /** Attente après une connexion refusée (compte hors ligne, Mojang indisponible), en ms. */
    private static final long AUTH_RETRY_MS = 10 * 60 * 1000;
    /** La même, quand le joueur attend la réponse dans le menu Clover. */
    private static final long MENU_RETRY_MS = 15 * 1000;
    /** Contrat des routes des messages, le même que le launcher. */
    private static final String CONTRACT = "X-Clover-Messages";
    private static final int TIMEOUT_MS = 10_000;
    private static final Gson GSON = new Gson();
    private static final boolean SELFTEST = Boolean.getBoolean("cloverclient.selftest");

    private static String token;
    private static UUID tokenOwner;
    /** Dernière tentative de connexion, pour espacer les essais refusés. */
    private static long authAt;

    private Site() {}

    /** Signale ce joueur en jeu ; rend ceux de `players` qui jouent aussi avec le launcher. */
    static Set<UUID> presence(Account account, List<UUID> players) throws IOException {
        String bearer = token(account, AUTH_RETRY_MS);
        if (bearer == null) return Collections.emptySet();

        JsonArray uuids = new JsonArray();
        for (UUID player : players) uuids.add(new JsonPrimitive(undashed(player)));
        JsonObject body = new JsonObject();
        body.add("uuids", uuids);
        Response response = send("POST", "/api/launcher/presence", body, bearer);
        if (response.status == 401) {
            forget(bearer);
            return Collections.emptySet();
        }
        if (response.status != 200) throw new IOException("presence : HTTP " + response.status);

        Set<UUID> online = new HashSet<>();
        for (JsonElement id : GSON.fromJson(response.body, JsonObject.class).getAsJsonArray("online")) {
            UUID player = dashed(id.getAsString());
            if (player != null) online.add(player);
        }
        return Collections.unmodifiableSet(online);
    }

    /**
     * Route des messages ou des amis (`GET` sans corps, `POST` avec) ; rend la réponse JSON, ou lève
     * l'erreur du site, en français. Bloquant : jamais depuis le thread du jeu.
     */
    static JsonElement call(Account account, String method, String path, JsonObject body) throws IOException {
        for (int attempt = 0; ; attempt++) {
            String bearer = token(account, MENU_RETRY_MS);
            if (bearer == null) throw new IOException("Connexion à ton compte Clover impossible pour l'instant.");
            Response response = send(method, path, body, bearer);
            // Jeton expiré : un nouveau, une seule fois.
            if (response.status == 401 && attempt == 0) {
                forget(bearer);
                continue;
            }
            if (response.status >= 200 && response.status < 300) {
                return response.body.isEmpty() ? null : GSON.fromJson(response.body, JsonElement.class);
            }
            throw new IOException(failure(response));
        }
    }

    /** Message d'erreur du contrat (`{"error": …}`), sinon selon le code HTTP. */
    private static String failure(Response response) {
        try {
            JsonObject json = GSON.fromJson(response.body, JsonObject.class);
            if (json != null && json.has("error") && json.get("error").isJsonPrimitive()) return json.get("error").getAsString();
        } catch (RuntimeException ignored) {
            // Page d'erreur HTML : le code suffit.
        }
        if (response.status == 429) return "Trop de demandes, patiente un instant.";
        if (response.status == 404) return "Pas encore disponible sur le site.";
        return "Le site ne répond pas (HTTP " + response.status + ").";
    }

    private static synchronized void forget(String bearer) {
        if (!bearer.equals(token)) return;
        token = null;
        authAt = 0;
    }

    /** Partagé par la présence et le menu : une seule connexion à la fois. */
    private static synchronized String token(Account account, long retryMs) throws IOException {
        UUID owner = account.id();
        if (token != null && owner.equals(tokenOwner)) return token;
        long now = System.currentTimeMillis();
        if (now - authAt < retryMs) return null;
        authAt = now;

        String uuid = undashed(owner);
        Response challenge = send("GET", "/api/launcher/session?uuid=" + uuid, null, null);
        if (challenge.status != 200) return null;
        String serverId = GSON.fromJson(challenge.body, JsonObject.class).get("serverId").getAsString();
        try {
            account.join(serverId);
        } catch (AuthenticationException e) {
            // Développement (`runClient`, compte hors ligne) : seul un site local de test l'accepte.
            if (!SELFTEST) return null;
        }

        JsonObject body = new JsonObject();
        body.addProperty("uuid", uuid);
        body.addProperty("name", account.name());
        Response session = send("POST", "/api/launcher/session", body, null);
        if (session.status != 200) return null;
        token = GSON.fromJson(session.body, JsonObject.class).get("token").getAsString();
        tokenOwner = owner;
        return token;
    }

    /** `body` JSON, ou `null` (GET). */
    private static Response send(String method, String path, JsonObject body, String bearer) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) URI.create(SITE_URL + path).toURL().openConnection();
        try {
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setRequestProperty("User-Agent", "CloverClient");
            if (bearer != null) {
                connection.setRequestProperty("Authorization", "Bearer " + bearer);
                connection.setRequestProperty(CONTRACT, "1");
            }
            connection.setRequestMethod(method);
            if (body != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = connection.getOutputStream()) {
                    out.write(GSON.toJson(body).getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = connection.getResponseCode();
            InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            return new Response(status, stream == null ? "" : read(stream));
        } finally {
            connection.disconnect();
        }
    }

    private static String read(InputStream stream) throws IOException {
        try (InputStream in = stream) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            for (int count; (count = in.read(buffer)) != -1; ) out.write(buffer, 0, count);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static String undashed(UUID uuid) {
        return uuid.toString().replace("-", "");
    }

    /** UUID du site, sans tirets ; `null` s'il est illisible. */
    private static UUID dashed(String plain) {
        if (plain.length() != 32) return null;
        try {
            return UUID.fromString(plain.replaceFirst("(.{8})(.{4})(.{4})(.{4})(.{12})", "$1-$2-$3-$4-$5"));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static String siteUrl() {
        String override = System.getenv("CLOVER_SITE_URL");
        return override == null || override.trim().isEmpty() ? "https://clovergames.fr" : override.replaceAll("/+$", "");
    }

    private static final class Response {
        final int status;
        final String body;

        Response(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }
}
