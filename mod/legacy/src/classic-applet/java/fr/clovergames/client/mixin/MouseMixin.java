package fr.clovergames.client.mixin;

import com.llamalad7.mixinextras.injector.ModifyExpressionValue;
import fr.clovergames.client.ui.LegacyInput;
import fr.clovergames.client.ui.PortableHud;
import net.minecraft.client.Minecraft;
import org.lwjgl.input.Mouse;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Minecraft.class)
abstract class MouseMixin {
    @Inject(method = "tick", at = @At("TAIL"))
    private void cloverclient$tick(CallbackInfo ci) { LegacyInput.tick(); }

    @ModifyExpressionValue(method = "tick", at = @At(value = "INVOKE", target = "Lorg/lwjgl/input/Mouse;getEventDWheel()I", remap = false))
    private int cloverclient$scroll(int amount) {
        return amount != 0 && PortableHud.scroll(Math.signum(amount)) ? 0 : amount;
    }

    @ModifyExpressionValue(method = "tick", at = @At(value = "INVOKE", target = "Lorg/lwjgl/input/Mouse;getEventButton()I", ordinal = 0, remap = false))
    private int cloverclient$click(int button) {
        if ((button == 0 || button == 1) && Mouse.getEventButtonState()) PortableHud.click(button == 0);
        return button;
    }
}
