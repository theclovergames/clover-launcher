package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.PortableHud;
import net.minecraft.client.MouseHandler;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(MouseHandler.class)
abstract class MouseMixin {
    @Inject(method = "onScroll", at = @At("HEAD"), cancellable = true)
    private void cloverclient$scroll(long window, double x, double y, CallbackInfo ci) {
        if (PortableHud.scroll(y)) ci.cancel();
    }

    @Inject(method = "onPress", at = @At("HEAD"))
    private void cloverclient$click(long window, int button, int action, int modifiers, CallbackInfo ci) {
        if (action == 1 && (button == 0 || button == 1)) PortableHud.click(button == 0);
    }
}
