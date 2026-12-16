package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.GameControls;
import net.minecraft.client.KeyboardHandler;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import net.minecraft.client.input.KeyEvent;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(KeyboardHandler.class)
abstract class KeyboardMixin {
    @Inject(method = "keyPress", at = @At("HEAD"), cancellable = true)
    private void cloverclient$controls(long window, int action, KeyEvent event, CallbackInfo callback) {
        if (GameControls.key(window, action, event)) callback.cancel();
    }
}
