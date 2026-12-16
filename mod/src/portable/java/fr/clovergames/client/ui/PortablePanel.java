package fr.clovergames.client.ui;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import static fr.clovergames.client.ui.HudPosition.clamp;

/** Éditeur commun aux écrans GLFW, SDL et LWJGL 2. Les réglages restent locaux jusqu'à Enregistrer. */
final class PortablePanel {
    private static final int PAPER = 0xFFF1ECE2, MINT = 0xFF7FD197, MUTED = 0xFFB6AFA2, ROOT = 0xFF2C2820;
    private static final String[] PAGES = {"HUD", "Profils", "Zoom", "Interface"};
    private final ClientSettings draft = PortableHud.settings.copy();
    private final Runnable exit;
    private final List<Hit> hits = new ArrayList<>();
    private boolean quick, editing, mask;
    private int page, offset, visible, rows, left, top, size, mx, my, width, height;
    private int dx, dy, dragWidth;
    private Indicator selected, dragged;
    private HudCanvas c;
    private String error;

    PortablePanel(Runnable exit) {
        this.exit = exit;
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
        c.fill(0, 0, w, h, 0x700A0907);
        if (quick) { picker(); return; }
        size = Math.min(402, w - 24);
        left = (w - size) / 2;
        int panel = Math.min(310, h - 12);
        int y = (h - panel) / 2, bottom = y + panel - 25;
        c.fill(left - 6, y, left + size + 6, y + panel, 0xF814120F);
        c.text("Interface Clover", left + 4, y + 9, PAPER, true);
        String profile = draft.active.label;
        c.text(profile, left + size - 4 - c.width(profile), y + 9, MINT, true);
        for (int i = 0; i < PAGES.length; i++) {
            int index = i;
            button(left + size * i / 4, y + 25, size / 4 - 2, PAGES[i], i == page, () -> {
                page = index; offset = 0; selected = null;
            });
        }
        top = y + 49;
        visible = Math.max(1, (bottom - top - 13) / 20);
        rows = 0;
        if (page == 0) widgets();
        else if (page == 1) profiles();
        else if (page == 2) zoom();
        else options();
        offset = clamp(offset, 0, Math.max(0, rows - visible));
        if (rows > visible) {
            int x = left + size + 1, track = 20 * visible;
            c.fill(x, top, x + 2, top + track, ROOT);
            c.fill(x, top + track * offset / rows, x + 2, top + track * (offset + visible) / rows, MINT);
        }
        String hint = page == 0 ? "Choisis un nom pour régler le module." : page == 1 ? "Ctrl + Maj droite · Profils rapides" : "Maj droite · Interface Clover";
        c.text(error == null ? hint : error, left + 3, bottom - 12, error == null ? MUTED : 0xFFFFA0AB, false);
        button(left, bottom, 105, "Modifier le HUD", true, () -> { editing = true; mask = false; });
        button(left + size - 146, bottom, 62, "Annuler", false, exit);
        button(left + size - 81, bottom, 81, "Enregistrer", true, this::save);
    }

    private void widgets() {
        if (selected == null) {
            for (Indicator id : Indicator.ALL) {
                if (!HudSource.supports(id)) continue;
                ClientSettings.Widget item = draft.widget(id);
                int y = row(id.label + "  >", item.enabled, () -> item.enabled = !item.enabled);
                if (y >= 0) hits.add(new Hit(left, y, size - 103, 17, () -> { selected = id; offset = 0; }));
            }
            return;
        }
        ClientSettings.Widget item = draft.widget(selected);
        row(selected.label, "Retour", () -> { selected = null; offset = 0; });
        row("Afficher", item.enabled, () -> item.enabled = !item.enabled);
        row("Taille", item.scale + " %", () -> item.scale = item.scale >= 200 ? 75 : Math.min(200, item.scale + 25));
        row("Opacité", item.background + " %", () -> item.background = (item.background + 20) % 120);
        row("Couleur", new String[]{"Ivoire", "Trèfle", "Ciel", "Sable", "Rose"}[item.color],
                () -> item.color = (item.color + 1) % ClientSettings.COLORS.length);
        row("Position verrouillée", item.locked, () -> item.locked = !item.locked);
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
        c.fill(x - 145, y - 93, x + 145, y + 93, 0xF814120F);
        c.text("Profils Clover", x - 36, y - 82, MINT, true);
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
            widget.position.place(mx - dx, my - dy, width, height, dragWidth, Math.round(16 * widget.scale / 100f));
            c.fill(width / 2, 0, width / 2 + 1, height, 0x507FD197);
            c.fill(0, height / 2, width, height / 2 + 1, 0x507FD197);
        }
        for (Indicator id : Indicator.ALL) {
            ClientSettings.Widget item = draft.widget(id);
            if (!item.enabled || !HudSource.supports(id)) continue;
            int w = PortableHud.draw(c, width, height, id, item, id.example, selected == id);
            int h = Math.round(16 * item.scale / 100f);
            int x = item.position.x(width, w), y = item.position.y(height, h);
            hits.add(new Hit(x, y, w, h, () -> {
                selected = id;
                if (!item.locked) { dragged = id; dx = mx - x; dy = my - y; dragWidth = w; }
            }));
        }
        if (mask || dragged != null) return;
        int x = width / 2 - 145;
        c.fill(x - 3, height - 46, x + 293, height - 2, 0xF814120F);
        c.text("Aperçu · Glisser · Molette · Tab pour masquer", x + 5, height - 39, MUTED, false);
        button(x + 2, height - 23, 100, "Retour", false, this::close);
        button(x + 188, height - 23, 100, "Enregistrer", true, this::save);
    }

    private int row(String label, boolean on, Runnable action) {
        return row(label, on ? "Activé" : "Désactivé", action);
    }

    private int row(String label, String value, Runnable action) {
        int index = rows++ - offset;
        if (index < 0 || index >= visible) return -1;
        int y = top + index * 20;
        c.text(label, left + 4, y + 4, PAPER, true);
        button(left + size - 100, y, 98, value, value.equals("Activé") || value.equals("Actif"), action);
        return y;
    }

    private void button(int x, int y, int w, String label, boolean on, Runnable action) {
        Hit hit = new Hit(x, y, w, 17, action);
        hits.add(hit);
        c.fill(x, y, x + w, y + 17, on ? 0xFF245338 : hit.contains(mx, my) ? 0xFF494137 : ROOT);
        c.text(label, x + (w - c.width(label)) / 2, y + 5, on ? MINT : PAPER, true);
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
