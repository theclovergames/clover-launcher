package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.LegacyInput;
import net.minecraft.client.MinecraftClient;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(MinecraftClient.class)
abstract class TickMixin {
    @Inject(method = "tick", at = @At("TAIL"))
    private void cloverclient$tick(CallbackInfo ci) { LegacyInput.tick(); }
}
