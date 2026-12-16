package fr.clovergames.client.mixin;

import com.llamalad7.mixinextras.injector.ModifyExpressionValue;
import fr.clovergames.client.ui.PortableHud;
import net.minecraft.client.MinecraftClient;
import org.lwjgl.input.Mouse;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(MinecraftClient.class)
abstract class MouseMixin {
    @ModifyExpressionValue(method = MouseTarget.METHOD, at = @At(value = "INVOKE", target = "Lorg/lwjgl/input/Mouse;getEventDWheel()I", remap = false))
    private int cloverclient$scroll(int amount) {
        return amount != 0 && PortableHud.scroll(Math.signum(amount)) ? 0 : amount;
    }

    @ModifyExpressionValue(method = MouseTarget.METHOD, at = @At(value = "INVOKE", target = "Lorg/lwjgl/input/Mouse;getEventButton()I", remap = false))
    private int cloverclient$click(int button) {
        if ((button == 0 || button == 1) && Mouse.getEventButtonState()) PortableHud.click(button == 0);
        return button;
    }
}
