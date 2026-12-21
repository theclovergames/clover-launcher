package fr.clovergames.client.ui;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import static fr.clovergames.client.ui.HudPosition.clamp;
import static fr.clovergames.client.ui.HudStyle.*;

/** Éditeur commun aux écrans GLFW, SDL et LWJGL 2. Les réglages restent locaux jusqu'à Enregistrer. */
final class PortablePanel {
    private static final String[] PAGES = {"HUD", "Profils", "Zoom", "Interface"};
    private final ClientSettings draft = PortableHud.settings.copy();
    private final Runnable exit;
    private final List<Hit> hits = new ArrayList<>();
    private boolean quick, editing, mask;
    private int page, offset, visible, rows, left, top, size, mx, my, width, height;
    private HudPresets presets;
    private int dx, dy, dragWidth, dragHeight;
    private Indicator selected, dragged;
    private HudCanvas c;
    private String error;

    PortablePanel(Runnable exit) {
        this.exit = exit;
        HudSource.bindKeys(PortableHud.HUD.keys);
        quick = PortableHud.picker;
        PortableHud.picker = false;
    }

    void render(HudCanvas canvas, int w, int h, int mouseX, int mouseY) {
        c = canvas;
        width = w;
        height = h;
        mx = mouseX;
        my = mouseY;
        hits.clear();
        if (editing) { editor(); return; }
        c.fill(0, 0, w, h, NIGHT);
        if (quick) { picker(); return; }
        size = Math.min(402, w - 24);
        left = (w - size) / 2;
        int panel = Math.min(310, h - 12);
        int y = (h - panel) / 2, bottom = y + panel - 25;
        frame(c, left - 6, y, size + 12, panel);
        logo(c, left, y + 1);
        c.text("§lClover Client", left + 29, y + 10, PAPER, true);
        String profile = draft.active.label;
        c.text(profile, left + size - 4 - c.width(profile), y + 10, MUTED, false);
        c.fill(left, y + 45, left + size, y + 46, EDGE);
        for (int i = 0; i < PAGES.length; i++) {
            int index = i;
            Hit hit = new Hit(left + size * i / 4, y + 27, size / 4, 19, () -> {
                page = index; offset = 0; selected = null;
            });
            hits.add(hit);
            tab(c, hit.x, hit.y, hit.width, PAGES[i], i == page, hit.contains(mx, my), 0);
        }
        top = y + 52;
        int fullWidth = size;
        if (page == 0 && selected != null) {
            button(left, top, 48, "<  HUD", false, () -> { selected = null; offset = 0; });
            c.text("§l" + selected.label, left + 55, top + 5, PAPER, true);
            c.text(HudRenderer.fit(c, selected.description, size - 4), left + 2, top + 21, MUTED, false);
            top += 36;
            int preview = Math.min(150, size - 196);
            size -= preview + 10;
            HudStyle.preview(c, PortableHud.HUD, left + size + 10, top, preview, Math.min(161, bottom - top - 15), draft.layout(), selected);
        } else if (page == 3 && HudSource.canReplaceCrosshair()) {
            HudStyle.backdrop(c, left, top, size, 31);
            HudRenderer.crosshair(c, left + size / 2, top + 15, draft.layout());
            top += 35;
        }
        int step = page == 0 && selected == null ? 44 : 20;
        visible = Math.max(1, (bottom - top - 13) / step);
        rows = 0;
        if (page == 0) widgets();
        else if (page == 1) profiles();
        else if (page == 2) zoom();
        else options();
        offset = clamp(offset, 0, Math.max(0, rows - visible));
        if (rows > visible) {
            int x = left + size + 1, track = step * visible;
            c.fill(x, top, x + 2, top + track, SLOT);
            c.fill(x, top + track * offset / rows, x + 2, top + track * (offset + visible) / rows, MUTED);
        }
        size = fullWidth;
        String hint = page == 0 ? selected == null ? "Choisis un module pour le régler." : "Aperçu des réglages" : page == 1 ? "Ctrl + Maj droite · Profils rapides" : "Maj droite · Interface Clover";
        c.text(error == null ? hint : error, left + 3, bottom - 12, error == null ? MUTED : 0xFFFFA0AB, false);
        button(left, bottom, 105, "Modifier le HUD", false, () -> { presets = new HudPresets(draft); editing = true; mask = false; });
        button(left + size - 146, bottom, 62, "Annuler", false, exit);
        button(left + size - 81, bottom, 81, "Enregistrer", true, this::save);
    }

    private void widgets() {
        if (selected == null) {
            int index = 0, w = size / 2 - 3;
            for (Indicator id : Indicator.ALL) {
                if (!HudSource.supports(id)) continue;
                int row = index / 2 - offset, x = left + (index++ % 2) * (w + 5);
                if (row < 0 || row >= visible) continue;
                ClientSettings.Widget item = draft.widget(id);
                int y = top + row * 44;
                Hit open = new Hit(x, y, w, 39, () -> { selected = id; offset = 0; });
                Hit enable = new Hit(x + w - 30, y, 30, 20, () -> item.enabled = !item.enabled);
                hits.add(open);
                hits.add(enable);
                c.surface(x, y, w, 39, open.contains(mx, my) ? HOVER : SLOT, EDGE);
                toggle(c, x + w - 25, y + 5, item.enabled, enable.contains(mx, my));
                c.text(id.cardLabel(c, w - 37), x + 6, y + 6, PAPER, true);
                String description = id.description;
                int cut = description.length();
                while (cut > 0 && c.width(description.substring(0, cut)) > w - 12) {
                    cut = description.lastIndexOf(' ', cut - 1);
                }
                if (cut < 1) cut = description.length();
                c.text(description.substring(0, cut), x + 6, y + 18, MUTED, false);
                if (cut < description.length()) c.text(HudRenderer.fit(c, description.substring(cut + 1), w - 12), x + 6, y + 28, MUTED, false);
            }
            rows = (index + 1) / 2;
            return;
        }
        ClientSettings.Widget item = draft.widget(selected);
        ClientSettings.Layout layout = draft.layout();
        row("Afficher", item.enabled, () -> item.enabled = !item.enabled);
        if (selected == Indicator.FPS) row("Courbe de FPS", layout.graph, () -> layout.graph = !layout.graph);
        if (selected == Indicator.KEYS) row("Clavier", Keystrokes.MODES[layout.keyboard],
                () -> layout.keyboard = (layout.keyboard + 1) % Keystrokes.MODES.length);
        row("Taille", item.scale + " %", () -> item.scale = item.scale >= 200 ? 75 : Math.min(200, item.scale + 25));
        row("Opacité", item.background + " %", () -> item.background = (item.background + 20) % 120);
        row("Couleur", new String[]{"Ivoire", "Trèfle", "Ciel", "Sable", "Rose"}[item.color],
                () -> item.color = (item.color + 1) % ClientSettings.COLORS.length);
        row("Verrouiller", item.locked, () -> item.locked = !item.locked);
        if (selected == Indicator.TIMER) {
            row("Chronomètre", PortableHud.running() ? "Pause" : "Démarrer", () -> PortableHud.stopwatch(false));
            row("Chronomètre", "Remise à zéro", () -> PortableHud.stopwatch(true));
        }
    }

    private void profiles() {
        for (Profile profile : Profile.values()) {
            if (!supported(profile)) continue;
            row(profile.label, profile == draft.active ? "Actif" : "Choisir", () -> draft.active = profile);
        }
        String server = HudSource.server();
        if (server != null && draft.active != Profile.PHOTO) row("Mémoriser sur ce serveur", draft.servers.containsKey(server), () -> {
            if (draft.servers.remove(server) == null) draft.servers.put(server, draft.active);
        });
        row("Disposition du profil", "Réinitialiser", () -> draft.profiles.put(draft.active, new ClientSettings.Layout(draft.active)));
    }

    private void zoom() {
        row("Zoom avec C", draft.zoom, () -> draft.zoom = !draft.zoom);
        row("Activation", draft.toggle ? "Bascule" : "Maintenir", () -> draft.toggle = !draft.toggle);
        row("Zoom initial", "×" + draft.factor, () -> draft.factor = draft.factor >= draft.limit ? 2 : draft.factor + 1);
        row("Zoom maximal", "×" + draft.limit, () -> {
            draft.limit = draft.limit >= 12 ? 4 : draft.limit + 2;
            draft.factor = Math.min(draft.factor, draft.limit);
        });
        row("Transition", draft.duration + " ms", () -> draft.duration = (draft.duration + 50) % 450);
        row("Indicateur du zoom", draft.indicator, () -> draft.indicator = !draft.indicator);
    }

    private void options() {
        row("Masquer position et amis", draft.privacy, () -> draft.privacy = !draft.privacy);
        if (HudSource.supports(Indicator.SOCIAL)) row("Ne pas déranger", draft.quiet, () -> draft.quiet = !draft.quiet);
        if (!HudSource.canReplaceCrosshair()) return;
        ClientSettings.Layout layout = draft.layout();
        row("Viseur", new String[]{"Minecraft", "Point", "Croix", "Ouvert"}[layout.crosshair],
                () -> layout.crosshair = (layout.crosshair + 1) % 4);
        row("Teinte", new String[]{"Ivoire", "Trèfle", "Ciel", "Sable", "Rose"}[layout.tint],
                () -> layout.tint = (layout.tint + 1) % ClientSettings.COLORS.length);
        row("Rayon", layout.radius + " px", () -> layout.radius = layout.radius >= 8 ? 2 : layout.radius + 1);
    }

    private boolean supported(Profile profile) {
        if (profile == Profile.FRIENDS) return HudSource.supports(Indicator.SOCIAL);
        return profile != Profile.PHOTO || HudSource.connection() != null;
    }

    private void picker() {
        int x = width / 2, y = height / 2;
        frame(c, x - 145, y - 93, 290, 186);
        c.text("Profils Clover", x - 36, y - 82, GOLD, true);
        for (Profile profile : Profile.values()) {
            if (!supported(profile)) continue;
            int index = profile.ordinal();
            int bx = index == 3 ? -126 : index == 2 ? 10 : -58;
            int by = index == 0 ? 58 : index == 1 ? -57 : index == 4 ? -1 : -29;
            button(x + bx, y + by, 116, index + " · " + profile.label, profile == draft.active, () -> choose(profile));
        }
        c.text("Capture · F2 restaure le profil précédent", x - 106, y + 30, MUTED, false);
    }

    private void choose(Profile profile) {
        if (!supported(profile)) return;
        draft.active = profile;
        save();
    }

    private void editor() {
        c.fill(0, 0, width, height, 0x5514120F);
        if (dragged != null) {
            ClientSettings.Widget widget = draft.widget(dragged);
            widget.position.place(mx - dx, my - dy, width, height, dragWidth, dragHeight);
            c.fill(width / 2, 0, width / 2 + 1, height, 0x507FD197);
            c.fill(0, height / 2, width, height / 2 + 1, 0x507FD197);
        }
        for (Indicator id : Indicator.ALL) {
            ClientSettings.Widget item = draft.widget(id);
            if (!item.enabled || !HudSource.supports(id)) continue;
            HudRenderer.Bounds box = PortableHud.HUD.draw(c, width, height, draft.layout(), id, id.example, selected == id, true);
            hits.add(new Hit(box.x, box.y, box.width, box.height, () -> {
                selected = id;
                if (!item.locked) {
                    dragged = id;
                    dx = mx - box.x;
                    dy = my - box.y;
                    dragWidth = box.width;
                    dragHeight = box.height;
                }
            }));
        }
        if (mask || dragged != null) return;
        int x = width / 2 - 145;
        int extra = draft.active == Profile.PHOTO ? 0 : 21;
        frame(c, x - 4, height - 46 - extra, 298, 44 + extra);
        if (extra != 0) {
            c.text("Préréglages", x + 2, height - 56, GOLD, true);
            int px = x + 66;
            for (HudPresets.Preset preset : HudPresets.ALL) {
                if (preset == HudPresets.Preset.DUEL && !HudSource.supports(Indicator.EFFECTS)) continue;
                button(px, height - 61, preset.width, preset.label, presets.active == preset, () -> {
                    presets.apply(preset);
                    selected = null;
                });
                px += preset.width + 3;
            }
            button(px, height - 61, 53, "Annuler", false, presets.active == null ? null : presets::undo);
        }
        c.text("Aperçu · Glisser · Molette · Tab pour masquer", x + 5, height - 39, MUTED, false);
        button(x + 2, height - 23, 100, "Retour", false, this::close);
        button(x + 188, height - 23, 100, "Enregistrer", true, this::save);
    }

    private void row(String label, boolean on, Runnable action) {
        int index = rows++ - offset;
        if (index < 0 || index >= visible) return;
        int y = top + index * 20;
        Hit hit = new Hit(left + size - 32, y, 32, 17, action);
        hits.add(hit);
        c.text(HudRenderer.fit(c, label, size - 36), left + 4, y + 4, PAPER, true);
        toggle(c, left + size - 25, y + 3, on, hit.contains(mx, my));
    }

    private void row(String label, String value, Runnable action) {
        int index = rows++ - offset;
        if (index < 0 || index >= visible) return;
        int y = top + index * 20;
        int bw = Math.min(100, size * 2 / 5);
        c.text(HudRenderer.fit(c, label, size - bw - 7), left + 4, y + 4, PAPER, true);
        button(left + size - bw, y, bw - 2, value, value.equals("Actif"), action);
    }

    private void button(int x, int y, int w, String label, boolean on, Runnable action) {
        Hit hit = new Hit(x, y, w, 17, action);
        if (action != null) hits.add(hit);
        HudStyle.button(c, x, y, w, label, on, action != null && hit.contains(mx, my), action != null);
    }

    private void save() {
        try {
            PortableHud.save(draft);
            exit.run();
        } catch (IOException e) {
            quick = editing = false;
            error = "Enregistrement impossible.";
        }
    }

    void close() {
        if (editing) { editing = false; dragged = null; }
        else if (page == 0 && selected != null) { selected = null; offset = 0; }
        else exit.run();
    }

    boolean key(int key) {
        if (quick && key >= 48 && key <= 52) choose(Profile.values()[key - 48]);
        else if (key == 256 || key == 344) close();
        else if (editing && key == 258) mask = !mask;
        else return false;
        return true;
    }

    boolean click(int x, int y, int button) {
        if (button != 0) return false;
        mx = x; my = y;
        for (int i = hits.size() - 1; i >= 0; i--) {
            Hit hit = hits.get(i);
            if (hit.contains(x, y)) { hit.action.run(); return true; }
        }
        return false;
    }

    boolean release() { dragged = null; return true; }

    boolean scroll(double amount) {
        int step = (int) Math.signum(amount);
        if (!editing) offset = clamp(offset - step, 0, Math.max(0, rows - visible));
        else if (selected != null && !draft.widget(selected).locked) {
            ClientSettings.Widget item = draft.widget(selected);
            item.scale = clamp(item.scale + 5 * step, 75, 200);
        }
        return true;
    }

    private static final class Hit {
        final int x, y, width, height;
        final Runnable action;

        Hit(int x, int y, int width, int height, Runnable action) {
            this.x = x; this.y = y; this.width = width; this.height = height; this.action = action;
        }

        boolean contains(int px, int py) { return px >= x && px < x + width && py >= y && py < y + height; }
    }
}
