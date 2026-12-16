package fr.clovergames.client;

import java.nio.file.Path;
import net.minecraft.client.Minecraft;

/** Point d'entrée des distributions FML utilisant les noms Mojang en jeu. */
@net.neoforged.fml.common.Mod(value = "cloverclient", dist = net.neoforged.api.distmarker.Dist.CLIENT)
@net.minecraftforge.fml.common.Mod("cloverclient")
public final class CloverClient {
    public static final String MOD_ID = "cloverclient";
    public static final boolean RESOURCES = true;

    public CloverClient() {
        Presence.start(new ModernGame());
    }

    static Path gameDir() { return Minecraft.getInstance().gameDirectory.toPath(); }
    public static Path configDir() { return gameDir().resolve("config"); }
    static String version() { return System.getProperty("cloverclient.minecraft", Minecraft.getInstance().getLaunchedVersion()); }
}
