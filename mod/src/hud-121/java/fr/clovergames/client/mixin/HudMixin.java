package fr.clovergames.client.mixin;

import fr.clovergames.client.ui.PortableHud;
import fr.clovergames.client.ui.CloverScreen;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Gui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.DeltaTracker;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Gui.class)
abstract class HudMixin {
    @Inject(method = "renderCrosshair", at = @At("HEAD"), cancellable = true)
    private void cloverclient$crosshair(CallbackInfo ci) {
        if (PortableHud.customCrosshair()) ci.cancel();
    }

    @Inject(method = "render", at = @At("TAIL"))
    private void cloverclient$hud(GuiGraphics graphics, DeltaTracker delta, CallbackInfo ci) {
        Minecraft game = Minecraft.getInstance();
        PortableHud.render(CloverScreen.canvas(graphics, game.font), graphics.guiWidth(), graphics.guiHeight());
    }
}
