package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.PortableHud;
import net.minecraft.class_4218;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(class_4218.class)
abstract class CameraMixin {
    @Inject(method = "method_19062", at = @At("RETURN"), cancellable = true)
    private void cloverclient$zoom(float delta, boolean world, CallbackInfoReturnable<Double> cir) {
        if (world) cir.setReturnValue(PortableHud.fov(cir.getReturnValue()));
    }
}
