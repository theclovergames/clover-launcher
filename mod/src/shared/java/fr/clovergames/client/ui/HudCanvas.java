package fr.clovergames.client.ui;

/** Primitives communes aux interfaces de jeu, y compris les versions Legacy. */
public interface HudCanvas {
    void fill(int x0, int y0, int x1, int y1, int argb);
    void text(String label, int x, int y, int argb, boolean shadow);
    int width(String label);

    /** Un seul fond translucide. Les anciens clients dessinent le contour en pixels. */
    default void surface(int x, int y, int w, int h, int color, int edge) {
        fill(x + 2, y, x + w - 2, y + h, color);
        fill(x + 1, y + 1, x + 2, y + h - 1, color);
        fill(x + w - 2, y + 1, x + w - 1, y + h - 1, color);
        fill(x, y + 2, x + 1, y + h - 2, color);
        fill(x + w - 1, y + 2, x + w, y + h - 2, color);
        if (edge == 0) return;
        fill(x + 2, y, x + w - 2, y + 1, edge);
        fill(x + 2, y + h - 1, x + w - 2, y + h, edge);
        fill(x, y + 2, x + 1, y + h - 2, edge);
        fill(x + w - 1, y + 2, x + w, y + h - 2, edge);
    }

    default void scaled(String label, int x, int y, int color, float scale, boolean shadow) {
        text(label, x, y, color, shadow);
    }
}
