package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.PortableHud;
import net.minecraft.client.KeyboardHandler;
import net.minecraft.client.input.KeyEvent;
import com.mojang.blaze3d.platform.InputConstants;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(KeyboardHandler.class)
abstract class KeyboardMixin {
    @org.spongepowered.asm.mixin.Unique private boolean cloverclient$debug;
    @Inject(method = "keyPress", at = @At("HEAD"), cancellable = true)
    private void cloverclient$key(long window, int action, KeyEvent event, CallbackInfo ci) {
        if (action != InputConstants.PRESS && action != InputConstants.RELEASE) return;
        int code = event.key();
        if (code == InputConstants.KEY_F3) cloverclient$debug = action == InputConstants.PRESS;
        int key = code == InputConstants.KEY_RSHIFT ? 344 : code == InputConstants.KEY_C ? 67 : code == InputConstants.KEY_F2 ? 291 : -1;
        if (key >= 0 && PortableHud.key(key, action == InputConstants.PRESS, event.hasControlDown(),
                cloverclient$debug)) ci.cancel();
    }
}
