package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.PortableHud;
import net.minecraft.client.KeyboardHandler;
import org.lwjgl.glfw.GLFW;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(KeyboardHandler.class)
abstract class KeyboardMixin {
    @Inject(method = "keyPress", at = @At("HEAD"), cancellable = true)
    private void cloverclient$key(long window, int key, int scan, int action, int modifiers, CallbackInfo ci) {
        if (action == GLFW.GLFW_REPEAT || key != 344 && key != 67 && key != 291) return;
        if (PortableHud.key(key, action == GLFW.GLFW_PRESS, (modifiers & GLFW.GLFW_MOD_CONTROL) != 0,
                GLFW.glfwGetKey(window, GLFW.GLFW_KEY_F3) == GLFW.GLFW_PRESS)) ci.cancel();
    }
}
