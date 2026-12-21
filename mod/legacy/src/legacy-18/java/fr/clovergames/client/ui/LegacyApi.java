package fr.clovergames.client.ui;

import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.client.network.PlayerListEntry;
import net.minecraft.client.util.Window;
import static fr.clovergames.client.ui.HudSource.GAME;

final class LegacyApi {
    static String keyName(net.minecraft.client.option.KeyBinding key) { return LegacyInput.keyName(key.getCode()); }
    static final boolean LATENCY = true;
    static PlayerEntity player() { return GAME.player; }
    static boolean reduced() { return GAME.options.reducedDebugInfo || GAME.player.getReducedDebugInfo(); }
    static String latency() {
        PlayerListEntry entry = GAME.getNetworkHandler().getPlayerListEntry(GAME.player.getUuid());
        return entry == null || entry.getLatency() < 0 ? null : entry.getLatency() + " ms";
    }
    static void text(String label, int x, int y, int color, boolean shadow) {
        if (shadow) GAME.textRenderer.drawWithShadow(label, x, y, color);
        else GAME.textRenderer.draw(label, x, y, color);
    }
    static void render() {
        Window window = new Window(GAME);
        PortableHud.render(LegacyCanvas.INSTANCE, window.getWidth(), window.getHeight());
    }
}
