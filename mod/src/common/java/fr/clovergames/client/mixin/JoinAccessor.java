package fr.clovergames.client.mixin;

import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.multiplayer.ServerData;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Invoker;

/** Connexion comme un clic dans la liste Multijoueur : la même dans toutes les versions. */
@Mixin(JoinMultiplayerScreen.class)
public interface JoinAccessor {
    @Invoker("join")
    void cloverclient$join(ServerData server);
}
