package fr.clovergames.client.ui;

import net.minecraft.client.Minecraft;

/** Identifiants du monde et libellés selon les registres de cette génération. */
final class WorldApi {
    private WorldApi() {}

    static String dimension(Minecraft game) {
        return game.level.dimension().location().toString();
    }

    static String biome(Minecraft game) {
        net.minecraft.resources.ResourceLocation id = game.level.registryAccess()
                .registryOrThrow(net.minecraft.core.Registry.BIOME_REGISTRY).getKey(game.level.getBiome(game.player.blockPosition()));
        return id == null ? null : id.getPath().replace('_', ' ');
    }

    static boolean firstPerson(Minecraft game) {
        return game.options.getCameraType().isFirstPerson();
    }
}
