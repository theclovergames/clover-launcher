package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.GameControls;
import net.minecraft.client.Camera;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(Camera.class)
abstract class CameraMixin {
    @Inject(method = "calculateFov", at = @At("RETURN"), cancellable = true)
    private void cloverclient$zoom(float partialTick, CallbackInfoReturnable<Float> callback) {
        float base = callback.getReturnValueF();
        float fov = GameControls.fov(base);
        if (fov != base) callback.setReturnValue(fov);
    }
}
