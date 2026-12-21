package fr.clovergames.client.ui;

import java.util.Arrays;

/** Une seule mesure pour le jeu, les zones déplaçables et les aperçus des deux éditeurs. */
final class HudRenderer {
    private static final int[] DEMO = {94, 98, 112, 104, 100, 92, 80, 68, 87, 99, 114, 110, 108, 104, 96, 93,
            96, 105, 121, 127, 116, 113, 120, 110, 93, 79, 84, 74, 81, 102, 117, 126, 118, 110, 117, 120};
    private final int[] samples = new int[DEMO.length];
    private int next;
    final Keystrokes keys = new Keystrokes();

    void reset() {
        keys.left.reset();
        keys.right.reset();
        Arrays.fill(samples, 0);
        next = 0;
    }

    void sample(int fps) {
        samples[next] = fps;
        next = (next + 1) % samples.length;
    }

    static final class Bounds {
        final int x, y, width, height;

        Bounds(int x, int y, int width, int height) {
            this.x = x;
            this.y = y;
            this.width = width;
            this.height = height;
        }

        boolean contains(double mx, double my) {
            return mx >= x && mx < x + width && my >= y && my < y + height;
        }
    }

    static void crosshair(HudCanvas c, int x, int y, ClientSettings.Layout layout) {
        int r = layout.radius, color = ClientSettings.COLORS[layout.tint];
        if (layout.crosshair == 0) {
            // Le jeu conserve son viseur natif. Seul l’aperçu en montre la forme classique.
            r = 7;
            color = 0xFFFFFFFF;
        }
        if (layout.crosshair == 1) {
            int d = r / 3;
            c.fill(x - d, y - d, x + d + 1, y + d + 1, color);
        } else {
            int gap = layout.crosshair == 3 ? 2 : 0;
            c.fill(x - r, y, x + 1 - gap, y + 1, color);
            c.fill(x + gap, y, x + r + 1, y + 1, color);
            c.fill(x, y - r, x + 1, y + 1 - gap, color);
            c.fill(x, y + gap, x + 1, y + r + 1, color);
        }
    }

    static String fit(HudCanvas c, String text, int limit) {
        if (text.length() <= 160 && c.width(text) <= limit) return text;
        int room = limit - c.width("…");
        int lo = 0, hi = Math.min(160, text.length());
        while (lo < hi) {
            int mid = (lo + hi + 1) / 2;
            if (c.width(text.substring(0, mid)) <= room) lo = mid;
            else hi = mid - 1;
        }
        if (lo > 0 && Character.isHighSurrogate(text.charAt(lo - 1))) lo--;
        return text.substring(0, lo) + "…";
    }

    Bounds draw(HudCanvas c, int width, int height, ClientSettings.Layout layout, Indicator id,
                String label, boolean selected, boolean example) {
        return draw(c, 0, 0, width, height, layout, id, label, selected, example, false);
    }

    void preview(HudCanvas c, int x, int y, int w, int h, ClientSettings.Layout layout, Indicator id) {
        draw(c, x, y, w, h, layout, id, id.example, false, true, true);
    }

    private Bounds draw(HudCanvas c, int left, int top, int width, int height, ClientSettings.Layout layout,
                        Indicator id, String label, boolean selected, boolean example, boolean center) {
        ClientSettings.Widget item = layout.get(id);
        boolean keyboard = id == Indicator.KEYS;
        int extra = id == Indicator.FPS && layout.graph ? samples.length + 4 : 0;
        int baseHeight = keyboard ? Keystrokes.height(layout.keyboard) : 16;
        float scale = item.scale / 100f;
        if (center) {
            int baseWidth = keyboard ? Keystrokes.WIDTH : c.width(label) + 10 + extra;
            scale = Math.min(scale, Math.min((width - 6f) / baseWidth, (height - 6f) / baseHeight));
        } else if (!keyboard) {
            label = fit(c, label, (int) ((width - 8) / scale) - 10 - extra);
        }
        int w = (int) Math.ceil((keyboard ? Keystrokes.WIDTH : c.width(label) + 10 + extra) * scale);
        int h = (int) Math.ceil(baseHeight * scale);
        int x = center ? left + (width - w) / 2 : item.position.x(width, w);
        int y = center ? top + (height - h) / 2 : item.position.y(height, h);
        if (selected) {
            int border = 0xFF92E1A6;
            c.fill(x - 1, y - 1, x + w + 1, y, border);
            c.fill(x - 1, y + h, x + w + 1, y + h + 1, border);
            c.fill(x - 1, y, x, y + h, border);
            c.fill(x + w, y, x + w + 1, y + h, border);
        }
        if (keyboard) {
            keys.draw(c, x, y, scale, item, layout.keyboard, example);
        } else {
            if (item.background > 0) c.fill(x, y, x + w, y + h, item.background * 255 / 100 << 24 | 0x14120F);
            c.scaled(label, x + Math.round(5 * scale), y + Math.round(4 * scale), ClientSettings.COLORS[item.color], scale, true);
            if (extra != 0) graph(c, x + Math.round((c.width(label) + 9) * scale), y, scale, example);
        }
        return new Bounds(x, y, w, h);
    }

    private void graph(HudCanvas c, int x, int y, float scale, boolean example) {
        int[] data = example ? DEMO : samples;
        int peak = 1, previous = 0;
        for (int value : data) peak = Math.max(peak, value);
        for (int i = 0; i < data.length; i++) {
            int value = data[((example ? 0 : next) + i) % data.length];
            if (value == 0) continue;
            int height = Math.max(1, value * 10 / peak);
            if (previous == 0) previous = height;
            int start = x + Math.round(i * scale);
            c.fill(start, y + Math.round((12 - Math.max(previous, height)) * scale),
                    Math.max(start + 1, x + Math.round((i + 1) * scale)), y + Math.round((14 - Math.min(previous, height)) * scale), 0xFF7FD197);
            previous = height;
        }
    }
}
