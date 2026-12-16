package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.LegacyInput;
import net.minecraft.client.gui.hud.InGameHud;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(InGameHud.class)
abstract class HudMixin {
    @Inject(method = "render", at = @At("TAIL"))
    private void cloverclient$render(CallbackInfo ci) { LegacyInput.render(); }
}
