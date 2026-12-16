package fr.clovergames.client;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.loader.api.FabricLoader;

/** Les versions sans session Mojang moderne restent entièrement locales. */
public final class CloverClient implements ClientModInitializer {
    public static java.nio.file.Path configDir() { return FabricLoader.getInstance().getConfigDir(); }

    @Override public void onInitializeClient() {}
}
