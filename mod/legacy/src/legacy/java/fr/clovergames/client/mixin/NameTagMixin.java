package fr.clovergames.client.mixin;

import fr.clovergames.client.Badge;
import net.minecraft.client.render.entity.LivingEntityRenderer;
import net.minecraft.entity.LivingEntity;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.text.LiteralText;
import net.minecraft.text.Text;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

/**
 * Nametag au-dessus de la tête, debout ou accroupi : le nom est lu par `getName`, dans `method_5782`
 * (1.7), `method_10256` (1.8) ou `method_12462` (1.9 à 1.13).
 */
@Mixin(LivingEntityRenderer.class)
abstract class NameTagMixin {
    @Redirect(method = {"method_5782", "method_10256", "method_12462"}, at = @At(value = "INVOKE", target = "Lnet/minecraft/entity/LivingEntity;getName()Lnet/minecraft/text/Text;"))
    private Text cloverclient$badge(LivingEntity entity) {
        Text name = entity.getName();
        if (!(entity instanceof PlayerEntity)) return name;
        String decorated = Badge.decorate(entity.getUuid(), "");
        return decorated == null || decorated.isEmpty() ? name : new LiteralText(Badge.PREFIX).append(name);
    }
}
