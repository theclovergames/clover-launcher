package fr.clovergames.client.ui;

import static fr.clovergames.client.ui.HudSource.GAME;

final class LegacyApi {
    static void render() { HudSource.render(); }
    static void text(String label, int x, int y, int color, boolean shadow) {
        GAME.textRenderer.draw(label, x, y, color, shadow);
    }
}
