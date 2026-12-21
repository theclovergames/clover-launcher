package fr.clovergames.client.ui;

import net.minecraft.client.Minecraft;

/** Commandes communes à l'essayage et à l'éditeur de jeu. */
final class Panel {
    private Panel() {}

    static boolean press(Ui ui, int x, int y, int w, Runnable action) {
        return action != null && ui.area(x, y, w, 17, () -> {
            Minecraft.getInstance().getSoundManager().play(UiSound.click());
            action.run();
        });
    }

    static void hudButton(Ui ui, int x, int y, int w, String text, boolean selected, Runnable action) {
        boolean hover = press(ui, x, y, w, action);
        HudStyle.button(ui.c, x, y, w, text, selected, hover, action != null);
        if (hover && ui.c.width(text) > w - 6) ui.tip(text);
    }

    static void button(Ui ui, int x, int y, int w, String text, boolean selected, Runnable action) {
        boolean hover = press(ui, x, y, w, action);
        int fill = selected ? 0xFF245338 : hover ? Ui.ROOT : Ui.BARK;
        ui.panel(x, y, w, 17, fill);
        if (selected || hover) ui.outline(x, y, w, 17, selected ? Ui.LEAF : Ui.LICHEN);
        String label = ui.fit(text, w - 6);
        if (!text.equals(label) && hover) ui.tip(text);
        ui.c.text(label, x + (w - ui.c.width(label)) / 2, y + 5,
                action == null ? Ui.LICHEN : selected ? Ui.LEAF_HI : Ui.PAPER, true);
    }

    static void search(Ui ui, int x, int y, int w, String query, boolean editing, Runnable focus) {
        ui.area(x, y, w, 16, focus);
        ui.sunken(x, y, w, 16);
        if (editing) ui.outline(x, y, w, 16, Ui.LEAF);
        ui.icon("search", x + 5, y + 4, Ui.LICHEN, 1);
        String label = editing ? query + "_" : query.isEmpty() ? "Rechercher" : query;
        ui.c.text(ui.fit(label, w - 22), x + 17, y + 4, editing || !query.isEmpty() ? Ui.PAPER : Ui.LICHEN, false);
    }

    static String append(String value, int code) {
        return !Character.isISOControl(code) && code != '§' && value.length() < 36
                ? value + Character.toString(code) : value;
    }

    static String backspace(String value) {
        return value.isEmpty() ? value : value.substring(0, value.offsetByCodePoints(value.length(), -1));
    }
}
