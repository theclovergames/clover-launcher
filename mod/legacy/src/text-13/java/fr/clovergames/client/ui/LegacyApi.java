package fr.clovergames.client.ui;

import static fr.clovergames.client.ui.HudSource.GAME;

final class LegacyApi {
    static void render() { HudSource.render(); }
    static void text(String label, int x, int y, int color, boolean shadow) {
        if (shadow) GAME.textRenderer.method_956(label, x, y, color);
        else GAME.textRenderer.method_964(label, x, y, color);
    }
}
