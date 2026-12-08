package fr.clovergames.client.mixin;

import fr.clovergames.client.Badge;
import net.minecraft.client.gui.hud.PlayerListHud;
import net.minecraft.client.network.PlayerListEntry;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Nom de la tablist ; la largeur de la colonne en tient compte. */
@Mixin(PlayerListHud.class)
abstract class PlayerListMixin {
    @Inject(method = "getPlayerName", at = @At("RETURN"), cancellable = true)
    private void cloverclient$badge(PlayerListEntry entry, CallbackInfoReturnable<String> cir) {
        cir.setReturnValue(Badge.decorate(entry.getProfile().getId(), cir.getReturnValue()));
    }
}
