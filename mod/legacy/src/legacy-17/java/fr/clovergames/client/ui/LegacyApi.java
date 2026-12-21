package fr.clovergames.client.ui;

import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.client.util.Window;
import static fr.clovergames.client.ui.HudSource.GAME;

final class LegacyApi {
    static String keyName(net.minecraft.client.option.KeyBinding key) { return LegacyInput.keyName(key.getCode()); }
    static final boolean LATENCY = false;
    static PlayerEntity player() { return GAME.field_3805; }
    static boolean reduced() { return false; }
    static String latency() {
        return null;
    }
    static void text(String label, int x, int y, int color, boolean shadow) {
        GAME.textRenderer.draw(label, x, y, color, shadow);
    }
    static void render() {
        Window window = new Window(GAME, GAME.width, GAME.height);
        PortableHud.render(LegacyCanvas.INSTANCE, window.getWidth(), window.getHeight());
    }
}
