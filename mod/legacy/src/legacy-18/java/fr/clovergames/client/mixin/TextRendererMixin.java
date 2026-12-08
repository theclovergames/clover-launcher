package fr.clovergames.client.mixin;

import fr.clovergames.client.Badge;
import net.minecraft.client.font.TextRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Toute écriture de la police passe par là, ombre comprise : le trèfle est dessiné à la place du préfixe. */
@Mixin(TextRenderer.class)
abstract class TextRendererMixin {
    @Inject(method = "draw(Ljava/lang/String;FFIZ)I", at = @At("HEAD"))
    private void cloverclient$badge(String text, float x, float y, int color, boolean shadow, CallbackInfoReturnable<Integer> cir) {
        Badge.draw(text, x, y, color);
    }
}
