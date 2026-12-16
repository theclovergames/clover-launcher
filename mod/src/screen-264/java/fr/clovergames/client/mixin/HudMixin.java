package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.GameControls;
import net.minecraft.client.gui.Hud;
import net.minecraft.client.gui.GuiPipeline;
import net.minecraft.resources.Identifier;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Hud.class)
abstract class HudMixin {
    // Ne remplacer que le dessin du viseur, en conservant les conditions et les indicateurs du jeu.
    @WrapOperation(method = "extractCrosshair", at = @At(value = "INVOKE", ordinal = 0,
            target = "Lnet/minecraft/client/gui/GuiGraphicsExtractor;blitSprite(Lnet/minecraft/client/gui/GuiPipeline;Lnet/minecraft/resources/Identifier;IIII)V"))
    private void cloverclient$crosshair(GuiGraphicsExtractor graphics, GuiPipeline pipeline, Identifier sprite,
                                        int x, int y, int width, int height, Operation<Void> draw) {
        if (!GameControls.crosshair(graphics)) draw.call(graphics, pipeline, sprite, x, y, width, height);
    }

    @Inject(method = "extractRenderState", at = @At("TAIL"))
    private void cloverclient$hud(GuiGraphicsExtractor graphics, CallbackInfo callback) {
        GameControls.hud(graphics);
    }
}
