package fr.clovergames.client.mixin;

import fr.clovergames.client.Friends;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.gui.screens.multiplayer.ServerSelectionList;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Liste Multijoueur : les serveurs des amis Clover, chargés à l'ouverture de l'écran. */
@Mixin(JoinMultiplayerScreen.class)
abstract class JoinMultiplayerScreenMixin {
    @Shadow
    protected ServerSelectionList serverSelectionList;

    @Inject(method = "init", at = @At("TAIL"))
    private void cloverclient$friends(CallbackInfo ci) {
        Friends.refresh(((Friends.Refresh) serverSelectionList)::cloverclient$refresh);
    }
}
