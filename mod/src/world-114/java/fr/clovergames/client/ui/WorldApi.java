package fr.clovergames.client.ui;

import net.minecraft.client.Minecraft;

/** Identifiants du monde et libellés selon les registres de cette génération. */
final class WorldApi {
    private WorldApi() {}

    static String dimension(Minecraft game) {
        int id = game.level.dimension.getType().getId();
        return id == 0 ? "minecraft:overworld" : id == -1 ? "minecraft:the_nether" : id == 1 ? "minecraft:the_end" : null;
    }

    static String biome(Minecraft game) {
        return game.level.getBiome(game.player.getCommandSenderBlockPosition()).getName().getString();
    }

    static boolean firstPerson(Minecraft game) {
        return game.options.thirdPersonView == 0;
    }
}
