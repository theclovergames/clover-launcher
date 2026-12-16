package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.PortableHud;
import net.minecraft.client.Camera;
import net.minecraft.client.renderer.GameRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(GameRenderer.class)
abstract class CameraMixin {
    @Inject(method = "getFov", at = @At("RETURN"), cancellable = true)
    private void cloverclient$zoom(Camera camera, float partial, boolean world, CallbackInfoReturnable<Number> ci) {
        if (!world) return;
        Number base = ci.getReturnValue();
        double result = PortableHud.fov(base.doubleValue());
        if (result == base.doubleValue()) return;
        if (base instanceof Float) ci.setReturnValue((float) result);
        else ci.setReturnValue(result);
    }
}
