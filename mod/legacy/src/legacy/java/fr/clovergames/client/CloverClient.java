package fr.clovergames.client;

import net.fabricmc.api.ClientModInitializer;

/** Client Legacy Fabric. Le HUD et le zoom fonctionnent même sans connexion au site. */
public final class CloverClient implements ClientModInitializer {
    public static java.nio.file.Path configDir() { return net.fabricmc.loader.api.FabricLoader.getInstance().getConfigDir(); }

    @Override
    public void onInitializeClient() {
        Presence.start(new LegacyGame());
        if (Boolean.getBoolean("cloverclient.selftest")) {
            try {
                Class.forName("fr.clovergames.client.DevTest").getDeclaredMethod("start").invoke(null);
            } catch (ReflectiveOperationException e) {
                // JAR publié : pas de test.
            }
        }
    }
}
