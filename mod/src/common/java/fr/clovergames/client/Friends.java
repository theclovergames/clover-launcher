package fr.clovergames.client;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.server.IntegratedServer;
import net.minecraft.client.server.LanServer;
import net.minecraft.util.HttpUtil;
import net.minecraft.world.Difficulty;
import net.minecraft.world.level.GameType;

/**
 * Amis Clover en jeu : la liste vient du site, launcher ouvert ou non ; leurs serveurs (dans le
 * menu Clover et dans la liste Multijoueur, en entrées LAN jamais enregistrées dans `servers.dat`
 * ni sondées tant qu'on ne clique pas) et le monde solo ouvert à ses amis passent par le launcher.
 */
public final class Friends {
    /** Liste Multijoueur à reconstruire quand les serveurs des amis sont connus (`ServerSelectionListMixin`). */
    public interface Refresh {
        void cloverclient$refresh();
    }

    /** `publishServer` de la version de Minecraft, sur `port`, nouveaux joueurs en `mode`. */
    public interface Publish {
        boolean publish(IntegratedServer server, int port, GameType mode, boolean commands);
    }

    /**
     * Ami Clover : `status` `online`, `busy`, `away` ou `null` hors ligne ; `server` est ce qu'il
     * héberge (`null` sinon), en `minecraft`, joignable à `address` s'il est de la version du jeu.
     */
    public static final class Friend {
        public final String uuid, name, status, activity, server, minecraft;
        public final long lastSeen;
        public final boolean world;
        public final String address;
        /** Messages non lus de cet ami. */
        public final int unread;
        /** Notifications de sa conversation coupées. */
        public final boolean muted;

        /** Ami d'une conversation du site (`/api/launcher/messages`), avec ses messages non lus. */
        Friend(JsonObject json, int unread, boolean muted, String address) {
            uuid = json.get("uuid").getAsString();
            name = plain(json.get("name").getAsString());
            // Statut choisi dans son launcher, sinon simplement en ligne.
            String availability = string(json, "availability");
            boolean online = json.has("online") && json.get("online").isJsonPrimitive() && json.get("online").getAsBoolean();
            status = availability != null && availability.matches("online|busy|away") ? availability : online ? "online" : null;
            activity = string(json, "server");
            lastSeen = json.has("lastSeen") && json.get("lastSeen").isJsonPrimitive() ? json.get("lastSeen").getAsLong() : 0;
            JsonObject hosting = hosting(json);
            server = hosting == null ? null : plain(hosting.get("name").getAsString());
            minecraft = hosting == null ? null : hosting.get("minecraft").getAsString();
            world = hosting != null && hosting.has("world") && hosting.get("world").getAsBoolean();
            this.unread = unread;
            this.muted = muted;
            this.address = address;
        }

        public boolean joinable() {
            return address != null;
        }

        private static String string(JsonObject json, String key) {
            return json.has(key) && !json.get(key).isJsonNull() ? plain(json.get(key).getAsString()) : null;
        }
    }

    /** Demande d'ami en attente : l'autre joueur, reçue de lui ou envoyée. */
    public static final class Request {
        public final String uuid, name;
        public final boolean incoming;

        Request(JsonObject json, boolean incoming) {
            uuid = json.get("uuid").getAsString();
            name = plain(json.get("name").getAsString());
            this.incoming = incoming;
        }
    }

    /**
     * Groupe d'amis : `members` en pseudos par ordre d'arrivée (propriétaire compris), `preview` le
     * dernier message (« Pseudo : texte », `null` sans message), `owned` si j'en suis propriétaire.
     */
    public static final class Group {
        public final long id;
        public final String name, preview;
        public final List<String> members = new ArrayList<>();
        public final int unread;
        public final boolean muted, owned;

        Group(JsonObject json, String me) {
            id = json.get("id").getAsLong();
            name = plain(json.get("name").getAsString());
            for (JsonElement member : json.getAsJsonArray("members")) members.add(plain(member.getAsJsonObject().get("name").getAsString()));
            JsonElement last = json.get("last");
            if (last != null && last.isJsonObject()) {
                JsonObject message = last.getAsJsonObject();
                String who = message.get("fromMe").getAsBoolean() ? "Toi" : plain(message.get("senderName").getAsString());
                preview = who + " : " + plain(message.get("preview").getAsString());
            } else {
                preview = null;
            }
            unread = json.has("unread") ? json.get("unread").getAsInt() : 0;
            muted = json.has("muted") && json.get("muted").getAsBoolean();
            owned = me.equalsIgnoreCase(json.get("ownerUuid").getAsString().replace("-", ""));
        }
    }

    public enum Host { IDLE, OPENING, OPEN, FAILED }

    /** Invitation envoyée à un ami : en cours, partie, ou refusée (`error`). */
    public static final class Invite {
        public final boolean sent;
        public final String error;

        Invite(boolean sent, String error) {
            this.sent = sent;
            this.error = error;
        }
    }

    static final ExecutorService LAUNCHER = Executors.newSingleThreadExecutor(task -> {
        Thread thread = new Thread(task, "Clover launcher");
        thread.setDaemon(true);
        return thread;
    });
    private static volatile List<Friend> friends = Collections.emptyList();
    private static volatile List<Request> requests = Collections.emptyList();
    private static volatile List<Group> groups = Collections.emptyList();
    /** Statut choisi, enregistré par le site (`null` : site qui ne le donne pas), et son échéance (0 : aucune). */
    private static volatile String status;
    private static volatile long statusUntil;
    private static volatile boolean loaded, loading;
    private static volatile long loadedAt;
    private static volatile String friendsError;
    private static volatile Host host = Host.IDLE;
    private static volatile String code, hostError;
    /** Change à chaque arrêt : une réponse du launcher arrivée après n'a plus d'effet. */
    private static volatile int generation;
    /** Invitations du monde ouvert, par UUID d'ami ; vidées à l'arrêt. */
    private static final Map<String, Invite> invites = new ConcurrentHashMap<>();

    private Friends() {}

    static void accountChanged() {
        stopHosting();
        Chat.open(null);
        friends = Collections.emptyList();
        requests = Collections.emptyList();
        groups = Collections.emptyList();
        hostError = null;
        status = null;
        statusUntil = 0;
        loaded = false;
        friendsError = null;
        refresh(() -> {});
    }

    /** Bouton du menu Clover : partout sauf dans le menu pause réduit (F3 + Échap). */
    public static boolean menu(Screen screen) {
        // Appelé après init. La pause réduite est vide et la 1.14 n'a pas le champ showPauseMenu.
        boolean shown = !(screen instanceof PauseScreen) || !screen.children().isEmpty();
        // Réponse prête avant l'ouverture du menu : pas de fenêtre des conditions qui clignote.
        if (shown) Terms.check();
        return shown;
    }

    /** Tous les amis, joignables d'abord (ordre du launcher). */
    public static List<Friend> friends() {
        return friends;
    }

    /** Demandes reçues puis envoyées, plus récentes d'abord. */
    public static List<Request> requests() {
        return requests;
    }

    /** Groupes, dernier message le plus récent d'abord (ordre du site). */
    public static List<Group> groups() {
        return groups;
    }

    /** Statut choisi (`online`, `busy`, `away`, `invisible`), `null` si le site ne le donne pas encore. */
    public static String status() {
        return status != null && statusUntil > 0 && statusUntil <= System.currentTimeMillis() ? "online" : status;
    }

    /** Échéance du statut en ms, 0 jusqu'à ce que le joueur le change. */
    public static long statusUntil() {
        return "online".equals(status()) ? 0 : statusUntil;
    }

    /** Liste relue il y a plus de `ms` ms. */
    public static boolean stale(long ms) {
        return !loading && System.currentTimeMillis() - loadedAt > ms;
    }

    public static int joinable() {
        int count = 0;
        for (Friend friend : friends) if (friend.joinable()) count++;
        return count;
    }

    public static boolean loaded() {
        return loaded;
    }

    public static boolean loading() {
        return loading;
    }

    public static String friendsError() {
        return friendsError;
    }

    /** Entrées des amis, ajoutées aux parties LAN. */
    public static List<LanServer> servers() {
        List<LanServer> servers = new ArrayList<>();
        for (Friend friend : friends) if (friend.joinable()) servers.add(new LanServer("★ " + friend.name + " · " + friend.server, friend.address));
        return servers;
    }

    /** UUID du joueur, avec tirets. */
    public static String myId() {
        return account().id().toString();
    }

    /** Compte de la partie, pour le site. */
    static Site.Account account() {
        return new ModernGame().account();
    }

    /**
     * Demande au site les amis, puis au launcher (s'il est ouvert) un port local pour chacun de ceux
     * qui hébergent la version du jeu : la connexion vers l'ami ne s'établit qu'au premier clic
     * dessus. `done` sur le thread du jeu.
     */
    public static void refresh(Runnable done) {
        if (loading) return;
        loading = true;
        Minecraft minecraft = Minecraft.getInstance();
        LAUNCHER.execute(() -> {
            load();
            minecraft.execute(done);
        });
    }

    /**
     * Action sur le site (`/api/launcher/…`, `body` pour `POST`), puis la liste relue ; `done` sur le
     * thread du jeu, avec l'erreur du site en français ou `null` si elle a réussi.
     */
    public static void act(String method, String path, JsonObject body, Consumer<String> done) {
        Minecraft minecraft = Minecraft.getInstance();
        loading = true;
        LAUNCHER.execute(() -> {
            String error = null;
            try {
                Site.call(account(), method, path, body);
            } catch (Exception e) {
                error = e.getMessage() != null ? e.getMessage() : "Le site ne répond pas.";
            }
            load();
            String failure = error;
            minecraft.execute(() -> done.accept(failure));
        });
    }

    /** Statut choisi pour ses amis, `until` en ms (0 : jusqu'à ce qu'on le change) ; affiché tout de suite. */
    public static void setStatus(String availability, long until, Consumer<String> done) {
        JsonObject body = new JsonObject();
        body.addProperty("availability", availability);
        if (until > 0) body.addProperty("until", until);
        status = availability;
        statusUntil = until;
        act("POST", "/api/launcher/availability", body, done);
    }

    /** Lit amis, demandes, groupes et statut sur le site ; sur le thread `LAUNCHER`. */
    private static void load() {
        List<Friend> found = new ArrayList<>();
        try {
            JsonObject inbox = Site.call(account(), "GET", "/api/launcher/messages", null).getAsJsonObject();
            String version = CloverClient.version();
            for (JsonElement element : inbox.getAsJsonArray("conversations")) {
                JsonObject conversation = element.getAsJsonObject();
                // Anciens amis : leur historique reste dans le launcher.
                if (!conversation.has("isFriend") || !conversation.get("isFriend").getAsBoolean()) continue;
                JsonObject friend = conversation.getAsJsonObject("friend");
                JsonObject hosting = hosting(friend);
                String address = null;
                if (hosting != null && version.equals(hosting.get("minecraft").getAsString()) && Launcher.present()) {
                    try {
                        JsonObject join = new JsonObject();
                        join.addProperty("code", hosting.get("code").getAsString());
                        address = Launcher.call("join", join).getAsString();
                    } catch (Exception e) {
                        // Launcher fermé : l'ami reste dans la liste, sans Rejoindre.
                    }
                }
                boolean muted = conversation.has("muted") && conversation.get("muted").getAsBoolean();
                found.add(new Friend(friend, conversation.has("unread") ? conversation.get("unread").getAsInt() : 0, muted, address));
            }
            List<Request> pending = new ArrayList<>();
            JsonElement asked = inbox.get("requests");
            if (asked != null && asked.isJsonObject()) {
                for (String side : new String[] {"incoming", "outgoing"}) {
                    JsonElement list = asked.getAsJsonObject().get(side);
                    if (list != null && list.isJsonArray()) for (JsonElement request : list.getAsJsonArray()) pending.add(new Request(request.getAsJsonObject(), side.equals("incoming")));
                }
            }
            requests = pending;
            // Site sans groupes (ou plugin pas encore à jour) : pas de section Groupes.
            List<Group> joined = new ArrayList<>();
            JsonElement listed = inbox.get("groups");
            String self = account().id().toString().replace("-", "");
            if (listed != null && listed.isJsonArray()) for (JsonElement group : listed.getAsJsonArray()) joined.add(new Group(group.getAsJsonObject(), self));
            groups = joined;
            // Site qui n'enregistre pas encore le statut : pas de choix dans le menu.
            JsonElement me = inbox.get("me");
            JsonObject mine = me != null && me.isJsonObject() ? me.getAsJsonObject() : null;
            status = mine != null && mine.has("availability") ? mine.get("availability").getAsString() : null;
            statusUntil = mine != null && mine.has("until") && !mine.get("until").isJsonNull() ? mine.get("until").getAsLong() : 0;
            // Joignables d'abord, puis en ligne, puis vus le plus récemment.
            found.sort(Comparator.comparing((Friend friend) -> !friend.joinable())
                    .thenComparing(friend -> friend.status == null)
                    .thenComparing(friend -> -friend.lastSeen)
                    .thenComparing(friend -> friend.name.toLowerCase(Locale.ROOT)));
            friends = found;
            friendsError = null;
        } catch (Exception e) {
            System.out.println("[cloverclient] amis non chargés : " + e);
            friendsError = e.getMessage();
        }
        loaded = true;
        loading = false;
        loadedAt = System.currentTimeMillis();
    }

    public static Host host() {
        return host;
    }

    /** Code d'invitation du monde ouvert, en `XXXX-XXXX`. */
    public static String code() {
        return code;
    }

    public static String hostError() {
        return hostError;
    }

    /**
     * Ouvre le monde solo en LAN sur un port libre (ou reprend celui déjà ouvert, `mode` et
     * `commands` alors inchangés), règle sa difficulté, puis l'ouvre aux amis par le launcher.
     * Thread du jeu.
     */
    public static void host(Minecraft minecraft, Publish publish, GameType mode, Difficulty difficulty, boolean commands) {
        IntegratedServer server = minecraft.getSingleplayerServer();
        if (server == null || host == Host.OPENING || host == Host.OPEN) return;
        // Sans forcer : un monde à difficulté verrouillée (ou hardcore) la garde.
        server.execute(() -> server.setDifficulty(difficulty, false));
        int port;
        if (server.isPublished()) {
            port = server.getPort();
        } else {
            port = HttpUtil.getAvailablePort();
            if (!publish.publish(server, port, mode, commands)) {
                hostError = "Minecraft n'a pas pu ouvrir le monde.";
                host = Host.FAILED;
                return;
            }
        }
        String name = worldName(minecraft);
        int current = generation;
        host = Host.OPENING;
        LAUNCHER.execute(() -> {
            try {
                JsonObject request = new JsonObject();
                request.addProperty("port", port);
                request.addProperty("name", name);
                String value = Launcher.call("host", request).getAsString();
                if (current != generation) return;
                code = value.length() == 8 ? value.substring(0, 4) + "-" + value.substring(4) : value;
                host = Host.OPEN;
            } catch (Exception e) {
                if (current != generation) return;
                hostError = "Monde ouvert en LAN seulement : " + e.getMessage();
                host = Host.FAILED;
            }
        });
    }

    /** Les amis ne peuvent plus rejoindre par le launcher ; le monde reste ouvert en LAN. */
    public static void stopHosting() {
        if (host == Host.IDLE) return;
        generation++;
        host = Host.IDLE;
        code = null;
        invites.clear();
        LAUNCHER.execute(() -> {
            try {
                Launcher.call("unhost", null);
            } catch (Exception e) {
                System.out.println("[cloverclient] monde toujours annoncé : " + e);
            }
        });
    }

    public static Invite invitation(Friend friend) {
        return invites.get(friend.uuid);
    }

    /** Envoie à `friend` un message d'invitation au monde ouvert (une fois par ouverture). */
    public static void invite(Friend friend) {
        if (host != Host.OPEN || invites.containsKey(friend.uuid)) return;
        invites.put(friend.uuid, new Invite(false, null));
        int current = generation;
        LAUNCHER.execute(() -> {
            Invite result;
            try {
                JsonObject request = new JsonObject();
                request.addProperty("friend", friend.uuid);
                Launcher.call("invite", request);
                result = new Invite(true, null);
            } catch (Exception e) {
                result = new Invite(false, e.getMessage() == null ? "Échec de l'envoi." : e.getMessage());
            }
            if (current == generation) invites.put(friend.uuid, result);
        });
    }

    /** Invitation refusée : on peut réessayer. */
    public static void forgetInvite(Friend friend) {
        invites.remove(friend.uuid);
    }

    /** Monde solo arrêté : le launcher cesse de l'annoncer. */
    public static void worldClosed() {
        stopHosting();
    }

    /** Nom du monde solo en cours. */
    public static String worldName(Minecraft minecraft) {
        IntegratedServer server = minecraft.getSingleplayerServer();
        return server == null ? "" : worldName(server.getMotd(), minecraft.getUser().getName());
    }

    /** Le MOTD du serveur intégré est « <joueur> - <monde> » : seul le monde compte. */
    static String worldName(String motd, String player) {
        String prefix = player + " - ";
        return plain(motd.startsWith(prefix) ? motd.substring(prefix.length()) : motd);
    }

    private static JsonObject hosting(JsonObject friend) {
        JsonElement hosting = friend.get("hosting");
        return hosting != null && hosting.isJsonObject() ? hosting.getAsJsonObject() : null;
    }

    /** Sans codes de mise en forme (`§`), choisis par l'ami. */
    private static String plain(String text) {
        return text.replace('§', ' ');
    }
}
