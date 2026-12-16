package fr.clovergames.client.ui;

/** Ce que l'interface Clover dessine, quelle que soit l'API de rendu de la version (`CloverScreen`). */
public interface Canvas extends HudCanvas {
    /** Rectangle de (x0, y0) inclus à (x1, y1) exclu, couleur ARGB. */
    void fill(int x0, int y0, int x1, int y1, int argb);

    /** Texte en police du jeu, haut gauche en (x, y) ; accepte les codes `§l`. */
    void text(String text, int x, int y, int argb, boolean shadow);

    int width(String text);

    /** Dessine `draw` au-dessus de tout ce qui précède (fenêtres), texte compris. */
    default void above(Runnable draw) {
        draw.run();
    }

    /** Capture prête `pixels`, envoyée en texture au premier dessin, étirée sur `w` × `h` en (x, y). */
    void image(Pixels pixels, int x, int y, int w, int h);
}
