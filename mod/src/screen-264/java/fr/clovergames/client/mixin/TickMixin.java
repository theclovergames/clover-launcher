package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.GameControls;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Minecraft.class)
abstract class TickMixin {
    @Inject(method = "tick", at = @At("TAIL"))
    private void cloverclient$tick(CallbackInfo callback) {
        GameControls.tick();
    }
}
