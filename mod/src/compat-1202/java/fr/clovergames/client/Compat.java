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
import net.minecraft.client.model.HumanoidModel;
import net.minecraft.client.model.PlayerModel;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.ResourceLocation;

/** Minecraft 1.20.2 à 1.21.8 : police par `ResourceLocation`, `joinServer` par UUID (authlib 5 et 6). */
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
        return minecraft.getUser().getProfileId();
    }

    static Object fetchProfile(Minecraft minecraft, UUID uuid) {
        var result = minecraft.getMinecraftSessionService().fetchProfile(uuid, true);
        if (result == null || !uuid.equals(profileId(result.profile()))) throw new IllegalStateException("Impossible de charger le profil Minecraft de ce compte.");
        return result;
    }

    static void joinServer(Minecraft minecraft, String serverId) throws AuthenticationException {
        minecraft.getMinecraftSessionService().joinServer(minecraft.getUser().getProfileId(), minecraft.getUser().getAccessToken(), serverId);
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
        var skin = minecraft.getSkinManager().lookupInsecure(minecraft.getGameProfile());
        List<HumanoidModel> models = new ArrayList<>();
        PlayerSkinWidget[] self = new PlayerSkinWidget[1];
        // Le widget lit le skin à chaque image : on y pose le modèle juste avant.
        PlayerSkinWidget widget = new PlayerSkinWidget(width, height, minecraft.getEntityModels(), () -> {
            double[] look = look(minecraft, self[0]);
            for (HumanoidModel<?> model : models) idle(model, self[0], look);
            return skin.get();
        });
        self[0] = widget;
        models.addAll(Idle.find(widget, HumanoidModel.class));
        return widget;
    }

    /** Avant 1.21.2, chapeau et manches sont des pièces à part, qui suivent tête et bras. */
    private static void idle(HumanoidModel<?> model, PlayerSkinWidget widget, double[] look) {
        Idle.pose(widget, look[0], look[1], model.head, model.rightArm, model.leftArm);
        if (!model.head.hasChild("hat")) model.hat.copyFrom(model.head);
        if (model instanceof PlayerModel && !model.rightArm.hasChild("right_sleeve")) {
            PlayerModel player = (PlayerModel) model;
            player.rightSleeve.copyFrom(model.rightArm);
            player.leftSleeve.copyFrom(model.leftArm);
        }
    }

    /** Curseur par rapport aux yeux du modèle, en px d'interface. */
    private static double[] look(Minecraft minecraft, AbstractWidget widget) {
        if (widget == null) return new double[2];
        double scale = (double) minecraft.getWindow().getGuiScaledWidth() / Math.max(1, minecraft.getWindow().getScreenWidth());
        double x = minecraft.mouseHandler.xpos() * scale, y = minecraft.mouseHandler.ypos() * scale;
        return new double[] {x - (widget.getX() + widget.getWidth() / 2.0), y - (widget.getY() + widget.getHeight() / 8.0)};
    }
}
