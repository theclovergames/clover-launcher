package fr.clovergames.client.ui;

import com.mojang.blaze3d.platform.InputConstants;
import fr.clovergames.client.Wardrobe;
import java.io.IOException;
import java.util.Locale;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.input.MouseButtonEvent;
import static fr.clovergames.client.ui.Panel.button;
import static fr.clovergames.client.ui.Avatar.cape;

/** Une sélection ne quitte jamais cet écran avant un clic sur Appliquer. */
final class FittingRoom {
    private final Minecraft game = Minecraft.getInstance();
    private final Avatar avatar = new Avatar(game, 1, 1);
    private final Ui.Hits hits = new Ui.Hits();
    private final Runnable close;
    private Wardrobe.Skin skin;
    private String capeId, failure;
    private int tab, row;
    private String query = "";
    private String selectedOutfit;
    private boolean compare, dragging;
    boolean searching;

    FittingRoom(Runnable close) { this.close = close; }

    void render(GuiGraphicsExtractor graphics, int width, int height) {
        Ui ui = hits.frame(CloverScreen.canvas(graphics, game.font), graphics.mouseX(), graphics.mouseY());
        if (!game.isWindowActive()) compare = dragging = false;
        if (skin != null && worn(skin)) skin = null;
        if (Wardrobe.cape().equals(capeId)) capeId = null;
        boolean busy = Wardrobe.applying() || Wardrobe.loading();
        boolean dirty = skin != null || capeId != null;
        int w = Math.min(524, width - 12), h = Math.min(355, height - 12);
        int x = (width - w) / 2, y = (height - h) / 2, right = x + w - 8, bottom = y + h - 24;
        int preview = Math.clamp(w * 2 / 5, 120, 194), split = right - preview, list = split - x - 16;
        ui.c.fill(0, 0, width, height, Ui.NIGHT);
        ui.panel(x, y, w, h, Ui.HUMUS);
        ui.icon("shirt", x + 10, y + 11, Ui.LEAF_HI, 1);
        ui.c.text("Garde-robe", x + 24, y + 11, Ui.PAPER, true);
        String name = game.getUser().getName();
        ui.c.text(name, right - 27 - ui.c.width(name), y + 11, Ui.LEAF_HI, true);
        ui.button(right - 21, y + 6, "", "x", close);
        int top = y + 28, left = x + 8;
        ui.segmented(left, top, list, new String[]{"Skins", "Capes", "Favoris", "Tenues"}, tab, i -> {
            tab = i;
            row = 0;
            query = "";
            failure = null;
        });
        if (tab == 3) outfits(ui, left, top + 20, list, bottom - top - 38, busy);
        else {
            Panel.search(ui, left, top + 20, list - 25, query, searching, () -> searching = true);
            ui.button(left + list - 22, top + 20, "", "refresh", busy ? null : () -> {
                skin = null;
                capeId = failure = selectedOutfit = null;
                Wardrobe.refresh();
            });
            grid(ui, left, top + 41, list, bottom - top - 59, busy);
        }

        int controls = bottom - 36;
        ui.sunken(split, top, preview, controls - top - 4);
        String status = compare || !dirty ? "Tenue portée" : "Aperçu";
        ui.c.text(status, split + (preview - ui.c.width(status)) / 2, top + 6, Ui.LEAF_HI, true);
        avatar.setX(split + 3);
        avatar.setY(top + 16);
        avatar.setSize(preview - 6, controls - top - 22);
        avatar.preview(compare ? null : skin, compare ? null : cape(capeId), !compare && capeId != null);
        avatar.extractRenderState(graphics);
        int third = (preview - 6) * 3 / 10;
        button(ui, split, controls, third, "Face", false, () -> avatar.face(0));
        button(ui, split + third + 3, controls, third, "Dos", false, () -> avatar.face(180));
        button(ui, split + 2 * third + 6, controls, preview - 2 * third - 6, "Centrer", false, () -> avatar.face(15));
        button(ui, split, bottom - 17, preview, preview < 134 ? "Comparer (maintenir)" : "Maintenir pour comparer", compare, dirty ? () -> compare = true : null);
        String error = failure != null ? failure : Wardrobe.wearError() != null ? Wardrobe.wearError() : Wardrobe.capeWearError();
        String hint = error != null ? error : tab == 3 ? "Donne un nom à ton aperçu." : "Clic droit pour les favoris";
        if (ui.over(left, bottom - 15, list, 14)) ui.tip(ui.fit(hint, width - 15));
        ui.c.text(ui.fit(hint, list), left, bottom - 12, error == null ? Ui.LICHEN : Ui.BERRY, false);
        button(ui, left, bottom + 3, list, "Annuler", false, close);
        boolean valid = !busy && dirty && !compare && avatar.ready && (capeId == null || Wardrobe.capeError() == null
                && (capeId.isEmpty() || cape(capeId) != null));
        var viewedSkin = skin;
        String viewedCape = capeId;
        button(ui, split, bottom + 3, preview, Wardrobe.applying() ? "Envoi…" : "Appliquer à " + name,
                valid, valid ? () -> {
                    if (skin == viewedSkin && java.util.Objects.equals(capeId, viewedCape)) Wardrobe.apply(skin, capeId);
                } : null);
        ui.tooltip(width, height);
    }

    private boolean worn(Wardrobe.Skin candidate) {
        Wardrobe.Skin look = Wardrobe.look();
        return candidate.id.equals(Wardrobe.worn()) || look != null && candidate.slim == look.slim && candidate.texture.equals(look.texture);
    }

    private record Item(String key, String name, Wardrobe.Skin skin, Wardrobe.Cape cape) {}

    private void outfits(Ui ui, int x, int y, int w, int h, boolean busy) {
        String account = game.getUser().getProfileId().toString();
        var saved = GameControls.settings().outfits(account);
        String name = query.strip();
        int save = Math.min(75, w / 2);
        ui.area(x, y, w - save - 4, 17, () -> searching = true);
        ui.field(x, y, w - save - 4, query, "Nom", null);
        if (searching) ui.outline(x, y, w - save - 4, 18, Ui.LEAF);
        button(ui, x + w - save, y, save, "Garder", true,
                busy || name.isEmpty() ? null : () -> {
                    if (saved.containsKey(name)) { failure = "Nom déjà utilisé."; return; }
                    var item = skin;
                    if (item == null) for (var candidate : Wardrobe.skins()) if (worn(candidate)) { item = candidate; break; }
                    if (item == null) { failure = "Choisis un skin de la liste."; return; }
                    String id = capeId == null ? Wardrobe.cape() : capeId;
                    if (!available(id)) { failure = "Cape indisponible."; return; }
                    store(account, name, new ClientSettings.Outfit(item.id, id));
                });
        int visible = Math.max(1, (h - 22) / 20);
        row = Math.clamp(row, 0, Math.max(0, saved.size() - visible));
        if (saved.isEmpty()) ui.c.text(ui.fit("Aucune tenue enregistrée", w), x, y + 29, Ui.LICHEN, false);
        int index = -row;
        for (var entry : saved.entrySet()) {
            if (index >= visible) break;
            if (index >= 0) {
                int line = y + 22 + index * 20;
                String key = entry.getKey();
                button(ui, x, line, w - 24, key, key.equals(selectedOutfit), busy ? null : () -> {
                    var outfit = entry.getValue();
                    if (outfit == null || !available(outfit.cape())) { failure = "Cape indisponible."; return; }
                    for (var candidate : Wardrobe.skins()) if (candidate.id.equals(outfit.skin())) {
                        skin = worn(candidate) ? null : candidate;
                        capeId = Wardrobe.cape().equals(outfit.cape()) ? null : outfit.cape();
                        selectedOutfit = key;
                        failure = null;
                        avatar.face(capeId == null ? 0 : 180);
                        return;
                    }
                    failure = "Skin indisponible.";
                });
                button(ui, x + w - 21, line, 21, "×", false, busy ? null : () -> store(account, key, null));
                if (ui.over(x + w - 21, line, 21, 17)) ui.tip("Retirer de mes tenues");
            }
            index++;
        }
    }

    private boolean available(String id) {
        return id != null && Wardrobe.capeError() == null && (id.isEmpty() || cape(id) != null && cape(id).texture != null);
    }

    private void store(String account, String name, ClientSettings.Outfit outfit) {
        if (!account.equals(game.getUser().getProfileId().toString())) return;
        var copy = GameControls.settings().copy();
        if (outfit == null) copy.outfits(account).remove(name);
        else copy.outfits(account).put(name, outfit);
        try {
            GameControls.save(copy);
            selectedOutfit = outfit == null ? null : name;
            failure = null;
            query = "";
            if (outfit != null) row = copy.outfits(account).size();
        } catch (IOException e) {
            failure = "Enregistrement impossible.";
        }
    }

    private void grid(Ui ui, int x, int y, int w, int h, boolean busy) {
        String problem = tab == 1 ? Wardrobe.capeError() : Wardrobe.error();
        if (problem != null || !Wardrobe.loaded()) {
            ui.c.text(ui.fit(problem == null ? "Chargement…" : problem, w), x, y + 5, Ui.LICHEN, false);
            return;
        }
        var entries = new java.util.ArrayList<Item>();
        if (tab != 1) for (var item : Wardrobe.skins()) entries.add(new Item("s/" + item.id, item.name, item, null));
        if (tab == 1) entries.add(new Item("", "Aucune", null, null));
        if (tab != 0) for (var item : Wardrobe.capes()) entries.add(new Item("c/" + item.id, item.name, null, item));
        String filter = query.toLowerCase(Locale.ROOT);
        entries.removeIf(item -> !item.name.toLowerCase(Locale.ROOT).contains(filter) || tab == 2 && !favorite(item.key));
        if (entries.isEmpty()) {
            ui.c.text(ui.fit(tab == 2 ? "Aucun favori" : "Aucun résultat", w), x, y + 5, Ui.LICHEN, false);
            return;
        }
        int columns = Math.max(1, (w - 4) / 56), rows = Math.max(1, h / 88);
        int total = Math.ceilDiv(entries.size(), columns);
        row = Math.clamp(row, 0, Math.max(0, total - rows));
        int cw = (w - 3) / columns, ch = Math.min(h / rows, 102);
        for (int i = 0; i < columns * rows && i + row * columns < entries.size(); i++) {
            Item entry = entries.get(i + row * columns);
            tile(ui, entry, x + i % columns * cw, y + i / columns * ch, cw - 3, ch - 3, busy);
        }
        if (total > rows) {
            ui.c.fill(x + w - 2, y, x + w, y + h, Ui.ROOT);
            ui.c.fill(x + w - 2, y + row * h / total, x + w, y + (row + rows) * h / total, Ui.LEAF);
        }
    }

    private void tile(Ui ui, Item entry, int x, int y, int w, int h, boolean busy) {
        var outfit = entry.skin;
        var cloth = entry.cape;
        String id = cloth == null ? "" : cloth.id;
        boolean active = outfit != null ? worn(outfit) : Wardrobe.cape().equals(id);
        boolean selected = outfit != null ? outfit == skin : id.equals(capeId);
        Pixels pixels = outfit != null ? Pixels.skin(outfit.id, outfit.texture, outfit.slim)
                : cloth == null || cloth.texture == null ? null : Pixels.cape(id, cloth.texture);
        boolean unavailable = cloth != null && pixels == null || pixels != null && pixels.failed();
        boolean hover = ui.over(x, y, w, h);
        if (!busy && !unavailable && (pixels == null || pixels.ready())) ui.area(x, y, w, h, () -> {
            failure = selectedOutfit = null;
            if (outfit != null) skin = active ? null : outfit;
            else capeId = active ? null : id;
            avatar.face(outfit != null ? 0 : 180);
        });
        if (!entry.key.isEmpty()) ui.context(x, y, w, h, () -> favoriteToggle(entry.key));
        ui.panel(x, y, w, h, hover ? Ui.MOSS : Ui.SOIL);
        if (selected || active) ui.outline(x, y, w, h, selected ? Ui.LEAF_HI : Ui.ROOT);
        int mid = x + w / 2;
        if (pixels != null) {
            int scale = Math.max(1, Math.min(3, (h - 25) / pixels.height));
            CloverMenu.image(ui, pixels, mid - pixels.width * scale / 2, y + (h - 22 - pixels.height * scale) / 2, scale);
        } else ui.icon("x", mid - 4, y + h / 2 - 15, Ui.LICHEN, 1);
        if (favorite(entry.key)) ui.icon("heart", x + 4, y + 4, Ui.LEAF_HI, 1);
        String line = ui.fit(entry.name, w - 5);
        ui.c.text(line, mid - ui.c.width(line) / 2, y + h - 21, Ui.PAPER, false);
        String tag = unavailable ? "Indispo." : selected ? "Aperçu" : active ? "Porté" : hover ? "Essayer" : "";
        ui.c.text(tag, mid - ui.c.width(tag) / 2, y + h - 11, selected || active ? Ui.LEAF_HI : Ui.LICHEN, false);
        if (hover) ui.tip(ui.fit(unavailable ? "Texture indisponible" : entry.name, w * 3));
    }

    private String favoriteId(String key) { return game.getUser().getProfileId() + "/" + key; }
    private boolean favorite(String key) { return GameControls.settings().favorites.contains(favoriteId(key)); }

    private void favoriteToggle(String key) {
        var copy = GameControls.settings().copy();
        if (!copy.favorites.add(favoriteId(key))) copy.favorites.remove(favoriteId(key));
        try {
            GameControls.save(copy);
        } catch (IOException e) {
            failure = "Favoris non enregistrés.";
        }
    }

    boolean click(MouseButtonEvent event, boolean twice) {
        searching = false;
        if (event.isLeftMouse() && avatar.mouseClicked(event, twice)) return dragging = true;
        return (event.isLeftMouse() || event.isRightMouse()) && hits.click(event.x(), event.y(), event.isRightMouse());
    }

    boolean drag(MouseButtonEvent event, double dx, double dy) {
        return dragging && avatar.mouseDragged(event, dx, dy);
    }

    boolean release(MouseButtonEvent event) {
        compare = dragging = false;
        return avatar.mouseReleased(event);
    }

    boolean scroll(double amount) {
        row -= (int) Math.signum(amount);
        return true;
    }

    boolean type(int code) {
        if (!searching) return false;
        query = Panel.append(query, code);
        row = 0;
        return true;
    }

    boolean key(int key) {
        if (!searching) return false;
        if (key == InputConstants.KEY_BACKSPACE) query = Panel.backspace(query);
        if (key == InputConstants.KEY_RETURN || key == InputConstants.KEY_ESCAPE) searching = false;
        return true;
    }
}
