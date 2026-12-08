package fr.clovergames.client;

import net.fabricmc.api.ClientModInitializer;

/** Mod caché du Clover Launcher pour Legacy Fabric (avant la 1.14) : présence et trèfle. */
public final class CloverClient implements ClientModInitializer {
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
