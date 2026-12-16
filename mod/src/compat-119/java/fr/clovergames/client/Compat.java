package fr.clovergames.client;

import com.mojang.authlib.GameProfile;
import com.mojang.authlib.exceptions.AuthenticationException;
import java.util.Collection;
import java.util.UUID;
import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.ResourceLocation;

/** Minecraft 1.19 à 1.20.1 : police par `ResourceLocation`, `joinServer` par profil (authlib 3 et 4). */
public final class Compat {
    /**
     * `\uE000` : le trèfle ; `\uE001` : l'espace de 2 px qui le sépare du nom (police `cloverclient:badge`).
     * Sans cette police (pas de Fabric API), le caractère ☘ en vert, comme en 1.14.
     */
    private static final Component ICON = !CloverClient.RESOURCES ? Component.literal("\u2618 ").withStyle(ChatFormatting.DARK_GREEN) : Component.literal("\uE000\uE001").withStyle(Style.EMPTY.withFont(ResourceLocation.tryParse(CloverClient.MOD_ID + ":badge")).withColor(ChatFormatting.WHITE));

    private Compat() {}

    public static Component withBadge(Component name) {
        return Component.empty().append(ICON).append(name);
    }

    public static UUID profileId(GameProfile profile) {
        return profile.getId();
    }

    static UUID userId(Minecraft minecraft) {
        return minecraft.getUser().getGameProfile().getId();
    }

    static Object fetchProfile(Minecraft minecraft, UUID uuid) {
        return null; // Pas de profil séparé de l'utilisateur avant la 1.20.2.
    }

    static void joinServer(Minecraft minecraft, String serverId) throws AuthenticationException {
        minecraft.getMinecraftSessionService().joinServer(minecraft.getUser().getGameProfile(), minecraft.getUser().getAccessToken(), serverId);
    }

    static Collection<UUID> onlinePlayers(ClientPacketListener connection) {
        return connection.getOnlinePlayerIds();
    }

    public static Component text(String text) {
        return Component.literal(text);
    }

    /** Entrée de serveur pour rejoindre `address`, jamais enregistrée. */
    public static ServerData serverData(String name, String address) {
        return new ServerData(name, address, false);
    }

    /** Modèle 3D du joueur connecté : le jeu n'a pas de widget pour ça avant Minecraft 1.20.2. */
    public static AbstractWidget avatar(Minecraft minecraft, int width, int height) {
        return null;
    }
}
