package fr.clovergames.client;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Properties;
import net.fabricmc.loader.api.FabricLoader;

/**
 * Conditions du menu Clover : CGU et politique de confidentialité du site, acceptées une fois par
 * compte avant les amis, l'hébergement et la garde-robe. L'acceptation est gardée par le launcher,
 * pour toutes les instances, et dans l'instance (`config/cloverclient-terms.properties`) : le menu
 * marche aussi launcher fermé. Les règles du chat suivent le même chemin, demandées avant la
 * première conversation, en jeu ou au launcher.
 */
public final class Terms {
    /** Version acceptée : à monter quand les CGU ou la politique changent, pour les redemander. */
    public static final int VERSION = 1;
    public static final String TERMS_URL = "https://clovergames.fr/terms";
    public static final String PRIVACY_URL = "https://clovergames.fr/privacy";
    /** Règles du chat : à monter quand elles changent, pour les redemander avant la prochaine conversation. */
    public static final int CHAT_VERSION = 1;
    public static final String RULES_URL = "https://wiki.clovergames.fr/regles-et-aide/reglement";

    /** `null` tant que le launcher n'a pas répondu ; vaut pour le compte `checkedFor`. */
    private static volatile Boolean accepted;
    private static volatile String checkedFor;
    private static volatile boolean busy;
    private static volatile String error;
    /** Règles du chat acceptées par le compte `chatFor`, dans l'instance ou au launcher. */
    private static volatile boolean chat;
    private static volatile String chatFor;

    private Terms() {}

    public static Boolean accepted() {
        // Compte changé à chaud : la réponse gardée était pour l'ancien.
        return account().equals(checkedFor) ? accepted : null;
    }

    public static boolean busy() {
        return busy;
    }

    public static String error() {
        return error;
    }

    /** Règles du chat acceptées par le compte de la partie, d'après le dernier `checkChat`. */
    public static boolean chatAccepted() {
        return chat && account().equals(chatFor);
    }

    /**
     * Relit l'accord des règles du chat dans l'instance et au launcher, qui les partagent : accepté
     * d'un côté, il est recopié de l'autre (launcher fermé au moment de l'accord, autre instance).
     */
    public static void checkChat() {
        String uuid = account();
        Friends.LAUNCHER.execute(() -> {
            boolean here = local(uuid + ".chat") >= CHAT_VERSION, there = false;
            if (Launcher.present()) {
                try {
                    JsonElement version = Launcher.call("rules", null);
                    there = version != null && version.isJsonPrimitive() && version.getAsInt() >= CHAT_VERSION;
                    if (here && !there) Launcher.call("acceptrules", version(CHAT_VERSION));
                } catch (Exception e) {
                    System.out.println("[cloverclient] règles du chat non vérifiées au launcher : " + e);
                }
            }
            if (there && !here) saveQuietly(uuid + ".chat", CHAT_VERSION);
            chatFor = uuid;
            chat = here || there;
        });
    }

    /** Le compte de la partie accepte les règles du chat : tout de suite en jeu, puis gardé des deux côtés. */
    public static void acceptChat() {
        String uuid = account();
        chatFor = uuid;
        chat = true;
        Friends.LAUNCHER.execute(() -> {
            saveQuietly(uuid + ".chat", CHAT_VERSION);
            if (!Launcher.present()) return;
            try {
                Launcher.call("acceptrules", version(CHAT_VERSION));
            } catch (Exception e) {
                System.out.println("[cloverclient] règles du chat gardées dans l'instance seulement : " + e);
            }
        });
    }

    private static JsonObject version(int version) {
        JsonObject request = new JsonObject();
        request.addProperty("version", version);
        return request;
    }

    private static void saveQuietly(String key, int version) {
        try {
            save(key, version);
        } catch (IOException e) {
            System.out.println("[cloverclient] accord non enregistré dans l'instance : " + e);
        }
    }

    /** Cherche si le compte a déjà accepté cette version, dans l'instance puis au launcher. */
    public static void check() {
        String uuid = account();
        if (accepted != null && uuid.equals(checkedFor) || busy) return;
        busy = true;
        Friends.LAUNCHER.execute(() -> {
            boolean ok = local(uuid) >= VERSION;
            if (!ok && Launcher.present()) {
                try {
                    JsonElement version = Launcher.call("terms", null);
                    ok = version != null && version.isJsonPrimitive() && version.getAsInt() >= VERSION;
                } catch (Exception e) {
                    System.out.println("[cloverclient] conditions non vérifiées au launcher : " + e);
                }
            }
            accepted = ok;
            checkedFor = uuid;
            error = null;
            busy = false;
        });
    }

    public static void accept() {
        if (busy) return;
        busy = true;
        error = null;
        Friends.LAUNCHER.execute(() -> {
            try {
                save(account(), VERSION);
                accepted = true;
                checkedFor = account();
            } catch (IOException e) {
                System.out.println("[cloverclient] conditions non enregistrées : " + e);
                error = "Impossible d'enregistrer ton accord.";
            }
            // Pour les autres instances ; launcher fermé, elles redemanderont.
            if (Launcher.present()) {
                try {
                    Launcher.call("accept", version(VERSION));
                } catch (Exception e) {
                    System.out.println("[cloverclient] conditions gardées dans l'instance seulement : " + e);
                }
            }
            busy = false;
        });
    }

    private static Path file() {
        return FabricLoader.getInstance().getConfigDir().resolve("cloverclient-terms.properties");
    }

    private static String account() {
        return Friends.account().id().toString();
    }

    /** Version gardée sous `key` dans cette instance, 0 sinon. */
    private static int local(String key) {
        Properties all = new Properties();
        try (InputStream in = Files.newInputStream(file())) {
            all.load(in);
            return Integer.parseInt(all.getProperty(key, "0"));
        } catch (IOException | NumberFormatException e) {
            return 0;
        }
    }

    private static void save(String key, int version) throws IOException {
        Properties all = new Properties();
        Path file = file();
        if (Files.exists(file)) {
            try (InputStream in = Files.newInputStream(file)) {
                all.load(in);
            }
        }
        all.setProperty(key, String.valueOf(version));
        Files.createDirectories(file.getParent());
        try (OutputStream out = Files.newOutputStream(file)) {
            all.store(out, "Conditions Clover acceptées, par compte");
        }
    }
}
