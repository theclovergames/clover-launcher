package fr.clovergames.client;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Garde-robe en jeu : la bibliothèque de skins du launcher et les capes du compte, appliquées au
 * compte par le launcher (le jeton Minecraft n'y passe pas par le mod).
 */
public final class Wardrobe {
    /** Skin de la bibliothèque ; `texture` en `data:image/png;base64,…`. */
    public static final class Skin {
        public final String id, name, texture;
        public final boolean slim;

        Skin(JsonObject json) {
            id = json.get("id").getAsString();
            name = json.get("name").getAsString().replace('§', ' ');
            texture = json.get("texture").getAsString();
            slim = "slim".equals(json.get("model").getAsString());
        }
    }

    /** Cape du compte ; `texture` en `data:image/png;base64,…`, `null` si illisible. */
    public static final class Cape {
        public final String id, name, texture;

        Cape(JsonObject json) {
            id = json.get("id").getAsString();
            name = json.get("name").getAsString().replace('§', ' ');
            texture = json.has("texture") && !json.get("texture").isJsonNull() ? json.get("texture").getAsString() : null;
        }
    }

    private static volatile List<Skin> skins = Collections.emptyList();
    private static volatile List<Cape> capes = Collections.emptyList();
    /** Cape portée (identifiant, "" sans cape), cape en cours d'envoi, échec du chargement ou du dernier envoi. */
    private static volatile String cape = "", capeWearing, capeError, capeWearError;
    private static volatile boolean loaded, loading;
    private static volatile String error;
    /** Skin porté depuis le jeu, skin en cours d'envoi, et l'échec du dernier envoi. */
    private static volatile String worn, wearing, wearError;
    /** Skin porté par le compte, pour montrer les capes sur le personnage ; `null` : inconnu ou par défaut. */
    private static volatile Skin look;
    private static volatile boolean lookRequested;

    private Wardrobe() {}

    static void accountChanged() {
        lookRequested = false;
        skins = Collections.emptyList();
        look = null;
        worn = wearing = wearError = null;
        capes = Collections.emptyList();
        cape = "";
        capeWearing = capeError = capeWearError = null;
        loaded = false;
        refresh();
    }

    public static List<Skin> skins() {
        return skins;
    }

    public static boolean loaded() {
        return loaded;
    }

    public static boolean loading() {
        return loading;
    }

    public static String error() {
        return error;
    }

    public static String worn() {
        return worn;
    }

    public static String wearing() {
        return wearing;
    }

    public static String wearError() {
        return wearError;
    }

    public static Skin look() {
        return look;
    }

    /** Au menu, demander seulement le skin courant. Les capes sont chargées à l'ouverture de la garde-robe. */
    public static void requestLook() {
        if (lookRequested || loading || !Launcher.present()) return;
        lookRequested = true;
        Friends.LAUNCHER.execute(Wardrobe::readLook);
    }

    private static void readLook() {
        try {
            JsonElement found = Launcher.call("look", null);
            look = found == null || found.isJsonNull() ? null : new Skin(withName(found.getAsJsonObject()));
        } catch (Exception e) {
            System.out.println("[cloverclient] skin du compte non chargé");
        }
    }

    public static List<Cape> capes() {
        return capes;
    }

    /** Cape portée : son identifiant, ou "" sans cape. */
    public static String cape() {
        return cape;
    }

    /** Cape en cours d'envoi ("" : retrait), `null` sans envoi. */
    public static String capeWearing() {
        return capeWearing;
    }

    public static String capeError() {
        return capeError;
    }

    public static String capeWearError() {
        return capeWearError;
    }

    public static void refresh() {
        if (loading || applying()) return;
        loading = true;
        lookRequested = true;
        Friends.LAUNCHER.execute(() -> {
            readLook();
            try {
                List<Skin> found = new ArrayList<>();
                for (JsonElement skin : Launcher.call("skins", null).getAsJsonArray()) found.add(new Skin(skin.getAsJsonObject()));
                skins = found;
                error = null;
            } catch (Exception e) {
                System.out.println("[cloverclient] skins non chargés : " + e);
                error = e.getMessage();
            }
            try {
                List<Cape> found = new ArrayList<>();
                String active = "";
                for (JsonElement element : Launcher.call("capes", null).getAsJsonArray()) {
                    JsonObject json = element.getAsJsonObject();
                    found.add(new Cape(json));
                    if (json.get("active").getAsBoolean()) active = json.get("id").getAsString();
                }
                capes = found;
                cape = active;
                capeError = null;
            } catch (Exception e) {
                System.out.println("[cloverclient] capes non chargées : " + e);
                capeError = e.getMessage();
            }
            loaded = true;
            loading = false;
        });
    }

    private static JsonObject withName(JsonObject json) {
        json.addProperty("id", "compte");
        json.addProperty("name", "");
        return json;
    }

    public static boolean applying() {
        return wearing != null || capeWearing != null;
    }

    /** Un seul passage dans la file de la session. null conserve la cape, "" la retire. */
    public static void apply(Skin selected, String selectedCape) {
        if (loading || applying() || Accounts.changing()) return;
        Skin skin = selected != null && !selected.id.equals(worn) ? selected : null;
        String capeId = cape.equals(selectedCape) ? null : selectedCape;
        if (skin == null && capeId == null) return;
        wearing = skin == null ? null : skin.id;
        capeWearing = capeId;
        wearError = capeWearError = null;
        Friends.LAUNCHER.execute(() -> {
            boolean changed = false;
            try {
                if (skin != null) {
                    JsonObject request = new JsonObject();
                    request.addProperty("id", skin.id);
                    Launcher.call("skin", request);
                    look = skin;
                    worn = skin.id;
                    changed = true;
                }
                if (capeId != null) {
                    JsonObject request = new JsonObject();
                    request.addProperty("id", capeId.isEmpty() ? null : capeId);
                    Launcher.call("cape", request);
                    cape = capeId;
                    changed = true;
                }
            } catch (Exception e) {
                String reason = e.getMessage() == null ? "Envoi impossible." : e.getMessage();
                if (skin != null && !changed) wearError = reason;
                else capeWearError = (changed ? "Skin appliqué. Cape indisponible. " : "") + reason;
            } finally {
                wearing = null;
                capeWearing = null;
            }
            if (changed) Session.refreshProfile();
        });
    }
}
