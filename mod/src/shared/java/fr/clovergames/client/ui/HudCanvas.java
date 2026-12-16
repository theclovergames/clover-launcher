package fr.clovergames.client.ui;

/** Primitives communes aux interfaces de jeu, y compris les versions Legacy. */
public interface HudCanvas {
    void fill(int x0, int y0, int x1, int y1, int argb);
    void text(String label, int x, int y, int argb, boolean shadow);
    int width(String label);

    default void scaled(String label, int x, int y, int color, float scale) {
        text(label, x, y, color, true);
    }
}
