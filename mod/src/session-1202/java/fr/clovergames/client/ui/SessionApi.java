package fr.clovergames.client.ui;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;

/** Accès à l'écran, au HUD natif et aux informations de débogage. */
final class SessionApi {
    private SessionApi() {}

    static Screen screen(Minecraft game) { return game.screen; }
    static void show(Minecraft game, Screen screen) { game.setScreen(screen); }
    static boolean debug(Minecraft game) { return game.getDebugOverlay().showDebugScreen(); }
    static boolean hidden(Minecraft game) { return game.options.hideGui; }
    static void hide(Minecraft game, boolean hidden) { game.options.hideGui = hidden; }
}
