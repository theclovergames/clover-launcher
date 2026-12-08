package fr.clovergames.client;

import com.mojang.authlib.exceptions.AuthenticationException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.network.ClientPlayNetworkHandler;
import net.minecraft.client.network.PlayerListEntry;
import net.minecraft.client.util.Session;

/** Tablist et compte de la partie pour la présence. */
final class LegacyGame implements Presence.Game {
    private final MinecraftClient client = MinecraftClient.getInstance();

    @Override
    public List<UUID> tabList() throws Exception {
        // La liste des joueurs appartient au thread du jeu : copiée là-bas.
        return client.execute(() -> {
            List<UUID> players = new ArrayList<>();
            ClientPlayNetworkHandler connection = client.getNetworkHandler();
            if (connection != null) {
                for (PlayerListEntry entry : connection.getPlayerList()) players.add(entry.getProfile().getId());
            }
            return players;
        }).get(10, TimeUnit.SECONDS);
    }

    @Override
    public Site.Account account() {
        return new Site.Account() {
            @Override
            public UUID id() {
                return client.getSession().getProfile().getId();
            }

            @Override
            public String name() {
                return client.getSession().getUsername();
            }

            @Override
            public void join(String serverId) throws AuthenticationException {
                Session session = client.getSession();
                client.getSessionService().joinServer(session.getProfile(), session.getAccessToken(), serverId);
            }
        };
    }
}
