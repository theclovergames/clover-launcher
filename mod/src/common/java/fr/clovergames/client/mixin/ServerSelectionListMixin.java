package fr.clovergames.client.mixin;

import fr.clovergames.client.Friends;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import net.minecraft.client.gui.screens.multiplayer.ServerSelectionList;
import net.minecraft.client.server.LanServer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/** Les serveurs des amis suivent les parties LAN détectées, sans être enregistrés. */
@Mixin(ServerSelectionList.class)
abstract class ServerSelectionListMixin implements Friends.Refresh {
    /** Dernières parties LAN reçues, gardées pour reconstruire la liste. */
    @Unique
    private List<LanServer> cloverclient$lan = Collections.emptyList();

    @Shadow
    public abstract void updateNetworkServers(List<LanServer> servers);

    @ModifyVariable(method = "updateNetworkServers", at = @At("HEAD"), argsOnly = true)
    private List<LanServer> cloverclient$friends(List<LanServer> lan) {
        cloverclient$lan = lan;
        List<LanServer> friends = Friends.servers();
        if (friends.isEmpty()) return lan;
        List<LanServer> all = new ArrayList<>(lan);
        all.addAll(friends);
        return all;
    }

    @Override
    public void cloverclient$refresh() {
        updateNetworkServers(cloverclient$lan);
    }
}
