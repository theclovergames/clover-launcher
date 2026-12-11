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
    private static volatile boolean capeChanged;
    private static volatile boolean loaded, loading;
    private static volatile String error;
    /** Skin porté depuis le jeu, skin en cours d'envoi, et l'échec du dernier envoi. */
    private static volatile String worn, wearing, wearError;
    /** Skin porté par le compte, pour montrer les capes sur le personnage ; `null` : inconnu ou par défaut. */
    private static volatile Skin look;

    private Wardrobe() {}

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

    /** Une cape a été changée depuis le jeu. */
    public static boolean capeChanged() {
        return capeChanged;
    }

    public static void refresh() {
        if (loading) return;
        loading = true;
        Friends.LAUNCHER.execute(() -> {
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
            try {
                JsonElement found = Launcher.call("look", null);
                look = found == null || found.isJsonNull() ? null : new Skin(withName(found.getAsJsonObject()));
            } catch (Exception e) {
                System.out.println("[cloverclient] skin du compte non chargé : " + e);
                look = null;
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

    /** Porte `skin` (cape inchangée) ; un seul envoi à la fois. */
    public static void wear(Skin skin) {
        if (wearing != null) return;
        wearing = skin.id;
        wearError = null;
        Friends.LAUNCHER.execute(() -> {
            try {
                JsonObject request = new JsonObject();
                request.addProperty("id", skin.id);
                Launcher.call("skin", request);
                worn = skin.id;
                look = skin;
            } catch (Exception e) {
                wearError = e.getMessage();
            }
            wearing = null;
        });
    }

    /** Porte la cape `id` du compte, ou l'enlève (`null`), skin inchangé ; un seul envoi à la fois. */
    public static void wearCape(String id) {
        if (capeWearing != null) return;
        capeWearing = id == null ? "" : id;
        capeWearError = null;
        Friends.LAUNCHER.execute(() -> {
            try {
                JsonObject request = new JsonObject();
                request.addProperty("id", id);
                Launcher.call("cape", request);
                cape = id == null ? "" : id;
                capeChanged = true;
            } catch (Exception e) {
                capeWearError = e.getMessage();
            }
            capeWearing = null;
        });
    }
}
