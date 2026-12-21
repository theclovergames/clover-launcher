package fr.clovergames.client.ui;

import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.input.MouseButtonEvent;
import static fr.clovergames.client.ui.Panel.hudButton;

/** Manipule les mêmes dimensions et ancrages que le HUD en jeu. */
final class HudEditor {
    private final ClientSettings draft;
    private final java.util.EnumMap<Indicator, HudRenderer.Bounds> boxes = new java.util.EnumMap<>(Indicator.class);
    private Indicator current;
    private HudPresets presets;
    private boolean dragging, hidden;
    private int grabX, grabY;

    HudEditor(ClientSettings draft) { this.draft = draft; }

    void select(Indicator id) {
        presets = new HudPresets(draft);
        current = id == null ? Indicator.FPS : id;
        if (id == null) for (Indicator candidate : Indicator.ALL) {
            if (draft.widget(candidate).enabled) { current = candidate; break; }
        }
        dragging = hidden = false;
    }

    private ClientSettings.Widget selected() { return draft.widget(current); }
    private HudRenderer.Bounds bounds() { return boxes.get(current); }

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
        Canvas hud = CloverScreen.canvas(graphics, game.font);
        for (Indicator id : Indicator.ALL) {
            if (!draft.widget(id).enabled) continue;
            String label = game.player != null && HudData.visible(id, game, draft) ? GameControls.DATA.labels.get(id) : null;
            boxes.put(id, GameControls.HUD.draw(hud, w, h, draft.layout(), id, label == null ? id.example : label,
                    id == current, label == null || id == Indicator.KEYS || id == Indicator.FPS));
        }
        if (dragging || hidden) return;
        graphics.nextStratum();
        int x = (w - 302) / 2, y = h - 55;
        int extra = draft.active == Profile.PHOTO ? 0 : 21;
        HudStyle.frame(ui.c, x - 5, y - 5 - extra, 312, 57 + extra);
        if (extra != 0) {
            ui.c.text("Préréglages", x + 2, y - 16, HudStyle.GOLD, true);
            int px = x + 67;
            for (var preset : HudPresets.ALL) {
                hudButton(ui, px, y - 21, preset.width, preset.label, presets.active == preset, () -> {
                    presets.apply(preset);
                    current = preset == HudPresets.Preset.SURVIVAL ? Indicator.XYZ : Indicator.KEYS;
                });
                px += preset.width + 3;
            }
            hudButton(ui, px, y - 21, 64, "Annuler", false, presets.active == null ? null : presets::undo);
        }
        hudButton(ui, x, y, 19, "<", false, () -> cycle(-1));
        hudButton(ui, x + 21, y, 116, current.label, selected().enabled, () -> selected().enabled = !selected().enabled);
        hudButton(ui, x + 139, y, 19, ">", false, () -> cycle(1));
        hudButton(ui, x + 162, y, 62, "Retour", false, back);
        hudButton(ui, x + 227, y, 75, "Enregistrer", true, save);
        ui.c.text(selected().enabled ? "Taille " + selected().scale + "%" : "Masqué", x + 2, y + 24, HudStyle.PAPER, true);
        hudButton(ui, x + 74, y + 19, 84, selected().locked ? "Déverrouiller" : "Verrouiller",
                selected().locked, selected().enabled ? () -> selected().locked = !selected().locked : null);
        hudButton(ui, x + 162, y + 19, 140, "Réinitialiser le HUD", false, () -> {
            draft.profiles.put(draft.active, new ClientSettings.Layout(draft.active));
            select(null);
        });
        String hint = game.level == null || game.showOnlyReducedInfo()
                ? "XYZ simulés · Glisser · Molette · Tab pour masquer" : "Glisser ou flèches · Molette · Tab pour masquer";
        ui.c.text(ui.fit(hint, 298), x + 2, y + 39, HudStyle.MUTED, false);
        ui.tooltip(w, h);
    }

    boolean press(MouseButtonEvent event) {
        Indicator hit = null;
        for (var entry : boxes.entrySet()) if (entry.getValue().contains(event.x(), event.y())) hit = entry.getKey();
        if (hit == null) return false;
        current = hit;
        grabX = (int) event.x() - bounds().x;
        grabY = (int) event.y() - bounds().y;
        dragging = !selected().locked;
        return true;
    }

    boolean drag(MouseButtonEvent event, int w, int h) {
        if (!dragging || bounds() == null) return false;
        int x = (int) event.x() - grabX, y = (int) event.y() - grabY;
        int dx = (w - bounds().width) / 2, dy = (h - bounds().height) / 2;
        if (Math.abs(x - dx) <= 3) x = dx;
        if (Math.abs(y - dy) <= 3) y = dy;
        for (var other : boxes.values()) {
            if (other == bounds()) continue;
            if (Math.abs(x - other.x) <= 3) x = other.x;
            if (Math.abs(y - other.y) <= 3) y = other.y;
        }
        selected().position.place(x, y, w, h, bounds().width, bounds().height);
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
        selected().position.place(bounds().x + dx, bounds().y + dy, w, h, bounds().width, bounds().height);
        return true;
    }
}
