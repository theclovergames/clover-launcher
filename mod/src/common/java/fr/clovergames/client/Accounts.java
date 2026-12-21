package fr.clovergames.client;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import net.minecraft.client.Minecraft;

/**
 * Comptes Minecraft ajoutés au launcher, pour le menu du bouton Compte : passer de l'un à l'autre
 * sans relancer le jeu, en ajouter (connexion Microsoft dans le navigateur), en retirer.
 */
public final class Accounts {
    public static final class Account {
        public final String uuid, name;
        public final boolean active;

        Account(JsonObject json) {
            uuid = json.get("uuid").getAsString();
            name = json.get("name").getAsString().replace('§', ' ');
            active = json.get("active").getAsBoolean();
        }
    }

    private static volatile List<Account> accounts = Collections.emptyList();
    private static volatile boolean loaded, loading;
    private static volatile String error;
    /** Action en cours (`ADD`, ou l'UUID du compte changé ou retiré), et message de la dernière. */
    private static volatile String busy, note;
    private static volatile boolean noteError;
    public static final String ADD = "+";

    private Accounts() {}

    public static List<Account> accounts() {
        return accounts;
    }

    public static boolean loaded() {
        return loaded;
    }

    public static String error() {
        return error;
    }

    public static String busy() {
        return busy;
    }

    public static boolean changing() {
        String action = busy;
        return action != null && !ADD.equals(action);
    }

    public static String note() {
        return note;
    }

    public static boolean noteError() {
        return noteError;
    }

    /** Le compte de la partie. */
    public static boolean inGame(Account account) {
        return plain(account.uuid).equals(plain(Compat.userId(Minecraft.getInstance()).toString()));
    }

    private static String plain(String uuid) {
        return uuid.replace("-", "").toLowerCase(Locale.ROOT);
    }

    /**
     * Seule cette partie change de compte. Un serveur déjà rejoint garde l'ancienne identité.
     */
    public static void use(Account account) {
        // Compte déjà en jeu : seul son jeton change (« Session non valide » après un jeton expiré).
        boolean reload = inGame(account);
        run(account.uuid, () -> {
            JsonObject request = new JsonObject();
            request.addProperty("uuid", account.uuid);
            // Un ancien launcher activerait le compte pour toutes les parties avec « switch ».
            JsonObject session;
            try {
                session = Launcher.call("prepare", request).getAsJsonObject();
            } catch (java.io.IOException e) {
                if ("Requête invalide.".equals(e.getMessage())) throw new IllegalStateException("Mets à jour le launcher pour changer de compte en jeu.");
                throw e;
            }
            String name = session.get("name").getAsString();
            UUID uuid = UUID.fromString(plain(session.get("uuid").getAsString()).replaceFirst("(.{8})(.{4})(.{4})(.{4})(.{12})", "$1-$2-$3-$4-$5"));
            String token = session.get("token").getAsString();
            Minecraft minecraft = Minecraft.getInstance();
            if (!plain(account.uuid).equals(plain(uuid.toString()))) throw new IllegalStateException("Le compte reçu ne correspond pas au compte choisi.");
            Object profile = Compat.fetchProfile(minecraft, uuid);
            java.util.concurrent.CompletableFuture<Void> applied = new java.util.concurrent.CompletableFuture<>();
            minecraft.execute(() -> {
                try {
                    Session.use(minecraft, name, uuid, token, profile);
                    if (!reload) {
                        Wardrobe.accountChanged();
                        Friends.accountChanged();
                    }
                    applied.complete(null);
                } catch (Throwable e) {
                    applied.completeExceptionally(e);
                }
            });
            try {
                applied.join();
            } catch (java.util.concurrent.CompletionException e) {
                System.out.println("[cloverclient] changement de compte refusé : " + e.getCause().getClass().getSimpleName());
                throw new IllegalStateException("Le jeu n'a pas pu changer de compte.");
            }
            if (reload) return "Session de " + name + " rechargée.";
            // Barre du menu (bouton Compte, sa tête et son pseudo) refaite pour le nouveau compte.
            minecraft.execute(fr.clovergames.client.ui.CloverMenu::accountChanged);
            return minecraft.level != null ? "Tu joues maintenant en " + name + " (dès ta prochaine connexion à un serveur)." : "Tu joues maintenant en " + name + ".";
        });
    }

    /** Ajoute un compte : connexion Microsoft dans le navigateur, menée par le launcher. */
    public static void add() {
        run(ADD, () -> {
            JsonObject added = Launcher.call("login", null).getAsJsonObject();
            return added.get("name").getAsString() + " ajouté.";
        });
    }

    /** Abandonne la connexion Microsoft en cours : `add` se termine sur « Connexion annulée. ». */
    public static void cancelAdd() {
        if (!ADD.equals(busy)) return;
        Thread thread = new Thread(() -> {
            try {
                Launcher.call("cancel", null);
            } catch (Exception e) {
                note = e.getMessage();
                noteError = true;
            }
        }, "cloverclient-compte-annule");
        thread.setDaemon(true);
        thread.start();
    }

    /** Retire `account` du launcher (pas celui de la partie). */
    public static void remove(Account account) {
        if (account.active || inGame(account)) return;
        run(account.uuid, () -> {
            JsonObject request = new JsonObject();
            request.addProperty("uuid", account.uuid);
            Launcher.call("remove", request);
            return account.name + " retiré.";
        });
    }

    private interface Action {
        String run() throws Exception;
    }

    /**
     * Une action à la fois, sur son propre fil : une connexion Microsoft peut durer des minutes sans
     * bloquer les autres appels au launcher. La liste est relue après.
     */
    private static void run(String what, Action action) {
        if (busy != null || Wardrobe.applying()) return;
        busy = what;
        note = null;
        Runnable task = () -> {
            try {
                note = action.run();
                noteError = false;
            } catch (Exception e) {
                note = e.getMessage() == null ? "Impossible de modifier ce compte." : e.getMessage();
                noteError = true;
            }
            busy = null;
            refresh();
        };
        // Les actions d'un compte doivent finir avant de changer l'identité de la file.
        if (!ADD.equals(what)) {
            Friends.LAUNCHER.execute(task);
            return;
        }
        Thread thread = new Thread(task, "cloverclient-compte");
        thread.setDaemon(true);
        thread.start();
    }

    public static void refresh() {
        if (loading) return;
        loading = true;
        Friends.LAUNCHER.execute(() -> {
            try {
                List<Account> found = new ArrayList<>();
                for (JsonElement account : Launcher.call("accounts", null).getAsJsonArray()) found.add(new Account(account.getAsJsonObject()));
                accounts = found;
                error = null;
            } catch (Exception e) {
                error = e.getMessage();
            }
            loaded = true;
            loading = false;
        });
    }
}
