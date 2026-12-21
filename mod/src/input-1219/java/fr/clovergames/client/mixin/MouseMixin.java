package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.PortableHud;
import net.minecraft.client.MouseHandler;
import net.minecraft.client.input.MouseButtonInfo;
import com.mojang.blaze3d.platform.InputConstants;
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

    @Inject(method = "onButton", at = @At("HEAD"))
    private void cloverclient$click(long window, MouseButtonInfo button, int action, CallbackInfo ci) {
        boolean pressed = action == InputConstants.PRESS;
        if (button.button() == InputConstants.MOUSE_BUTTON_LEFT) PortableHud.click(true, pressed);
        else if (button.button() == InputConstants.MOUSE_BUTTON_RIGHT) PortableHud.click(false, pressed);
    }
}
