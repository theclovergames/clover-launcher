package fr.clovergames.client.mixin;

import fr.clovergames.client.Badge;
import net.minecraft.client.gui.hud.PlayerListHud;
import net.minecraft.client.network.PlayerListEntry;
import net.minecraft.text.LiteralText;
import net.minecraft.text.Text;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Nom de la tablist (`method_9523` : `getPlayerName`) ; la largeur de la colonne en tient compte. */
@Mixin(PlayerListHud.class)
abstract class PlayerListMixin {
    @Inject(method = "method_9523", at = @At("RETURN"), cancellable = true)
    private void cloverclient$badge(PlayerListEntry entry, CallbackInfoReturnable<Text> cir) {
        if (Badge.decorate(entry.getProfile().getId(), "").isEmpty()) return;
        cir.setReturnValue(new LiteralText(Badge.PREFIX).append(cir.getReturnValue()));
    }
}
