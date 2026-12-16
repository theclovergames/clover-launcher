package fr.clovergames.client.ui;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;

/** Accès à l'écran, au HUD natif et aux informations de débogage. */
final class SessionApi {
    private SessionApi() {}

    static Screen screen(Minecraft game) { return game.gui.screen(); }
    static void show(Minecraft game, Screen screen) { game.gui.setScreen(screen); }
    static boolean debug(Minecraft game) { return game.getDebugOverlay().showDebugScreen(); }
    static boolean hidden(Minecraft game) { return game.gui.hud.isHidden(); }
    static void hide(Minecraft game, boolean hidden) { if (hidden(game) != hidden) game.gui.hud.toggle(); }
}
