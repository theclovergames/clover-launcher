package fr.clovergames.client.ui;

import com.mojang.blaze3d.platform.InputConstants;
import fr.clovergames.client.CloverClient;
import java.io.IOException;
import java.util.Locale;
import java.util.function.IntConsumer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.GuiPipeline;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import static fr.clovergames.client.ui.Panel.hudButton;

/** Les changements restent locaux à cet écran jusqu'à Enregistrer. */
final class ControlScreen extends Screen {
    private static final String[] PAGES = {"HUD", "Zoom", "Interface", "Favoris", "Profils", "Viseur"};
    private static final String[] COLORS = {"Ivoire", "Trèfle", "Ciel", "Sable", "Rose"};
    private static final Identifier ICONS = Identifier.tryParse("cloverclient:textures/gui/hud_icons.png");
    private static final Identifier CAMP = Identifier.tryParse("cloverclient:textures/gui/camp.png");
    private static final Identifier LOGO = Identifier.tryParse("cloverclient:icon.png");
    private GuiGraphicsExtractor graphics;
    private final Screen parent;
    private final Ui.Hits hits = new Ui.Hits();
    private final ClientSettings draft;
    private final HudEditor editor;
    private boolean editing, searching, quick, chooseInDraft, split;
    private int step, controlX, controlY, controlWidth;
    private Indicator detail;
    private int page, binding, scroll, rows, visible, left, top, size;
    private String query = "", notice;
    private Ui ui;

    ControlScreen(Screen parent, ClientSettings draft, boolean quick) {
        super(Component.literal("Clover Client"));
        this.parent = parent;
        this.draft = draft;
        this.quick = quick;
        editor = new HudEditor(draft);
        HudData.bindKeys(Minecraft.getInstance());
    }

    @Override
    public void onClose() {
        if (quick && chooseInDraft) quick = false;
        else if (editing) editing = false;
        else if (detail != null && !split) detail = null;
        else minecraft.gui.setScreen(parent);
    }

    @Override
    public void removed() {
        focusSearch(false);
        super.removed();
    }

    private void focusSearch(boolean value) {
        if (searching == value) return;
        searching = value;
        minecraft.onTextInputFocusChange(this, value);
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor graphics) {
        this.graphics = graphics;
        if (minecraft.level == null) super.extractRenderState(graphics);
        ui = hits.frame(CloverScreen.canvas(graphics, font, true), graphics.mouseX(), graphics.mouseY());
        if (quick) {
            picker();
            return;
        }
        if (editing) {
            editor.render(graphics, ui, this::onClose, this::save);
            return;
        }
        int w = Math.min(452, width - 12), h = Math.min(310, height - 12);
        int x = (width - w) / 2, y = (height - h) / 2;
        boolean small = w < 410 || h < 298;
        int pad = small ? 9 : 12;
        left = x + pad;
        size = w - pad * 2;
        int right = left + size, bottom = y + h - (small ? 24 : 28);
        top = y + (small ? 55 : 62);
        ui.c.fill(0, 0, width, height, HudStyle.NIGHT);
        HudStyle.frame(ui.c, x, y, w, h);
        header(right, y + (small ? 4 : 7));
        tabs(y + (small ? 29 : 36));
        ui.hline(left, right, bottom - (small ? 6 : 8), HudStyle.EDGE);

        rows = 0;
        int end = bottom - (small ? 12 : 16);
        split = !small;
        if (page == 0 && query.isEmpty()) {
            modules(end);
        } else {
            settings(end);
        }
        scroll = Math.clamp(scroll, 0, Math.max(0, rows - visible));
        if (notice != null) {
            graphics.nextStratum();
            ui.c.surface(left, bottom - 27, size, 19, Ui.HUMUS, HudStyle.EDGE);
            ui.c.text(ui.fit(notice, size - 12), left + 6, bottom - 21, HudStyle.GOLD, false);
        }
        action(left, bottom, 105, "Modifier le HUD", Glyph.MOVE, false, () -> {
            editor.select(detail);
            editing = true;
        });
        hudButton(ui, right - 151, bottom, 64, "Annuler", false, () -> minecraft.gui.setScreen(parent));
        action(right - 81, bottom, 81, "Enregistrer", Glyph.CHECK, true, this::save);
        ui.tooltip(width, height);
    }

    // Ordre de l’atlas Lucide du launcher, huit pictogrammes de 48 pixels par ligne.
    private enum Glyph {
        FPS, KEYS, XYZ, LATENCY, HEADING, BIOME, TOOL, ARMOR,
        EFFECTS, ITEMS, CLOCK, TIMER, SESSION, SOCIAL, MEETING, SEARCH,
        FRIENDS, PICTURE, HEART, REFRESH, BACK, HUD, ZOOM, CONTROLS,
        LAYERS, CROSSHAIR, CYCLE, CHECK, MOVE, MINUS, PLUS, HEART_ON
    }

    private static final Glyph[] TABS = {Glyph.HUD, Glyph.ZOOM, Glyph.CONTROLS, Glyph.HEART, Glyph.LAYERS, Glyph.CROSSHAIR};

    private void glyph(Glyph glyph, int x, int y, int side, int color) {
        if (!CloverClient.RESOURCES) {
            if (glyph == Glyph.MINUS || glyph == Glyph.PLUS) {
                ui.c.text(glyph == Glyph.MINUS ? "-" : "+", x + 2, y + 1, color, false);
                return;
            }
            String name = switch (glyph) {
                case SEARCH, FRIENDS, PICTURE, HEART, REFRESH, BACK, CHECK -> glyph.name().toLowerCase(Locale.ROOT);
                case HEART_ON -> "heart";
                default -> "controls";
            };
            ui.icon(name, x + (side - 8) / 2, y + (side - 8) / 2, color, 1);
            return;
        }
        int i = glyph.ordinal();
        graphics.blit(GuiPipeline.TEXTURED, ICONS, x, y, i % 8 * 48, i / 8 * 48, side, side, 48, 48, 384, 192, color);
    }

    private void action(int x, int y, int w, String text, Glyph symbol, boolean primary, Runnable click) {
        boolean hover = Panel.press(ui, x, y, w, click);
        HudStyle.face(ui.c, x, y, w, primary, hover, true);
        int color = primary ? HudStyle.INK : HudStyle.PAPER;
        int start = x + (w - ui.c.width(text) - 15) / 2;
        glyph(symbol, start, y + 3, 11, color);
        ui.c.text(text, start + 15, y + 5, color, false);
    }

    private void header(int right, int y) {
        if (CloverClient.RESOURCES) graphics.blit(GuiPipeline.TEXTURED, LOGO, left - 2, y, 0, 0, 24, 24, 128, 128, 128, 128);
        else HudStyle.logo(ui.c, left - 2, y);
        ui.c.text("§lClover Client", left + 27, y + 8, HudStyle.PAPER, false);
        int searchWidth = Math.min(132, size - 176);
        int x = right - 48 - searchWidth;
        int profileX = left + 39 + ui.c.width("§lClover Client");
        if (x - profileX >= 82) {
            int w = Math.min(ui.c.width(draft.active.label) + 32, x - profileX - 6);
            boolean hover = ui.area(profileX, y + 3, w, 18, () -> goTo(4));
            ui.c.surface(profileX, y + 3, w, 18, hover ? HudStyle.HOVER : HudStyle.SLOT, HudStyle.EDGE);
            glyph(Glyph.LAYERS, profileX + 5, y + 7, 10, HudStyle.MUTED);
            ui.c.text(ui.fit(draft.active.label, w - 24), profileX + 19, y + 8, HudStyle.PAPER, false);
            if (hover) ui.tip("Changer de profil");
        }
        boolean hover = ui.area(x, y + 3, searchWidth, 18, () -> focusSearch(true));
        ui.c.surface(x, y + 3, searchWidth, 18, hover ? HudStyle.SLOT : HudStyle.INSET, searching ? HudStyle.MUTED : HudStyle.EDGE);
        glyph(Glyph.SEARCH, x + 5, y + 7, 10, HudStyle.MUTED);
        String label = searching ? query + "_" : query.isEmpty() ? "Rechercher" : query;
        ui.c.text(ui.fit(label, searchWidth - 23), x + 18, y + 8, searching || !query.isEmpty() ? HudStyle.PAPER : HudStyle.MUTED, false);
        icon(right - 42, y + 3, Glyph.FRIENDS, "Amis", () -> openMenu(CloverMenu.Tab.FRIENDS));
        icon(right - 18, y + 3, Glyph.PICTURE, "Captures", () -> openMenu(CloverMenu.Tab.CAPTURES));
    }

    private void icon(int x, int y, Glyph glyph, String tip, Runnable action) {
        boolean hover = ui.area(x, y, 18, 18, action);
        if (hover) ui.c.surface(x, y, 18, 18, HudStyle.HOVER, 0);
        glyph(glyph, x + 3, y + 3, 12, hover ? HudStyle.PAPER : HudStyle.MUTED);
        if (hover) ui.tip(tip);
    }

    private void goTo(int tab) {
        page = tab;
        query = "";
        detail = null;
        scroll = 0;
    }

    private void tabs(int y) {
        int total = 0;
        for (String name : PAGES) total += ui.c.width(name);
        int offset = size - total >= PAGES.length * 26 && CloverClient.RESOURCES ? 14 : 0;
        int padding = (size - total) / PAGES.length;
        int x = left;
        ui.hline(left, left + size, y + 18, HudStyle.EDGE);
        for (int i = 0; i < PAGES.length; i++) {
            int tab = i, w = ui.c.width(PAGES[i]) + padding;
            boolean selected = query.isEmpty() && page == i;
            boolean hover = ui.area(x, y, w, 19, () -> goTo(tab));
            HudStyle.tab(ui.c, x, y, w, PAGES[i], selected, hover, offset);
            if (offset > 0) glyph(TABS[i], x + (padding - offset) / 2, y + 4, 10, selected || hover ? HudStyle.PAPER : HudStyle.MUTED);
            x += w;
        }
    }

    private void settings(int end) {
        boolean all = page == 3 || !query.isEmpty();
        if (!all && page == 5) {
            int h = Math.min(96, end - top - 75);
            scenery(left, top, size, h);
            HudRenderer.crosshair(ui.c, left + size / 2, top + h / 2, draft.layout());
            top += h + 8;
        } else if (!all && page == 1) {
            ui.c.text("La molette règle le zoom en jeu.", left + 6, top + 3, HudStyle.MUTED, false);
            top += 18;
        }
        step = split ? 25 : 20;
        visible = Math.max(1, (end - top) / step);
        if (all) for (Indicator id : Indicator.ALL) widget(id);
        if (page == 1 || all) zoom();
        if (page == 2 || all) {
            row("animation", "Animer le personnage", draft.animate, () -> draft.animate = !draft.animate);
            row("interface", "Ouvrir Clover", keyLabel(1), () -> binding = 1);
            row("privacy", "Masquer position et amis", draft.privacy, () -> draft.privacy = !draft.privacy);
            row("quiet", "Ne pas déranger", draft.quiet, () -> draft.quiet = !draft.quiet);
            if (GameControls.DATA.meeting != null) row("stop", "Rendez-vous en cours", "Quitter", this::stopGuidance);
        }
        if (page == 4 || all) profiles();
        if (page == 5 || all) {
            ClientSettings.Layout layout = draft.layout();
            row("cross", "Forme du viseur", new String[]{"Minecraft", "Point", "Croix", "Ouvert"}[layout.crosshair],
                    () -> layout.crosshair = (layout.crosshair + 1) % 4);
            row("tint", "Couleur du viseur", COLORS[layout.tint], () -> layout.tint = (layout.tint + 1) % COLORS.length);
            row("radius", "Rayon du viseur", layout.radius + " px", () -> layout.radius = layout.radius == 8 ? 2 : layout.radius + 1);
        }
        if (rows == 0) ui.c.text(page == 3 && query.isEmpty() ? "Ajoute un favori avec le cœur." : "Aucun résultat", left + 4, top + 8, HudStyle.MUTED, false);
        if (rows > visible) scrollbar(left + size + 4, visible * step);
    }

    private void scrollbar(int x, int height) {
        int thumb = Math.max(12, height * visible / rows);
        int y = top + (height - thumb) * Math.min(scroll, rows - visible) / (rows - visible);
        ui.c.fill(x, top, x + 1, top + height, HudStyle.EDGE);
        ui.c.fill(x, y, x + 1, y + thumb, 0x9EF1ECE2);
    }

    private void modules(int end) {
        int height = end - top;
        int panel = split ? Math.min(192, size / 2 - 12) : 0;
        int grid = split ? size - panel - 16 : size;
        Indicator selected = detail == null && split ? Indicator.FPS : detail;
        if (split || selected == null) {
            int columns = split ? 2 : 3;
            rows = Math.ceilDiv(Indicator.ALL.length, columns);
            visible = Math.min(rows, Math.max(1, (height + 6) / 47));
            scroll = Math.min(scroll, rows - visible);
            int h = (height + 6) / visible - 6, w = (grid + 6) / columns - 6;
            for (int i = 0; i < columns * visible; i++) {
                int index = scroll * columns + i;
                if (index >= Indicator.ALL.length) break;
                Indicator id = Indicator.ALL[index];
                int x = left + i % columns * (w + 6), y = top + i / columns * (h + 6);
                card(id, x, y, w, h, id == selected);
            }
            if (rows > visible) scrollbar(left + grid + 4, height);
        }
        if (selected != null) inspector(selected, left + size - (split ? panel : size), split ? panel : size, end);
    }

    private void card(Indicator id, int x, int y, int w, int h, boolean active) {
        var item = draft.widget(id);
        boolean toggle = ui.area(x + w - 32, y, 32, 24, () -> item.enabled = !item.enabled);
        boolean hover = ui.over(x, y, w, h);
        int face = hover && !toggle ? HudStyle.HOVER : active ? 0x1CFFFFFF : HudStyle.SLOT;
        ui.c.surface(x, y, w, h, face, active ? 0xAEF1ECE2 : HudStyle.EDGE);
        int side = h < 45 ? 15 : 18;
        glyph(Glyph.valueOf(id.name()), x + (w - side) / 2, y + (h - side - 12) / 2, side, HudStyle.PAPER);
        HudStyle.toggle(ui.c, x + w - 26, y + 6, item.enabled, toggle);
        String label = id.cardLabel(ui.c, w - 10);
        ui.c.text(label, x + (w - ui.c.width(label)) / 2, y + (h + side - 2) / 2, HudStyle.PAPER, true);
        favorite("module/" + id.name().toLowerCase(Locale.ROOT), x + 2, y + 2, hover);
        ui.area(x, y, w, h, () -> detail = id);
        if (toggle) ui.tip(item.enabled ? "Désactiver" : "Activer");
        else if (hover && !label.equals(id.label)) ui.tip(id.label);
    }

    private void inspector(Indicator id, int x, int w, int end) {
        var item = draft.widget(id);
        int title = x;
        if (!split) {
            icon(x, top, Glyph.BACK, "Retour au HUD", this::onClose);
            title += 24;
        }
        String heading = "§l" + id.label;
        ui.c.text(ui.c.width(heading) <= w - 79 ? heading : id.cardLabel(ui.c, w - 79), title, top + 5, HudStyle.PAPER, true);
        favorite("module/" + id.name().toLowerCase(Locale.ROOT), x + w - 69, top, true);
        icon(x + w - 48, top, Glyph.REFRESH, "Réinitialiser " + id.label, () -> reset(id));
        boolean hover = ui.area(x + w - 27, top, 27, 18, () -> item.enabled = !item.enabled);
        HudStyle.toggle(ui.c, x + w - 21, top + 4, item.enabled, hover);
        if (hover) ui.tip(item.enabled ? "Désactiver" : "Activer");
        int y = top + 22;
        for (String line : ui.wrap(id.description, w)) {
            ui.c.text(line, x, y, HudStyle.MUTED, false);
            y += 10;
        }
        y += 5;
        int count = id == Indicator.TIMER ? 6 : id == Indicator.KEYS || id == Indicator.FPS ? 5 : 4;
        int available = end - y;
        int previewX = x, previewWidth = w, previewHeight = available;
        if (split) {
            step = Math.clamp((available - 69) / count, 18, 22);
            previewHeight = available - step * count - 5;
            controlY = y + previewHeight + 5;
        } else {
            step = Math.min(23, available / count);
            previewWidth = Math.min(168, w - 178);
            previewX = x + w - previewWidth;
            w -= previewWidth + 9;
            controlY = y;
        }
        scenery(previewX, y, previewWidth, previewHeight);
        GameControls.HUD.preview(CloverScreen.canvas(graphics, font), previewX, y, previewWidth, previewHeight, draft.layout(), id);
        controlX = x;
        controlWidth = w;
        widget(id);
    }

    private void scenery(int x, int y, int w, int h) {
        if (minecraft.level != null) {
            ui.c.surface(x, y, w, h, HudStyle.INSET, HudStyle.EDGE);
            for (int dx = w / 2 % 12 + 6; dx < w - 3; dx += 12) {
                for (int dy = h / 2 % 12 + 6; dy < h - 3; dy += 12) {
                    ui.c.fill(x + dx, y + dy, x + dx + 1, y + dy + 1, 0x29F1ECE2);
                }
            }
            return;
        }
        if (!CloverClient.RESOURCES) {
            HudStyle.backdrop(ui.c, x, y, w, h);
            return;
        }
        int tw = Math.min(320, w * 188 / h), th = Math.min(188, h * 320 / w);
        graphics.blit(GuiPipeline.TEXTURED, CAMP, x, y, (320 - tw) / 2, (188 - th) * 2 / 3, w, h, tw, th, 320, 188);
        ui.c.fill(x, y, x + w, y + h, 0x3007090D);
    }

    private void openDetail(Indicator id) {
        goTo(0);
        detail = id;
        if (split) scroll = id.ordinal() / 2;
    }

    private void widget(Indicator id) {
        ClientSettings.Widget item = draft.widget(id);
        ClientSettings.Layout layout = draft.layout();
        String prefix = id.name().toLowerCase(Locale.ROOT);
        boolean single = page == 0 && query.isEmpty();
        String scope = single ? "" : id.label + " · ";
        if (!single) row(prefix, id.label + "  >", item.enabled ? "Activé" : "Désactivé", () -> item.enabled = !item.enabled, id);
        if (id == Indicator.FPS) {
            row("fps.graph", scope + "Courbe de FPS", layout.graph, () -> layout.graph = !layout.graph);
        }
        if (id == Indicator.KEYS) {
            row("keys.keyboard", scope + "Clavier", Keystrokes.MODES[layout.keyboard],
                    () -> layout.keyboard = (layout.keyboard + 1) % Keystrokes.MODES.length);
        }
        if (id == Indicator.TIMER) {
            row("timer.run", "Chronomètre", GameControls.DATA.running() ? "Pause" : "Démarrer", GameControls.DATA::toggleTimer);
            row("timer.clear", single ? "Temps écoulé" : "Chronomètre", "Remise à zéro", GameControls.DATA::clearTimer);
        }
        if (single) {
            percent(prefix + ".size", "Taille", item.scale, 75, 200, 25, v -> item.scale = v);
            percent(prefix + ".bg", controlWidth < 180 ? "Opacité" : "Opacité du fond", item.background, 0, 100, 20, v -> item.background = v);
            int y = option(prefix + ".color", "Couleur") - 7;
            for (int i = 0; i < COLORS.length; i++) {
                int value = i, x = controlX + controlWidth - 78 + i * 16;
                boolean hover = ui.area(x, y, 14, 14, () -> item.color = value);
                ui.c.surface(x + 1, y + 1, 12, 12, ClientSettings.COLORS[i], hover ? 0xFFFFFFFF : 0);
                if (item.color == i) glyph(Glyph.CHECK, x + 3, y + 3, 8, HudStyle.INK);
                if (hover) ui.tip(COLORS[i]);
            }
        } else {
            row(prefix + ".size", scope + "Taille", item.scale + " %", () -> item.scale = item.scale >= 200 ? 75 : Math.min(200, item.scale + 25));
            row(prefix + ".bg", scope + "Opacité du fond", item.background + " %", () -> item.background = (item.background + 20) % 120);
            row(prefix + ".color", scope + "Couleur", COLORS[item.color], () -> item.color = (item.color + 1) % COLORS.length);
        }
        row(prefix + ".lock", scope + "Verrouiller", item.locked, () -> item.locked = !item.locked);
        if (!single) row(prefix + ".reset", scope + "Réinitialiser", "Par défaut", () -> reset(id));
    }

    private int option(String id, String label) {
        int mid = controlY + step / 2;
        favorite("module/" + id, controlX + controlWidth - 97, mid - 8, ui.over(controlX, controlY, controlWidth, step));
        ui.c.text(ui.fit(label, controlWidth - 98), controlX, mid - 4, HudStyle.PAPER, false);
        controlY += step;
        return mid;
    }

    private void percent(String id, String label, int value, int min, int max, int delta, IntConsumer change) {
        int y = option(id, label), x = controlX + controlWidth - 78;
        ui.c.surface(x, y - 8, 78, 17, HudStyle.SLOT, HudStyle.EDGE);
        adjust(x, y, Glyph.MINUS, value > min ? () -> change.accept(Math.max(min, value - delta)) : null);
        String text = value + " %";
        ui.c.text(text, x + 39 - ui.c.width(text) / 2, y - 4, HudStyle.PAPER, false);
        adjust(x + 60, y, Glyph.PLUS, value < max ? () -> change.accept(Math.min(max, value + delta)) : null);
    }

    private void adjust(int x, int mid, Glyph symbol, Runnable change) {
        boolean hover = Panel.press(ui, x, mid - 8, 18, change);
        if (hover) ui.c.surface(x, mid - 8, 18, 17, HudStyle.HOVER, 0);
        glyph(symbol, x + 4, mid - 5, 10, change == null ? 0x63F1ECE2 : HudStyle.PAPER);
    }

    private void reset(Indicator id) {
        var layout = draft.layout();
        var item = draft.widget(id);
        var fresh = new ClientSettings.Layout(draft.active).get(id);
        if (id == Indicator.FPS) layout.graph = false;
        if (id == Indicator.KEYS) layout.keyboard = 0;
        item.enabled = fresh.enabled;
        item.position = fresh.position;
        item.locked = false;
        item.background = fresh.background;
        item.scale = fresh.scale;
        item.color = fresh.color;
    }

    private void openMenu(CloverMenu.Tab tab) {
        CloverMenu.openNext(tab);
        minecraft.gui.setScreen(new CloverScreen(this, null, screen -> {
            if (GameControls.DATA.meeting != null && GameControls.settings().widget(Indicator.MEETING).enabled) {
                draft.widget(Indicator.MEETING).enabled = true;
            }
            minecraft.gui.setScreen(screen);
        }));
    }

    private void stopGuidance() {
        GameControls.DATA.meeting = null;
        GameControls.DATA.labels.remove(Indicator.MEETING);
    }

    private void profiles() {
        row("picker", "Sélecteur · Ctrl + " + keyLabel(1), "Ouvrir", () -> quick = chooseInDraft = true);
        for (Profile profile : Profile.values()) {
            if (profile == Profile.PHOTO && minecraft.level == null) continue;
            row("profile." + profile.name(), profile.label, draft.active == profile ? "Actif" : "Choisir", () -> draft.active = profile);
        }
        String key = GameControls.server();
        if (key != null && draft.active != Profile.PHOTO) {
            row("server", "Mémoriser sur ce serveur", draft.servers.containsKey(key), () -> {
                if (draft.servers.remove(key) == null) draft.servers.put(key, draft.active);
            });
        }
        row("export", "Copier la disposition", "Exporter", () -> {
            minecraft.keyboardHandler.setClipboard(draft.layout().exportCode());
            notice = "Disposition copiée sans compte ni serveur.";
        });
        row("import", "Coller la disposition", "Importer", () -> {
            var layout = ClientSettings.Layout.importCode(minecraft.keyboardHandler.getClipboard());
            if (layout != null) draft.profiles.put(draft.active, layout);
            notice = layout == null ? "Disposition Clover invalide." : "Aperçu chargé. Enregistre pour le conserver.";
        });
    }

    private void choose(Profile profile) {
        if (profile == Profile.PHOTO && minecraft.level == null) return;
        draft.active = profile;
        if (chooseInDraft) quick = false;
        else save();
    }

    private void picker() {
        int x = width / 2, y = height / 2;
        ui.c.fill(0, 0, width, height, Ui.NIGHT);
        HudStyle.frame(ui.c, x - 148, y - 100, 296, 200);
        String title = "Profils Clover · " + draft.active.label;
        ui.c.text(title, x - ui.c.width(title) / 2, y - 89, Ui.PAPER, true);
        HudStyle.logo(ui.c, x - 12, y - 28);
        leaf(x - 55, y - 65, Profile.SURVIVAL);
        leaf(x + 21, y - 31, Profile.COMPETITIVE);
        leaf(x - 131, y - 31, Profile.FRIENDS);
        leaf(x - 55, y + 3, Profile.PHOTO);
        String hint = "Capture · " + minecraft.options.keyScreenshot.getTranslatedKeyMessage().getString() + " pour revenir au profil précédent";
        ui.c.text(ui.fit(hint, 276), x - Math.min(138, ui.c.width(hint) / 2), y + 42, Ui.PAPER, false);
        ui.c.text("Les autres mods peuvent rester visibles.", x - 106, y + 54, HudStyle.MUTED, false);
        hudButton(ui, x - 127, y + 72, 111, "0 · Personnel", draft.active == Profile.PERSONAL, () -> choose(Profile.PERSONAL));
        hudButton(ui, x + 16, y + 72, 111, "Réglages", false, () -> { quick = false; page = 4; scroll = 0; query = ""; });
    }

    private void leaf(int x, int y, Profile profile) {
        boolean available = profile != Profile.PHOTO || minecraft.level != null;
        hudButton(ui, x, y + 6, 110, profile.ordinal() + " · " + profile.label, draft.active == profile,
                available ? () -> choose(profile) : null);
    }

    private void zoom() {
        row("zoom", "Zoom", draft.zoom, () -> draft.zoom = !draft.zoom);
        row("key", "Touche du zoom", keyLabel(2), () -> binding = 2);
        row("mode", "Activation", draft.toggle ? "Bascule" : "Maintenir", () -> draft.toggle = !draft.toggle);
        row("factor", "Zoom initial", "×" + draft.factor, () -> draft.factor = draft.factor >= draft.limit ? 2 : draft.factor + 1);
        row("limit", "Zoom maximal", "×" + draft.limit, () -> {
            draft.limit = draft.limit >= 12 ? 4 : draft.limit + 2;
            draft.factor = Math.min(draft.factor, draft.limit);
        });
        row("duration", "Transition", draft.duration == 0 ? "Directe" : draft.duration + " ms",
                () -> draft.duration = draft.duration >= 400 ? 0 : draft.duration + 50);
        row("adapt", "Sensibilité adaptée", draft.adapt, () -> draft.adapt = !draft.adapt);
        row("indicator", "Indicateur du zoom", draft.indicator, () -> draft.indicator = !draft.indicator);
    }

    private void row(String id, String label, boolean on, Runnable change) {
        row(id, label, on ? "Activé" : "Désactivé", change);
    }

    private void favorite(String key, int x, int y, boolean show) {
        boolean favorite = draft.favorites.contains(key);
        if (!favorite && !show) return;
        boolean hover = ui.area(x, y, 17, 17, () -> {
            if (!draft.favorites.add(key)) draft.favorites.remove(key);
        });
        glyph(favorite ? Glyph.HEART_ON : Glyph.HEART, x + 3, y + 3, 11, favorite ? HudStyle.GOLD : hover ? HudStyle.PAPER : HudStyle.MUTED);
        if (hover) ui.tip(favorite ? "Retirer des favoris" : "Ajouter aux favoris");
    }

    private void row(String id, String label, String value, Runnable change) {
        row(id, label, value, change, null);
    }

    private void row(String id, String label, String value, Runnable change, Indicator module) {
        String key = "module/" + id;
        boolean single = page == 0 && query.isEmpty();
        int x = controlX, y = controlY, w = controlWidth;
        if (single) {
            controlY += step;
        } else {
            String search = module == null ? label : label + " " + module.description;
            if (module == Indicator.KEYS) search += " clics par seconde souris ZQSD WASD";
            if (query.isEmpty() ? page == 3 && !draft.favorites.contains(key) : !search.toLowerCase(Locale.ROOT).contains(query.toLowerCase(Locale.ROOT))) return;
            int index = rows++ - scroll;
            if (index < 0 || index >= visible) return;
            x = left;
            y = top + index * step;
            w = size;
        }
        boolean toggle = value.equals("Activé") || value.equals("Désactivé");
        int bw = toggle ? 26 : single ? 78 : Math.min(95, w * 2 / 5);
        int mid = y + step / 2;
        boolean hover = ui.over(x, y, w, step);
        if (hover && !single) ui.c.surface(x, y, w, step - 1, HudStyle.SLOT, 0);
        favorite(key, x + w - bw - 19, mid - 8, hover || page == 3);
        if (module != null) ui.area(x, y, w - bw - 19, step, () -> openDetail(module));
        String text = ui.fit(label, w - bw - (single ? 21 : 32));
        if (!text.equals(label) && ui.over(x, y, w - bw - 19, step)) ui.tip(label);
        ui.c.text(text, x + (single ? 0 : 7), mid - 4, HudStyle.PAPER, false);
        if (toggle) {
            boolean over = ui.area(x + w - bw, y, bw, step, change);
            HudStyle.toggle(ui.c, x + w - 21, mid - 5, value.equals("Activé"), over);
        } else if (single && id.equals("keys.keyboard") && CloverClient.RESOURCES) {
            boolean over = Panel.press(ui, x + w - bw, mid - 8, bw, change);
            ui.c.surface(x + w - bw, mid - 8, bw, 17, over ? HudStyle.HOVER : HudStyle.SLOT, HudStyle.EDGE);
            ui.c.text(value, x + w - bw + 7, mid - 4, HudStyle.PAPER, false);
            glyph(Glyph.CYCLE, x + w - 16, mid - 5, 10, HudStyle.MUTED);
        } else {
            hudButton(ui, x + w - bw, mid - 8, bw, value, value.equals("Actif"), change);
        }
    }

    private String keyLabel(int which) {
        return binding == which ? "Touche…" : InputConstants.Type.KEYBOARD
                .getOrCreate(which == 1 ? draft.interfaceKey : draft.zoomKey).getDisplayName().getString();
    }

    private void rebind(KeyEvent event) {
        if (event.key() == InputConstants.KEY_ESCAPE) {
            binding = 0;
            return;
        }
        if (event.key() == (binding == 1 ? draft.zoomKey : draft.interfaceKey)) {
            notice = "Touche déjà utilisée par Clover.";
            return;
        }
        for (var mapping : minecraft.options.keyMappings) {
            // C sert aussi avec un chiffre en créatif ou avec F3. Ces combinaisons restent au jeu.
            if (mapping.matches(event) && !(binding == 2 && event.key() == InputConstants.KEY_C &&
                    (mapping.getName().startsWith("key.debug.") || mapping.getName().equals("key.saveToolbarActivator")))) {
                notice = "Déjà utilisée par " + Component.translatable(mapping.getName()).getString() + ". Choisis une autre touche.";
                return;
            }
        }
        if (binding == 1) draft.interfaceKey = event.key();
        else draft.zoomKey = event.key();
        binding = 0;
        notice = null;
    }

    private void save() {
        try {
            if (draft.active != Profile.PHOTO) {
                String key = GameControls.server();
                if (key != null && draft.servers.containsKey(key)) draft.servers.put(key, draft.active);
                else draft.preferred = draft.active;
            }
            GameControls.save(draft);
            minecraft.gui.setScreen(parent);
        } catch (IOException e) {
            editing = false;
            quick = false;
            notice = "Enregistrement impossible. Réessaie.";
        }
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean twice) {
        if (!event.isLeftMouse()) return false;
        focusSearch(false);
        notice = null;
        binding = 0;
        return hits.click(event.x(), event.y()) || editing && editor.press(event);
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent event, double dx, double dy) {
        return editing && editor.drag(event, width, height);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        editor.release();
        return editing;
    }

    @Override
    public boolean mouseScrolled(double x, double y, double dx, double dy) {
        if (editing) editor.scale(dy);
        else scroll = Math.clamp(scroll - (int) Math.signum(dy), 0, Math.max(0, rows - visible));
        return true;
    }

    @Override
    public boolean charTyped(CharacterEvent event) {
        if (!searching) return false;
        detail = null;
        query = Panel.append(query, event.codepoint());
        scroll = 0;
        return true;
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        int key = event.key();
        if (quick) {
            if (key == InputConstants.KEY_1) choose(Profile.SURVIVAL);
            else if (key == InputConstants.KEY_2) choose(Profile.COMPETITIVE);
            else if (key == InputConstants.KEY_3) choose(Profile.FRIENDS);
            else if (key == InputConstants.KEY_4) choose(Profile.PHOTO);
            else if (key == InputConstants.KEY_0) choose(Profile.PERSONAL);
            else return super.keyPressed(event);
            return true;
        }
        if (binding != 0) {
            rebind(event);
            return true;
        }
        if (searching) {
            if (key == InputConstants.KEY_BACKSPACE) query = Panel.backspace(query);
            if (key == InputConstants.KEY_ESCAPE || key == InputConstants.KEY_RETURN) focusSearch(false);
            return true;
        }
        if (editing && editor.key(key, width, height)) return true;
        if (key == draft.interfaceKey) {
            onClose();
            return true;
        }
        return super.keyPressed(event);
    }
}
