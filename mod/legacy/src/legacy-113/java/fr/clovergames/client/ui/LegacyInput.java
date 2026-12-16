package fr.clovergames.client.ui;

import static fr.clovergames.client.ui.HudSource.GAME;

public final class LegacyInput {
    private LegacyInput() {}

    public static void render() { LegacyApi.render(); }
    static boolean focused() { return true; }
    static boolean hidden() { return GAME.options.field_19987; }
    static void hide(boolean value) { GAME.options.field_19987 = value; }

    public static void tick() { PortableHud.tick(); }
}
