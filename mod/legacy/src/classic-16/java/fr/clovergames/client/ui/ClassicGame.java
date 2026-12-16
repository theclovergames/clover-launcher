package fr.clovergames.client.ui;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.entity.player.PlayerEntity;

abstract class ClassicGame {
    static final MinecraftClient GAME = MinecraftClient.getInstance();
    static PlayerEntity player() { return GAME.field_3805; }
    static void show(Screen screen) { GAME.setScreen(screen); }
}
