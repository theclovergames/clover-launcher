package fr.clovergames.client;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientPacketListener;

/**
 * Joueurs de la tablist qui jouent eux aussi avec le Clover Launcher, sur n'importe quel serveur.
 *
 * <p>Toutes les {@value #PERIOD_MS} ms, le mod signale au site que ce joueur est en jeu et lui
 * demande lesquels des joueurs de la tablist le sont aussi ({@link Site#presence}). Un joueur qui
 * arrive dans la tablist (ou l'arrivée sur un serveur) déclenche la demande à la seconde, puis une
 * seconde demande peu après : le nouveau venu n'a peut-être pas encore signalé sa présence. Le site
 * oublie un joueur une minute après son dernier signal. En Java 8, comme le reste du code commun à
 * toutes les versions de Minecraft.
 */
public final class Presence {
    private static final long PERIOD_MS = 20_000;
    /** Coup d'œil à la tablist : sans appel au site tant qu'elle ne change pas. */
    private static final long TICK_MS = 1_000;
    /** Écart minimal entre deux demandes, même quand les joueurs arrivent sans arrêt. */
    private static final long MIN_GAP_MS = 3_000;
    /** Limite acceptée par le site (`/api/launcher/presence`). */
    private static final int MAX_PLAYERS = 500;

    private static volatile Set<UUID> online = Collections.emptySet();
    /** Joueurs de la dernière demande, son heure, et si des nouveaux venus attendent une seconde demande. */
    private static Set<UUID> asked = Collections.emptySet();
    private static long askedAt;
    private static boolean recheck;

    private Presence() {}

    public static boolean has(UUID player) {
        return online.contains(player);
    }

    static void start() {
        ScheduledExecutorService executor = Executors.newSingleThreadScheduledExecutor(task -> {
            Thread thread = new Thread(task, "Clover presence");
            thread.setDaemon(true);
            return thread;
        });
        executor.scheduleWithFixedDelay(Presence::refresh, TICK_MS, TICK_MS, TimeUnit.MILLISECONDS);
    }

    private static void refresh() {
        Minecraft minecraft = Minecraft.getInstance();
        try {
            // La liste des joueurs appartient au thread du jeu : copiée là-bas.
            List<UUID> players = minecraft.submit(() -> tabList(minecraft)).get(10, TimeUnit.SECONDS);
            // Menu principal : aucune tablist à remplir, le signal ne servirait à personne.
            if (players.isEmpty()) {
                online = Collections.emptySet();
                asked = Collections.emptySet();
                return;
            }
            long now = System.currentTimeMillis();
            long since = now - askedAt;
            boolean newcomers = !asked.containsAll(players);
            if (since < MIN_GAP_MS || (since < PERIOD_MS && !newcomers && !recheck)) return;
            // Noté avant l'appel : un site injoignable n'est pas relancé à chaque seconde.
            recheck = newcomers;
            asked = new HashSet<>(players);
            askedAt = now;
            online = Site.presence(minecraft, players);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (Exception | LinkageError e) {
            // Site ou réseau indisponible (ou API inattendue) : les icônes déjà connues restent
            // jusqu'au prochain essai, et la tâche continue.
        }
    }

    private static List<UUID> tabList(Minecraft minecraft) {
        ClientPacketListener connection = minecraft.getConnection();
        if (connection == null) return Collections.emptyList();
        List<UUID> players = new ArrayList<>();
        for (UUID player : Compat.onlinePlayers(connection)) {
            if (players.size() == MAX_PLAYERS) break;
            players.add(player);
        }
        return players;
    }
}
