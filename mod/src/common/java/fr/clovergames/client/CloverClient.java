package fr.clovergames.client;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.MixinEnvironment;

/** Mod caché du Clover Launcher : la présence démarre avec le jeu, les mixins ajoutent l'icône. */
public final class CloverClient implements ClientModInitializer {
    public static final String MOD_ID = "cloverclient";
    /**
     * Chargeur de ressources de Fabric API (embarqué dans ce JAR, `v1` depuis la 1.21.10) : sans
     * lui, la police du trèfle (`cloverclient:badge`) n'existe pas et le trèfle passe par le
     * caractère ☘. Filet de sécurité si le module embarqué n'a pas pu se charger.
     */
    public static final boolean RESOURCES = FabricLoader.getInstance().isModLoaded("fabric-resource-loader-v0")
            || FabricLoader.getInstance().isModLoaded("fabric-resource-loader-v1");

    public static java.nio.file.Path configDir() { return FabricLoader.getInstance().getConfigDir(); }
    static java.nio.file.Path gameDir() { return FabricLoader.getInstance().getGameDir(); }
    static String version() {
        return FabricLoader.getInstance().getModContainer("minecraft").get().getMetadata().getVersion().getFriendlyString();
    }

    @Override
    public void onInitializeClient() {
        Presence.start(new ModernGame());
        if (Boolean.getBoolean("cloverclient.selftest")) selfTest();
    }

    /** Développement (`gradlew :<version>:runClient`) : l'API de cette version répond-elle ? */
    private static void selfTest() {
        try {
            Class.forName("fr.clovergames.client.Compat");
            System.out.println("[cloverclient] selftest ok, joueur " + Compat.userId(Minecraft.getInstance()));
        } catch (Throwable e) {
            System.out.println("[cloverclient] selftest en échec : " + e);
        }
        // Les écrans visés ne se chargent qu'à leur ouverture : l'audit applique tous les mixins tout de suite.
        Minecraft.getInstance().execute(() -> {
            try {
                MixinEnvironment.getCurrentEnvironment().audit();
                System.out.println("[cloverclient] selftest mixins ok");
            } catch (Throwable e) {
                System.out.println("[cloverclient] selftest mixins en échec : " + e);
            }
        });
    }
}
