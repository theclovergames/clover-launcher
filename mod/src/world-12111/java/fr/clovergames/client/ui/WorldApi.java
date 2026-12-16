package fr.clovergames.client.ui;

import net.minecraft.client.Minecraft;

/** Identifiants du monde et libellés selon les registres de cette génération. */
final class WorldApi {
    private WorldApi() {}

    static String dimension(Minecraft game) {
        return game.level.dimension().identifier().toString();
    }

    static String biome(Minecraft game) {
        return game.level.getBiome(game.player.blockPosition()).unwrapKey()
                .map(key -> key.identifier().getPath().replace('_', ' ')).orElse(null);
    }

    static boolean firstPerson(Minecraft game) {
        return game.options.getCameraType().isFirstPerson();
    }
}
