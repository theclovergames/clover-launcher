package fr.clovergames.client;

import com.mojang.authlib.exceptions.AuthenticationException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.TimeUnit;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.util.Session;
import net.minecraft.entity.player.PlayerEntity;

/**
 * Joueurs et compte de la partie pour la présence. La tablist de la 1.7 n'a pas d'UUID : la
 * présence demande les joueurs chargés autour de soi.
 */
final class LegacyGame implements Presence.Game {
    private final MinecraftClient client = MinecraftClient.getInstance();

    @Override
    @SuppressWarnings("unchecked")
    public List<UUID> tabList() throws Exception {
        // Les entités appartiennent au thread du jeu : copiées là-bas.
        Callable<List<UUID>> copy = () -> {
            List<UUID> players = new ArrayList<>();
            if (client.world != null && client.getNetworkHandler() != null) {
                for (Object entity : client.world.playerEntities) players.add(((PlayerEntity) entity).getUuid());
            }
            return players;
        };
        return (List<UUID>) client.execute(copy).get(10, TimeUnit.SECONDS);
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
