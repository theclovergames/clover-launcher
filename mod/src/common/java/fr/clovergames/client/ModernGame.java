package fr.clovergames.client;

import com.mojang.authlib.exceptions.AuthenticationException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientPacketListener;

/** Tablist et compte de la partie pour la présence, de la 1.14 à la dernière version. */
final class ModernGame implements Presence.Game {
    @Override
    public List<UUID> tabList() throws Exception {
        // FML peut construire le mod avant que le client soit prêt.
        Minecraft minecraft = Minecraft.getInstance();
        if (minecraft == null) return Collections.emptyList();
        // La liste des joueurs appartient au thread du jeu : copiée là-bas.
        return minecraft.submit(() -> {
            ClientPacketListener connection = minecraft.getConnection();
            if (connection == null) return Collections.<UUID>emptyList();
            return new ArrayList<>(Compat.onlinePlayers(connection));
        }).get(10, TimeUnit.SECONDS);
    }

    @Override
    public Site.Account account() {
        Minecraft minecraft = Minecraft.getInstance();
        return new Site.Account() {
            @Override
            public UUID id() {
                return Compat.userId(minecraft);
            }

            @Override
            public String name() {
                return minecraft.getUser().getName();
            }

            @Override
            public void join(String serverId) throws AuthenticationException {
                Compat.joinServer(minecraft, serverId);
            }
        };
    }
}
