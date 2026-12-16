package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.GameControls;
import net.minecraft.client.MouseHandler;
import net.minecraft.client.input.MouseButtonInfo;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyArgs;
import org.spongepowered.asm.mixin.injection.invoke.arg.Args;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(MouseHandler.class)
abstract class MouseMixin {
    @Inject(method = "onButton", at = @At("HEAD"))
    private void cloverclient$click(long window, MouseButtonInfo button, int action, CallbackInfo callback) {
        GameControls.click(window, button, action);
    }

    @Inject(method = "onScroll", at = @At("HEAD"), cancellable = true)
    private void cloverclient$scroll(long window, double x, double y, CallbackInfo callback) {
        if (GameControls.scroll(window, y)) callback.cancel();
    }

    @ModifyArgs(method = "turnPlayer", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/player/LocalPlayer;turn(DD)V"))
    private void cloverclient$sensitivity(Args args) {
        double scale = GameControls.sensitivity();
        if (scale == 1) return;
        args.set(0, (double) args.get(0) * scale);
        args.set(1, (double) args.get(1) * scale);
    }
}
