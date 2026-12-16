package fr.clovergames.client.ui;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.entity.player.PlayerEntity;

abstract class ClassicGame {
    static final Minecraft GAME = Minecraft.getMinecraft();
    static PlayerEntity player() { return GAME.playerEntity; }
    static void show(Screen screen) { GAME.openScreen(screen); }
}
