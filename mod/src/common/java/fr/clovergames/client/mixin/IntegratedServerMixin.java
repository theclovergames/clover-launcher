package fr.clovergames.client.mixin;

import fr.clovergames.client.Friends;
import net.minecraft.client.server.IntegratedServer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Monde solo fermé : il n'est plus ouvert aux amis. */
@Mixin(IntegratedServer.class)
abstract class IntegratedServerMixin {
    @Inject(method = "stopServer", at = @At("HEAD"))
    private void cloverclient$unhost(CallbackInfo ci) {
        Friends.worldClosed();
    }
}
