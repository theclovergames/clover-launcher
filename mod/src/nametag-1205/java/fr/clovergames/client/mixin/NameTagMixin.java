package fr.clovergames.client.mixin;

import fr.clovergames.client.Badge;
import net.minecraft.client.renderer.entity.EntityRenderer;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/** Décore le nom déjà calculé par le chargeur et les autres mods. */
@Mixin(EntityRenderer.class)
abstract class NameTagMixin {
    @ModifyVariable(method = "renderNameTag", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private Component cloverclient$badge(Component name, Entity entity) {
        return entity instanceof Player ? Badge.decorate(entity.getUUID(), name) : name;
    }
}
