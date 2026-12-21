package fr.clovergames.client.ui;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import javax.imageio.ImageIO;

/** Palette et contrôles du menu HUD partagés avec les anciennes versions. */
final class HudStyle {
    static final int PAPER = 0xFFF1ECE2, MUTED = 0xFFDBD4C7, GOLD = 0xFFFFD457;
    static final int NIGHT = 0x1C0A0907, PANEL = 0xAD14120F, INSET = 0x51100E0B;
    static final int EDGE = 0x35F1ECE2, SLOT = 0x10FFFFFF, HOVER = 0x26FFFFFF;
    static final int INK = 0xFF14120F;
    private static final int SIDE = 24;
    private static final int[] ICON = icon();

    private HudStyle() {}

    // Le même PNG est embarqué sur toutes les versions, même sans gestionnaire de ressources Fabric.
    private static int[] icon() {
        int[] pixels = new int[SIDE * SIDE];
        try (InputStream stream = HudStyle.class.getResourceAsStream("/assets/cloverclient/icon.png")) {
            if (stream == null) return pixels;
            BufferedImage image = ImageIO.read(stream);
            if (image == null) return pixels;
            for (int i = 0; i < pixels.length; i++) {
                pixels[i] = image.getRGB((i % SIDE * 2 + 1) * image.getWidth() / (2 * SIDE),
                        (i / SIDE * 2 + 1) * image.getHeight() / (2 * SIDE));
            }
        } catch (IOException e) {
            System.err.println("[cloverclient] Icône du client illisible.");
        }
        return pixels;
    }

    static void logo(HudCanvas c, int x, int y) {
        for (int i = 0; i < ICON.length; i++) {
            int color = ICON[i];
            if (color >>> 24 == 0) continue;
            int start = i % SIDE, row = i / SIDE;
            while (i % SIDE < SIDE - 1 && ICON[i + 1] == color) i++;
            c.fill(x + start, y + row, x + i % SIDE + 1, y + row + 1, color);
        }
    }

    static void frame(HudCanvas c, int x, int y, int w, int h) {
        c.surface(x, y, w, h, PANEL, 0x49F1ECE2);
    }

    static void button(HudCanvas c, int x, int y, int w, String text, boolean selected, boolean hover, boolean enabled) {
        face(c, x, y, w, selected, hover, enabled);
        String label = HudRenderer.fit(c, text, w - 6);
        int color = !enabled ? 0xFFA8A49C : selected ? INK : PAPER;
        c.text(label, x + (w - c.width(label)) / 2, y + 5, color, !selected);
    }

    static void face(HudCanvas c, int x, int y, int w, boolean selected, boolean hover, boolean enabled) {
        int face = !enabled ? SLOT : selected ? (hover ? 0xFFFFFFFF : 0xEDECECEC) : hover ? 0x40FFFFFF : 0x20FFFFFF;
        c.surface(x, y, w, 17, face, hover ? 0x88FFFFFF : EDGE);
    }

    static void toggle(HudCanvas c, int x, int y, boolean on, boolean hover) {
        int track = on ? 0xEE52A96C : hover ? 0x60FFFFFF : 0x34FFFFFF;
        c.surface(x, y, 20, 10, track, hover ? 0x99FFFFFF : EDGE);
        c.surface(x + (on ? 11 : 1), y + 1, 8, 8, 0xFFFAF8F3, 0);
    }

    static void tab(HudCanvas c, int x, int y, int w, String text, boolean selected, boolean hover, int iconSpace) {
        if (hover) c.surface(x + 1, y, w - 2, 17, HOVER, 0);
        c.text(text, x + iconSpace + (w - c.width(text) - iconSpace) / 2, y + 5, selected || hover ? PAPER : MUTED, true);
        if (selected) c.fill(x + 4, y + 17, x + w - 4, y + 19, PAPER);
    }

    static void preview(HudCanvas c, HudRenderer renderer, int x, int y, int w, int h, ClientSettings.Layout layout, Indicator id) {
        backdrop(c, x, y, w, h);
        renderer.preview(c, x, y, w, h, layout, id);
    }

    static void backdrop(HudCanvas c, int x, int y, int w, int h) {
        c.fill(x, y, x + w, y + h, INSET);
        c.fill(x + 1, y + 1, x + w - 1, y + h - 1, SLOT);
        for (int row = 1; row < h - 1; row += 12) {
            for (int col = 1 + (row / 12 % 2) * 12; col < w - 1; col += 24) {
                c.fill(x + col, y + row, x + Math.min(w - 1, col + 12), y + Math.min(h - 1, row + 12), EDGE);
            }
        }
    }
}
