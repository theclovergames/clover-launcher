package fr.clovergames.client;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Chat avec un ami ou un groupe d'amis dans le menu Clover, directement avec le site (launcher
 * ouvert ou non) : ses derniers messages (relus toutes les 4 secondes tant que la conversation est
 * ouverte), l'envoi et, avec un ami, les réactions. L'historique complet et les GIF restent dans le
 * launcher.
 */
public final class Chat {
    /** Message : `mine` et `theirs` sont les réactions (un émoji chacun, ou `null`). */
    public static final class Message {
        public final long id, at;
        public final boolean fromMe, gif, deleted;
        /** `sender` : pseudo de l'auteur dans un groupe, `null` avec un ami. */
        public final String text, mine, theirs, sender;

        /** Message au format du site (`/api/launcher/messages/{ami}` ou d'un groupe) ; un GIF y devient son titre. */
        Message(JsonObject json) {
            id = json.get("id").getAsLong();
            at = json.has("at") ? json.get("at").getAsLong() : 0;
            fromMe = flag(json, "fromMe");
            gif = "gif".equals(string(json, "kind"));
            deleted = flag(json, "deleted");
            String body = string(json, "body");
            text = body == null ? "" : body.replace('§', ' ');
            JsonObject reactions = json.has("reactions") && json.get("reactions").isJsonObject() ? json.getAsJsonObject("reactions") : new JsonObject();
            mine = string(reactions, "mine");
            theirs = string(reactions, "theirs");
            JsonElement author = json.get("sender");
            sender = author != null && author.isJsonObject() ? string(author.getAsJsonObject(), "name").replace('§', ' ') : null;
        }

        private static boolean flag(JsonObject json, String key) {
            return json.has(key) && json.get(key).isJsonPrimitive() && json.get(key).getAsBoolean();
        }

        private static String string(JsonObject json, String key) {
            return json.has(key) && !json.get(key).isJsonNull() ? json.get(key).getAsString() : null;
        }
    }

    /** Réactions proposées, celles du launcher. */
    public static final String[] REACTIONS = {"❤️", "😂", "😮", "😢", "😡", "👍"};
    public static final int BODY_MAX = 1000;
    private static final long POLL_MS = 4000;
    /** Messages affichés : les plus récents, l'historique reste dans le launcher. */
    private static final int PAGE = 30;
    private static final String MESSAGES = "/api/launcher/messages/";

    /** Route de la conversation ouverte (ami ou groupe), `null` si aucune ; `group` pour un groupe. */
    private static volatile String route;
    private static volatile boolean group;
    private static volatile List<Message> messages = Collections.emptyList();
    private static volatile boolean loaded, loading, canWrite, sending;
    private static volatile String error;
    private static volatile long polledAt;

    private Chat() {}

    /** Ouvre la conversation avec l'ami `uuid` ; `null` la ferme. */
    public static void open(String uuid) {
        // Identifiant mis dans l'adresse de la route : seulement un UUID.
        start(uuid != null && uuid.matches("[0-9a-fA-F-]{32,36}") ? MESSAGES + uuid : null, false);
    }

    /** Ouvre le groupe `id`. */
    public static void openGroup(long id) {
        start("/api/launcher/groups/" + id, true);
    }

    public static boolean inGroup(long id) {
        return group && loaded && error == null && ("/api/launcher/groups/" + id).equals(route)
                && !Accounts.changing() && Terms.chatAccepted() && Boolean.TRUE.equals(Terms.accepted());
    }

    private static void start(String path, boolean isGroup) {
        route = path;
        group = isGroup;
        messages = Collections.emptyList();
        loaded = false;
        canWrite = false;
        error = null;
        polledAt = 0;
        if (route != null) poll();
    }

    /** Groupe ouvert : pas de réactions, l'auteur au-dessus des messages des autres. */
    public static boolean group() {
        return group;
    }

    /** Messages, plus anciens d'abord. */
    public static List<Message> messages() {
        return messages;
    }

    public static boolean loaded() {
        return loaded;
    }

    public static boolean canWrite() {
        return canWrite;
    }

    public static boolean sending() {
        return sending;
    }

    public static String error() {
        return error;
    }

    /** Relit la conversation ouverte, au plus toutes les 4 secondes ; à appeler à chaque image. */
    public static void poll() {
        String uuid = route;
        boolean isGroup = group;
        if (uuid == null || loading || System.currentTimeMillis() - polledAt < POLL_MS) return;
        loading = true;
        polledAt = System.currentTimeMillis();
        Friends.LAUNCHER.execute(() -> {
            try {
                JsonObject reply = Site.call(Friends.account(), "GET", messages(uuid, isGroup) + "?limit=" + PAGE, null).getAsJsonObject();
                List<Message> found = new ArrayList<>();
                for (JsonElement message : reply.getAsJsonArray("messages")) found.add(new Message(message.getAsJsonObject()));
                long lastRead = reply.has("lastReadId") ? reply.get("lastReadId").getAsLong() : 0;
                // Lu jusqu'au dernier message affiché ; un échec ne cache pas la conversation.
                if (!found.isEmpty() && found.get(found.size() - 1).id > lastRead) {
                    try {
                        JsonObject read = new JsonObject();
                        read.addProperty(isGroup ? "lastReadId" : "upTo", found.get(found.size() - 1).id);
                        Site.call(Friends.account(), "POST", uuid + "/read", read);
                    } catch (Exception ignored) {
                        // Relu au prochain passage.
                    }
                }
                if (uuid.equals(route)) {
                    messages = found;
                    // Un groupe n'a pas `canWrite` : tout membre y écrit.
                    canWrite = !reply.has("canWrite") || reply.get("canWrite").getAsBoolean();
                    error = null;
                    loaded = true;
                }
            } catch (Exception e) {
                if (uuid.equals(route)) {
                    error = e.getMessage();
                    loaded = true;
                }
            }
            loading = false;
        });
    }

    /** Envoie `text` à l'ami de la conversation ; `done` reçoit `true` si le message est parti. */
    public static void send(String text, java.util.function.Consumer<Boolean> done) {
        String uuid = route;
        boolean isGroup = group;
        if (uuid == null || sending || !canWrite || text.trim().isEmpty()) return;
        String account = Friends.myId();
        sending = true;
        Friends.LAUNCHER.execute(() -> {
            if (!account.equals(Friends.myId()) || !Terms.chatAccepted()) {
                sending = false;
                done.accept(false);
                return;
            }
            boolean sent = false;
            try {
                JsonObject request = new JsonObject();
                request.addProperty("kind", "text");
                request.addProperty("body", text);
                Message message = sent(Site.call(Friends.account(), "POST", messages(uuid, isGroup), request));
                if (uuid.equals(route)) {
                    List<Message> next = new ArrayList<>(messages);
                    next.add(message);
                    messages = next;
                    error = null;
                }
                sent = true;
            } catch (Exception e) {
                if (uuid.equals(route)) error = e.getMessage();
            }
            sending = false;
            done.accept(sent);
        });
    }

    /** Réagit au message `id` avec `emoji` ; le même une seconde fois retire la réaction. */
    public static void react(long id, String emoji) {
        String uuid = route;
        if (uuid == null || group) return;
        Friends.LAUNCHER.execute(() -> {
            try {
                JsonObject request = new JsonObject();
                request.addProperty("emoji", emoji);
                Message updated = sent(Site.call(Friends.account(), "POST", uuid + "/" + id + "/reaction", request));
                if (!uuid.equals(route)) return;
                List<Message> next = new ArrayList<>(messages);
                for (int i = 0; i < next.size(); i++) if (next.get(i).id == id) next.set(i, updated);
                messages = next;
            } catch (Exception e) {
                if (uuid.equals(route)) error = e.getMessage();
            }
        });
    }

    /** Messages de la conversation : ceux d'un ami à sa route, ceux d'un groupe sous `/messages`. */
    private static String messages(String route, boolean group) {
        return group ? route + "/messages" : route;
    }

    /** Réponse d'un envoi ou d'une réaction : `{"message": …}`. */
    private static Message sent(JsonElement reply) {
        return new Message(reply.getAsJsonObject().getAsJsonObject("message"));
    }
}
