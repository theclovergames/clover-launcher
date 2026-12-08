package fr.clovergames.client.mixin;

import fr.clovergames.client.Badge;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.hud.InGameHud;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.scoreboard.AbstractTeam;
import net.minecraft.scoreboard.Team;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/**
 * Tablist de la 1.7, dessinée par `InGameHud.render` : elle ne connaît que les pseudos (pas d'UUID
 * avant la 1.8). Le trèfle va aux joueurs chargés autour de soi, les seuls dont l'UUID est connu.
 */
@Mixin(InGameHud.class)
abstract class PlayerListMixin {
    @Redirect(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/scoreboard/Team;decorateName(Lnet/minecraft/scoreboard/AbstractTeam;Ljava/lang/String;)Ljava/lang/String;"))
    private String cloverclient$badge(AbstractTeam team, String name) {
        String decorated = Team.decorateName(team, name);
        MinecraftClient client = MinecraftClient.getInstance();
        if (client.world == null) return decorated;
        for (Object entity : client.world.playerEntities) {
            PlayerEntity player = (PlayerEntity) entity;
            if (name.equals(player.getGameProfile().getName())) return Badge.decorate(player.getUuid(), decorated);
        }
        return decorated;
    }
}
