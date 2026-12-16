package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.PortableHud;
import net.minecraft.client.Camera;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(Camera.class)
abstract class CameraMixin {
    @Inject(method = "calculateFov", at = @At("RETURN"), cancellable = true)
    private void cloverclient$zoom(float partial, CallbackInfoReturnable<Number> ci) {
        Number base = ci.getReturnValue();
        double result = PortableHud.fov(base.doubleValue());
        if (result == base.doubleValue()) return;
        if (base instanceof Float) ci.setReturnValue((float) result);
        else ci.setReturnValue(result);
    }
}
