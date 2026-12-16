package fr.clovergames.client.ui;

import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.input.MouseButtonEvent;
import static fr.clovergames.client.ui.Panel.button;

/** Manipule les mêmes dimensions et ancrages que le HUD en jeu. */
final class HudEditor {
    private final ClientSettings draft;
    private final java.util.EnumMap<Indicator, GameControls.Bounds> boxes = new java.util.EnumMap<>(Indicator.class);
    private Indicator current;
    private boolean dragging, hidden;
    private int grabX, grabY;

    HudEditor(ClientSettings draft) { this.draft = draft; }

    void select(Indicator id) {
        current = id == null ? Indicator.FPS : id;
        if (id == null) for (Indicator candidate : Indicator.ALL) {
            if (draft.widget(candidate).enabled) { current = candidate; break; }
        }
        dragging = hidden = false;
    }

    private ClientSettings.Widget selected() { return draft.widget(current); }
    private GameControls.Bounds bounds() { return boxes.get(current); }

    private void cycle(int step) {
        current = Indicator.ALL[Math.floorMod(current.ordinal() + step, Indicator.ALL.length)];
    }

    void render(GuiGraphicsExtractor graphics, Ui ui, Runnable back, Runnable save) {
        Minecraft game = Minecraft.getInstance();
        int w = graphics.guiWidth(), h = graphics.guiHeight();
        ui.c.fill(0, 0, w, h, 0x4014120F);
        if (dragging) {
            for (int x = 0; x < w; x += 8) ui.c.fill(x, h / 2, x + 3, h / 2 + 1, Ui.LEAF_HI);
            for (int y = 0; y < h; y += 8) ui.c.fill(w / 2, y, w / 2 + 1, y + 3, Ui.LEAF_HI);
        }
        boxes.clear();
        for (Indicator id : Indicator.ALL) {
            if (!draft.widget(id).enabled) continue;
            String label = game.player != null && HudData.visible(id, game, draft) ? GameControls.DATA.labels.get(id) : null;
            boxes.put(id, GameControls.draw(graphics, id, draft.widget(id), label == null ? id.example : label, id == current));
        }
        if (dragging || hidden) return;
        graphics.nextStratum();
        int x = (w - 302) / 2, y = h - 53;
        ui.panel(x - 4, y - 5, 310, 54, Ui.HUMUS);
        button(ui, x, y, 19, "<", false, () -> cycle(-1));
        button(ui, x + 21, y, 116, current.label, selected().enabled, () -> selected().enabled = !selected().enabled);
        button(ui, x + 139, y, 19, ">", false, () -> cycle(1));
        button(ui, x + 162, y, 66, "Retour", false, back);
        button(ui, x + 231, y, 71, "Enregistrer", true, save);
        ui.c.text(selected().enabled ? "Taille " + selected().scale + "%" : "Masqué", x + 2, y + 24, Ui.PAPER, true);
        button(ui, x + 74, y + 19, 84, selected().locked ? "Déverrouiller" : "Verrouiller",
                selected().locked, selected().enabled ? () -> selected().locked = !selected().locked : null);
        button(ui, x + 162, y + 19, 140, "Réinitialiser le HUD", false, () -> {
            draft.profiles.put(draft.active, new ClientSettings.Layout(draft.active));
        });
        String hint = game.level == null || game.showOnlyReducedInfo()
                ? "XYZ simulés · Glisser · Molette · Tab pour masquer" : "Glisser ou flèches · Molette · Tab pour masquer";
        ui.c.text(ui.fit(hint, 298), x + 2, y + 38, Ui.LICHEN, false);
    }

    boolean press(MouseButtonEvent event) {
        Indicator hit = null;
        for (var entry : boxes.entrySet()) if (entry.getValue().contains(event.x(), event.y())) hit = entry.getKey();
        if (hit == null) return false;
        current = hit;
        grabX = (int) event.x() - bounds().x();
        grabY = (int) event.y() - bounds().y();
        dragging = !selected().locked;
        return true;
    }

    boolean drag(MouseButtonEvent event, int w, int h) {
        if (!dragging || bounds() == null) return false;
        int x = (int) event.x() - grabX, y = (int) event.y() - grabY;
        int dx = (w - bounds().width()) / 2, dy = (h - bounds().height()) / 2;
        if (Math.abs(x - dx) <= 3) x = dx;
        if (Math.abs(y - dy) <= 3) y = dy;
        for (var other : boxes.values()) {
            if (other == bounds()) continue;
            if (Math.abs(x - other.x()) <= 3) x = other.x();
            if (Math.abs(y - other.y()) <= 3) y = other.y();
        }
        selected().position.place(x, y, w, h, bounds().width(), bounds().height());
        return true;
    }

    void release() { dragging = false; }

    void scale(double delta) {
        if (selected().enabled && !selected().locked) selected().scale = Math.clamp(selected().scale + 5 * (int) Math.signum(delta), 75, 200);
    }

    boolean key(int key, int w, int h) {
        if (key == InputConstants.KEY_TAB) {
            hidden = !hidden;
            return true;
        }
        if (bounds() == null || selected().locked) return false;
        int dx = key == InputConstants.KEY_LEFT ? -1 : key == InputConstants.KEY_RIGHT ? 1 : 0;
        int dy = key == InputConstants.KEY_UP ? -1 : key == InputConstants.KEY_DOWN ? 1 : 0;
        if (dx == 0 && dy == 0) return false;
        selected().position.place(bounds().x() + dx, bounds().y() + dy, w, h, bounds().width(), bounds().height());
        return true;
    }
}
