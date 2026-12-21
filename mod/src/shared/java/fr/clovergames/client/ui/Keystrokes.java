package fr.clovergames.client.ui;

import java.util.Locale;

final class Keystrokes {
    static final String[] MODES = {"Auto", "ZQSD", "WASD", "Souris seule"};
    static final int MOUSE_ONLY = 3;
    static final int WIDTH = 88;
    private static final String[][] NAMES = {{}, {"Z", "Q", "S", "D"}, {"W", "A", "S", "D"}};
    private final String[] names = {"Z", "Q", "S", "D", "Espace"};
    private final boolean[] pressed = new boolean[5];
    final Clicks left = new Clicks(), right = new Clicks();

    void bind(String up, String left, String down, String right, String jump) {
        names[0] = keyName(up);
        names[1] = keyName(left);
        names[2] = keyName(down);
        names[3] = keyName(right);
        names[4] = "space".equalsIgnoreCase(jump) || "espace".equalsIgnoreCase(jump) ? "Espace" : keyName(jump);
    }

    private static String keyName(String name) {
        if (name == null || name.trim().isEmpty()) return "?";
        return name.length() == 1 ? name.toUpperCase(Locale.ROOT) : name;
    }

    void update(boolean up, boolean left, boolean down, boolean right, boolean jump) {
        pressed[0] = up;
        pressed[1] = left;
        pressed[2] = down;
        pressed[3] = right;
        pressed[4] = jump;
    }

    static int height(int mode) { return mode == MOUSE_ONLY ? 24 : 80; }

    void draw(HudCanvas c, int x, int y, float scale, ClientSettings.Widget item, int mode, boolean example) {
        if (mode != MOUSE_ONLY) {
            for (int i = 0; i < 4; i++) {
                int col = i == 0 ? 1 : i - 1;
                String name = mode == 0 ? names[i] : NAMES[mode][i];
                tile(c, x + Math.round(col * 30 * scale), y + (i == 0 ? 0 : Math.round(20 * scale)),
                        28, 18, scale, item, name, null, example ? i == 0 || i == 3 : pressed[i]);
            }
            tile(c, x, y + Math.round(66 * scale), WIDTH, 14, scale, item, mode == 0 ? names[4] : "Espace", null, !example && pressed[4]);
            y += Math.round(40 * scale);
        }
        long now = System.nanoTime() / 1_000_000;
        tile(c, x, y, 43, 24, scale, item, "Gauche", (example ? 7 : left.count(now)) + " CPS", example || left.active(now));
        tile(c, x + Math.round(45 * scale), y, 43, 24, scale, item, "Droit", (example ? 2 : right.count(now)) + " CPS", !example && right.active(now));
    }

    private static void tile(HudCanvas c, int x, int y, int w, int h, float scale, ClientSettings.Widget item,
                             String name, String cps, boolean active) {
        int width = Math.round(w * scale), height = Math.round(h * scale);
        int color = ClientSettings.COLORS[item.color];
        if (active || item.background > 0) {
            c.fill(x, y, x + width, y + height, active ? color : item.background * 255 / 100 << 24 | 0x14120F);
            c.fill(x, y + height - 1, x + width, y + height, active ? 0x75000000 : 0x55FFFFFF);
        }
        if (c.width(name) > w - 4) name = HudRenderer.fit(c, name, w - 4);
        int ink = active ? 0xFF211E18 : color;
        int ty = cps == null ? (h - 8) / 2 : 3;
        c.scaled(name, x + Math.round((w - c.width(name)) * scale / 2), y + Math.round(ty * scale), ink, scale, !active);
        if (cps != null) c.scaled(cps, x + Math.round((w - c.width(cps)) * scale / 2), y + Math.round(14 * scale), ink, scale, !active);
    }
}
