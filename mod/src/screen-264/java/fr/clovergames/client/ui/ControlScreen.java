package fr.clovergames.client.ui;

import com.mojang.blaze3d.platform.InputConstants;
import java.io.IOException;
import java.util.Locale;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import static fr.clovergames.client.ui.Panel.button;

/** Les changements restent locaux à cet écran jusqu'à Enregistrer. */
final class ControlScreen extends Screen {
    private static final String[] PAGES = {"HUD", "Zoom", "Interface", "Favoris", "Profils", "Viseur"};
    private static final String[] COLORS = {"Ivoire", "Trèfle", "Ciel", "Sable", "Rose"};
    private final Screen parent;
    private final Ui.Hits hits = new Ui.Hits();
    private final ClientSettings draft;
    private final HudEditor editor;
    private boolean editing, searching, quick, chooseInDraft;
    private Indicator detail;
    private int page, binding, scroll, rows, visible, left, top, size;
    private String query = "", notice;
    private Ui ui;

    ControlScreen(Screen parent, ClientSettings draft, boolean quick) {
        super(Component.literal("Interface Clover"));
        this.parent = parent;
        this.draft = draft;
        this.quick = quick;
        editor = new HudEditor(draft);
    }

    @Override
    public void onClose() {
        if (quick && chooseInDraft) quick = false;
        else if (editing) editing = false;
        else if (detail != null) { detail = null; scroll = 0; }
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
        if (minecraft.level == null) super.extractRenderState(graphics);
        ui = hits.frame(CloverScreen.canvas(graphics, font), graphics.mouseX(), graphics.mouseY());
        if (quick) {
            picker();
            return;
        }
        if (editing) {
            editor.render(graphics, ui, this::onClose, this::save);
            return;
        }
        int w = Math.min(458, width - 12), h = Math.min(312, height - 12);
        int x = (width - w) / 2, y = (height - h) / 2, right = x + w - 9, bottom = y + h - 25;
        int rail = Math.min(105, w / 4);
        ui.c.fill(0, 0, width, height, Ui.NIGHT);
        ui.panel(x, y, w, h, Ui.HUMUS);
        ui.icon("clover", x + 10, y + 10, Ui.LEAF_HI, 1);
        ui.c.text("Interface Clover", x + 24, y + 10, Ui.PAPER, true);
        int searchWidth = Math.min(w / 2, 170);
        Panel.search(ui, right - searchWidth, y + 6, searchWidth, query, searching, () -> focusSearch(true));
        left = x + rail + 12;
        size = right - left;
        top = y + 31;
        for (int i = 0; i < PAGES.length; i++) {
            int value = i;
            button(ui, x + 8, top + i * 21, rail - 4, PAGES[i], query.isEmpty() && page == i, () -> {
                query = "";
                detail = null;
                page = value;
                scroll = 0;
            });
        }
        int shortcuts = top + PAGES.length * 21 + 4;
        if (shortcuts + 38 < bottom) {
            button(ui, x + 8, shortcuts, rail - 4, "Amis", false, () -> openMenu(CloverMenu.Tab.FRIENDS));
            button(ui, x + 8, shortcuts + 21, rail - 4, "Captures", false, () -> openMenu(CloverMenu.Tab.CAPTURES));
        }
        ui.c.fill(left - 5, top, left - 4, bottom - 8, Ui.ROOT);
        if (page == 0 && query.isEmpty()) {
            if (detail != null) button(ui, left, top, size, "<  HUD   /   " + detail.label, true, this::onClose);
            else button(ui, left, top, size, "Profil · " + draft.active.label + "   >", true, () -> { page = 4; scroll = 0; });
            top += 20;
        }
        visible = Math.max(1, (bottom - top - 8) / 20);
        rows = 0;
        boolean all = page == 3 || !query.isEmpty();
        if (page == 0 || all) for (Indicator id : Indicator.ALL) {
            if (all || detail == null || detail == id) widget(id, all || detail != null);
        }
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
        scroll = Math.clamp(scroll, 0, Math.max(0, rows - visible));
        if (rows == 0) ui.c.text(page == 3 && query.isEmpty() ? "Ajoute un favori avec le cœur." : "Aucun résultat", left + 4, top + 8, Ui.LICHEN, false);
        if (rows > visible) {
            int track = visible * 20;
            ui.c.fill(right + 3, top, right + 5, top + track, Ui.ROOT);
            ui.c.fill(right + 3, top + track * scroll / rows, right + 5, top + track * (scroll + visible) / rows, Ui.LEAF);
        }
        if (notice != null) {
            ui.panel(x + 7, bottom - 22, w - 14, 19, Ui.BARK);
            ui.c.text(ui.fit(notice, w - 23), x + 11, bottom - 16, Ui.AMBER, false);
        }
        button(ui, x + 8, bottom, Math.min(109, w - 178), "Modifier le HUD", true, () -> {
            editor.select(detail);
            editing = true;
        });
        button(ui, right - 151, bottom, 66, "Annuler", false, () -> minecraft.gui.setScreen(parent));
        button(ui, right - 81, bottom, 81, "Enregistrer", true, this::save);
        ui.tooltip(width, height);
    }

    private void widget(Indicator id, boolean options) {
        ClientSettings.Widget item = draft.widget(id);
        String prefix = id.name().toLowerCase(Locale.ROOT);
        String label = id.label;
        int index = rows - scroll;
        row(prefix, options ? label : label + "  >", item.enabled, () -> item.enabled = !item.enabled);
        if (!options) {
            if (index >= 0 && index < visible && ui.area(left + 15, top + index * 20, size - Math.min(91, size * 2 / 5) - 16, 17,
                    () -> { detail = id; scroll = 0; })) {
                ui.c.fill(left + 16, top + index * 20 + 15, left + Math.min(font.width(label) + 17, size - 94),
                        top + index * 20 + 16, Ui.LEAF);
            }
            return;
        }
        String scope = page == 0 && query.isEmpty() ? "" : id.label + " · ";
        if (id == Indicator.TIMER) {
            row("timer.run", "Chronomètre", GameControls.DATA.running() ? "Pause" : "Démarrer", GameControls.DATA::toggleTimer);
            row("timer.clear", "Chronomètre", "Remise à zéro", GameControls.DATA::clearTimer);
        }
        row(prefix + ".size", scope + "Taille", item.scale + " %", () -> item.scale = item.scale >= 200 ? 75 : Math.min(200, item.scale + 25));
        row(prefix + ".bg", scope + "Opacité du fond", item.background + " %", () -> item.background = (item.background + 20) % 120);
        row(prefix + ".color", scope + "Couleur", COLORS[item.color],
                () -> item.color = (item.color + 1) % ClientSettings.COLORS.length);
        row(prefix + ".lock", scope + "Position verrouillée", item.locked, () -> item.locked = !item.locked);
        row(prefix + ".reset", scope + "Réinitialiser", label, () -> {
            var fresh = new ClientSettings.Layout(draft.active).get(id);
            item.enabled = fresh.enabled;
            item.position = fresh.position;
            item.locked = false;
            item.background = fresh.background;
            item.scale = fresh.scale;
            item.color = fresh.color;
        });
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
        ui.panel(x - 148, y - 100, 296, 200, Ui.HUMUS);
        String title = "Profils Clover · " + draft.active.label;
        ui.c.text(title, x - font.width(title) / 2, y - 89, Ui.PAPER, true);
        ui.icon("clover", x - 8, y - 22, Ui.LEAF_HI, 2);
        leaf(x - 55, y - 65, Profile.SURVIVAL);
        leaf(x + 21, y - 31, Profile.COMPETITIVE);
        leaf(x - 131, y - 31, Profile.FRIENDS);
        leaf(x - 55, y + 3, Profile.PHOTO);
        String hint = "Capture · " + minecraft.options.keyScreenshot.getTranslatedKeyMessage().getString() + " pour revenir au profil précédent";
        ui.c.text(ui.fit(hint, 276), x - Math.min(138, font.width(hint) / 2), y + 42, Ui.PAPER, false);
        ui.c.text("Les autres mods peuvent rester visibles.", x - 106, y + 54, Ui.LICHEN, false);
        button(ui, x - 127, y + 72, 111, "0 · Personnel", draft.active == Profile.PERSONAL, () -> choose(Profile.PERSONAL));
        button(ui, x + 16, y + 72, 111, "Réglages", false, () -> { quick = false; page = 4; scroll = 0; query = ""; });
    }

    private void leaf(int x, int y, Profile profile) {
        boolean available = profile != Profile.PHOTO || minecraft.level != null;
        boolean hover = available && ui.area(x, y, 110, 30, () -> choose(profile));
        boolean active = draft.active == profile;
        int color = active ? 0xFF245338 : hover ? Ui.ROOT : Ui.BARK;
        ui.c.fill(x + 6, y, x + 104, y + 30, color);
        ui.c.fill(x + 3, y + 2, x + 107, y + 28, color);
        ui.c.fill(x, y + 5, x + 110, y + 25, color);
        String label = profile.ordinal() + " · " + profile.label;
        ui.c.text(label, x + (110 - font.width(label)) / 2, y + 11, !available ? Ui.LICHEN : active || hover ? Ui.LEAF_HI : Ui.PAPER, true);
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

    private void row(String id, String label, String value, Runnable change) {
        String key = "module/" + id;
        boolean favorite = draft.favorites.contains(key);
        if (query.isEmpty() ? page == 3 && !favorite : !label.toLowerCase(Locale.ROOT).contains(query.toLowerCase(Locale.ROOT))) return;
        int index = rows++ - scroll;
        if (index < 0 || index >= visible) return;
        int y = top + index * 20;
        int bw = Math.min(91, size * 2 / 5);
        boolean hover = ui.area(left, y, 15, 17, () -> {
            if (!draft.favorites.add(key)) draft.favorites.remove(key);
        });
        ui.icon("heart", left + 3, y + 5, favorite ? Ui.LEAF_HI : hover ? Ui.PAPER : Ui.LICHEN, 1);
        if (hover) ui.tip(favorite ? "Retirer des favoris" : "Ajouter aux favoris");
        String text = ui.fit(label, size - bw - 21);
        if (!text.equals(label) && ui.over(left + 15, y, size - bw - 15, 17)) ui.tip(label);
        ui.c.text(text, left + 17, y + 5, Ui.PAPER, true);
        button(ui, left + size - bw, y, bw, value, value.equals("Activé"), change);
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
