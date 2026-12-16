package fr.clovergames.client;

import com.mojang.authlib.GameProfile;
import com.mojang.authlib.exceptions.AuthenticationException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.PlayerSkinWidget;
import net.minecraft.client.model.Model;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.ResourceLocation;

/** Minecraft 1.21.9 et 1.21.10 : `ResourceLocation`, polices par `FontDescription`, services de Mojang par `services()`. */
public final class Compat {
    /**
     * `\uE000` : le trèfle ; `\uE001` : l'espace de 2 px qui le sépare du nom (police `cloverclient:badge`).
     * Sans cette police (pas de Fabric API), le caractère ☘ en vert, comme en 1.14.
     */
    private static final Component ICON = !CloverClient.RESOURCES ? Component.literal("\u2618 ").withStyle(ChatFormatting.DARK_GREEN) : Component.literal("\uE000\uE001").withStyle(Style.EMPTY.withFont(new FontDescription.Resource(ResourceLocation.fromNamespaceAndPath(CloverClient.MOD_ID, "badge"))).withColor(ChatFormatting.WHITE));

    private Compat() {}

    public static Component withBadge(Component name) {
        return Component.empty().append(ICON).append(name);
    }

    public static UUID profileId(GameProfile profile) {
        return profile.id();
    }

    static UUID userId(Minecraft minecraft) {
        return minecraft.getUser().getProfileId();
    }

    static Object fetchProfile(Minecraft minecraft, UUID uuid) {
        var result = minecraft.services().sessionService().fetchProfile(uuid, true);
        if (result == null || !uuid.equals(profileId(result.profile()))) throw new IllegalStateException("Impossible de charger le profil Minecraft de ce compte.");
        return result;
    }

    static void joinServer(Minecraft minecraft, String serverId) throws AuthenticationException {
        minecraft.services().sessionService().joinServer(minecraft.getUser().getProfileId(), minecraft.getUser().getAccessToken(), serverId);
    }

    static Collection<UUID> onlinePlayers(ClientPacketListener connection) {
        return connection.getOnlinePlayerIds();
    }

    /** Entrée de serveur pour rejoindre `address`, jamais enregistrée. */
    public static ServerData serverData(String name, String address) {
        return new ServerData(name, address, ServerData.Type.OTHER);
    }

    /** Modèle 3D du joueur connecté, qu'on fait tourner en le glissant ; il bouge comme un joueur AFK. */
    public static AbstractWidget avatar(Minecraft minecraft, int width, int height) {
        var skin = minecraft.getSkinManager().createLookup(minecraft.getGameProfile(), false);
        List<ModelPart[]> parts = new ArrayList<>();
        PlayerSkinWidget[] self = new PlayerSkinWidget[1];
        // Le widget lit le skin à chaque image : on y pose le modèle juste avant.
        PlayerSkinWidget widget = new PlayerSkinWidget(width, height, minecraft.getEntityModels(), () -> {
            double[] look = look(minecraft, self[0]);
            for (ModelPart[] part : parts) Idle.pose(self[0], look[0], look[1], part[0], part[1], part[2]);
            return skin.get();
        });
        self[0] = widget;
        for (Model model : Idle.find(widget, Model.class)) {
            try {
                ModelPart root = model.root();
                parts.add(new ModelPart[] {root.getChild("head"), root.getChild("right_arm"), root.getChild("left_arm")});
            } catch (RuntimeException e) {
                // Modèle sans ces pièces : il reste immobile.
            }
        }
        return widget;
    }

    /** Curseur par rapport aux yeux du modèle, en px d'interface. */
    private static double[] look(Minecraft minecraft, AbstractWidget widget) {
        if (widget == null) return new double[2];
        double scale = (double) minecraft.getWindow().getGuiScaledWidth() / Math.max(1, minecraft.getWindow().getScreenWidth());
        double x = minecraft.mouseHandler.xpos() * scale, y = minecraft.mouseHandler.ypos() * scale;
        return new double[] {x - (widget.getX() + widget.getWidth() / 2.0), y - (widget.getY() + widget.getHeight() / 8.0)};
    }
}
