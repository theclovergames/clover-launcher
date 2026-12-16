package fr.clovergames.client.ui;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonObject;
import java.nio.charset.StandardCharsets;
import static fr.clovergames.client.ui.HudPosition.clamp;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import fr.clovergames.client.CloverClient;

/** Préférences locales de l'instance. L'éditeur travaille sur une copie annulable. */
final class ClientSettings {
    private static final Gson JSON = new GsonBuilder().setPrettyPrinting().create();
    private static Path file() { return CloverClient.configDir().resolve(KeyDefaults.FILE); }
    static final int[] COLORS = {0xFFF1ECE2, 0xFF7FD197, 0xFF91D6FF, 0xFFFFD88B, 0xFFFFA0AB};

    static final class Widget {
        boolean enabled, locked;
        int scale = 100, background = 60, color;
        HudPosition position = new HudPosition();

        void validate() {
            if (position == null) position = new HudPosition();
            position.anchorX = clamp(position.anchorX, 0, 2);
            position.anchorY = clamp(position.anchorY, 0, 2);
            scale = clamp(scale, 75, 200);
            background = clamp(background, 0, 100);
            color = clamp(color, 0, COLORS.length - 1);
        }
    }

    static final class Outfit {
        final String skin, cape;
        Outfit(String skin, String cape) { this.skin = skin; this.cape = cape; }
        String skin() { return skin; }
        String cape() { return cape; }
    }

    static final class Layout {
        private static final String PREFIX = "Clover-HUD-1 ";
        private final Map<Indicator, Widget> widgets = new EnumMap<>(Indicator.class);
        int crosshair, tint = 1, radius = 4;

        Layout(Profile profile) {
            int row = 0;
            for (Indicator id : Indicator.ALL) {
                Widget item = new Widget();
                item.enabled = profile.defaults.contains(id);
                widgets.put(id, item);
            }
            for (boolean enabled : new boolean[]{true, false}) {
                for (Indicator id : Indicator.ALL) {
                    Widget item = get(id);
                    if (item.enabled != enabled) continue;
                    if (row >= 9) {
                        item.position.anchorX = 2;
                        item.position.offsetX = -6;
                    }
                    item.position.offsetY = 6 + 20 * (row++ % 9);
                }
            }
        }

        Widget get(Indicator id) { return widgets.get(id); }

        String exportCode() { return PREFIX + new Gson().toJson(this); }

        static Layout importCode(String code) {
            if (code.length() > 16384 || !code.startsWith(PREFIX)) return null;
            try {
                Layout result = JSON.fromJson(code.substring(PREFIX.length()), Layout.class);
                if (result == null || result.widgets == null || result.widgets.size() != Indicator.ALL.length) return null;
                result.validate();
                return result;
            } catch (RuntimeException e) {
                return null;
            }
        }

        void validate() {
            for (Indicator id : Indicator.ALL) {
                if (get(id) == null) throw new IllegalArgumentException("Disposition incomplète");
                get(id).validate();
            }
            crosshair = clamp(crosshair, 0, 3);
            tint = clamp(tint, 0, COLORS.length - 1);
            radius = clamp(radius, 2, 8);
        }
    }

    Map<Profile, Layout> profiles = new EnumMap<>(Profile.class);
    Map<String, Profile> servers = new HashMap<>();
    Map<String, Map<String, Outfit>> outfits = new HashMap<>();
    Profile preferred = Profile.PERSONAL;
    transient Profile active = preferred;
    boolean privacy, quiet;
    boolean animate = true, zoom = true, toggle, adapt = true, indicator = true;
    int factor = 3, limit = 12, duration = 150;
    int interfaceKey = KeyDefaults.INTERFACE, zoomKey = KeyDefaults.ZOOM;
    Set<String> favorites = new HashSet<>();

    ClientSettings() {
        for (Profile profile : Profile.values()) profiles.put(profile, new Layout(profile));
    }

    Layout layout() { return profiles.get(active); }
    Widget widget(Indicator id) { return layout().get(id); }
    boolean privateHud() { return privacy || active == Profile.PHOTO; }

    Map<String, Outfit> outfits(String account) {
        return outfits.computeIfAbsent(account, key -> new LinkedHashMap<>());
    }

    void enter(String server) {
        active = server == null ? preferred : servers.getOrDefault(server, preferred);
    }

    static ClientSettings parse(String text) {
        JsonObject root = JSON.fromJson(text, JsonObject.class);
        ClientSettings value = JSON.fromJson(root, ClientSettings.class);
        if (!root.has("profiles")) {
            // Version 1.6. Les deux positions et l'état activé sont conservés à l'identique.
            Layout personal = value.layout();
            if (root.has("fps")) personal.widgets.put(Indicator.FPS, JSON.fromJson(root.get("fps"), Widget.class));
            if (root.has("coords")) personal.widgets.put(Indicator.XYZ, JSON.fromJson(root.get("coords"), Widget.class));
        }
        if (value.preferred == null || value.preferred == Profile.PHOTO) value.preferred = Profile.PERSONAL;
        value.servers.values().removeIf(p -> p == null || p == Profile.PHOTO);
        value.active = value.preferred;
        for (Profile profile : Profile.values()) value.profiles.computeIfAbsent(profile, Layout::new).validate();
        if (value.favorites == null) value.favorites = new HashSet<>();
        if (value.outfits == null) value.outfits = new HashMap<>();
        value.limit = clamp(value.limit, 2, 12);
        value.factor = clamp(value.factor, 2, value.limit);
        value.duration = clamp(value.duration, 0, 400);
        return value;
    }

    static ClientSettings load() {
        Path file = file();
        if (!Files.exists(file)) return new ClientSettings();
        try {
            return parse(new String(Files.readAllBytes(file), StandardCharsets.UTF_8));
        } catch (IOException | RuntimeException e) {
            System.err.println("[cloverclient] Préférences illisibles, réglages par défaut.");
            return new ClientSettings();
        }
    }

    ClientSettings copy() {
        ClientSettings copy = JSON.fromJson(JSON.toJson(this), ClientSettings.class);
        copy.active = active;
        return copy;
    }

    void save() throws IOException {
        Path file = file();
        Files.createDirectories(file.getParent());
        Path temp = Files.createTempFile(file.getParent(), "clover-interface-", ".tmp");
        try {
            Files.write(temp, JSON.toJson(this).getBytes(StandardCharsets.UTF_8));
            Files.move(temp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } finally {
            Files.deleteIfExists(temp);
        }
    }
}
