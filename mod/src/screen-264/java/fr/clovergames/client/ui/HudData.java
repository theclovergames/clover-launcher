package fr.clovergames.client.ui;

import fr.clovergames.client.Friends;
import fr.clovergames.client.Terms;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.Locale;
import java.util.StringJoiner;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.ItemStack;
import static fr.clovergames.client.ui.Indicator.*;

/** Lecture sur le fil du jeu. Le rendu ne parcourt ni l'inventaire ni les conversations. */
final class HudData {
    private static final String[] DIRECTIONS = {"Sud", "Sud-ouest", "Ouest", "Nord-ouest", "Nord", "Nord-est", "Est", "Sud-est"};
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm");
    private static final EquipmentSlot[] SLOTS = {EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET};
    final EnumMap<Indicator, String> labels = new EnumMap<>(Indicator.class);
    final Clicks left = new Clicks(), right = new Clicks();
    final int[] samples = new int[36];
    private int next;
    private long started, timer, elapsed, lastUpdate, lastRefresh;
    Meeting meeting;

    void reset() {
        started = System.nanoTime();
        timer = elapsed = lastUpdate = 0;
        meeting = null;
        labels.clear();
        Arrays.fill(samples, 0);
    }

    boolean running() { return timer != 0; }

    void toggleTimer() {
        if (running()) {
            elapsed += System.nanoTime() - timer;
            timer = 0;
        } else timer = System.nanoTime();
    }

    void clearTimer() { timer = elapsed = 0; }

    static String duration(long seconds) {
        return (seconds < 3600 ? "" : seconds / 3600 + ":") + String.format(Locale.ROOT, "%02d:%02d", seconds / 60 % 60, seconds % 60);
    }

    static String dimension(Minecraft game) { return game.level.dimension().identifier().toString(); }

    static boolean visible(Indicator id, Minecraft game, ClientSettings settings) {
        return switch (id) {
            case XYZ, HEADING, BIOME, MEETING -> !settings.privateHud() && !game.showOnlyReducedInfo();
            case SOCIAL -> !settings.privateHud() && !settings.quiet && !"busy".equals(Friends.status())
                    && !"invisible".equals(Friends.status()) && Boolean.TRUE.equals(Terms.accepted());
            default -> true;
        };
    }

    void tick(Minecraft game, ClientSettings settings) {
        long now = System.nanoTime();
        var player = game.player;
        var pos = player.blockPosition();
        if (meeting != null && (meeting.expires <= System.currentTimeMillis() || game.showOnlyReducedInfo()
                || meeting.dimension.equals(dimension(game)) && meeting.arrived(pos.getX(), pos.getY(), pos.getZ()))) {
            meeting = null;
            labels.remove(MEETING);
        }
        if (settings.widget(KEYS).enabled) {
            var keys = game.options;
            StringJoiner line = new StringJoiner(" ");
            for (KeyMapping key : new KeyMapping[]{keys.keyUp, keys.keyLeft, keys.keyDown, keys.keyRight, keys.keyJump, keys.keyShift, keys.keySprint}) {
                if (key.isDown()) line.add(key.getTranslatedKeyMessage().getString());
            }
            labels.put(KEYS, line.length() == 0 ? "Touches ·" : line.toString());
        }
        if (settings.widget(CPS).enabled) labels.put(CPS, "CPS " + left.count(now / 1_000_000) + " / " + right.count(now / 1_000_000));
        if (now - lastUpdate < 200_000_000L && lastUpdate != 0) return;
        lastUpdate = now;
        for (Indicator id : ALL) {
            if (id == KEYS || id == CPS || !settings.widget(id).enabled || !visible(id, game, settings)) continue;
            String label = switch (id) {
                case FPS -> game.getFps() + " FPS";
                case GRAPH -> {
                    samples[next] = game.getFps();
                    next = (next + 1) % samples.length;
                    yield game.getFps() + " FPS";
                }
                case XYZ -> GameControls.coordinates(game);
                case LATENCY -> {
                    var connection = game.getConnection();
                    var info = connection == null ? null : connection.getPlayerInfo(player.getUUID());
                    yield game.isLocalServer() ? "Local" : info == null || info.getLatency() < 0 ? null : info.getLatency() + " ms";
                }
                case HEADING -> DIRECTIONS[Math.floorMod(Math.round(player.getYRot() / 45), 8)] + " · "
                        + Math.floorMod(Math.round(player.getYRot()), 360) + "°";
                case BIOME -> game.level.getBiome(pos).unwrapKey().map(key -> {
                    var name = key.identifier();
                    return Component.translatableWithFallback("biome." + name.getNamespace() + "." + name.getPath(),
                            name.getPath().replace('_', ' ')).getString();
                }).orElse(null);
                case TOOL -> {
                    var held = player.getMainHandItem();
                    yield held.isDamaged() ? "Outil " + durability(held) + " %" : null;
                }
                case ARMOR -> {
                    StringJoiner armor = new StringJoiner(" / ");
                    boolean equipped = false;
                    for (var slot : SLOTS) {
                        var stack = player.getItemBySlot(slot);
                        equipped |= stack.isDamageableItem();
                        armor.add(stack.isDamageableItem() ? durability(stack) : "·");
                    }
                    yield equipped ? "Armure " + armor + " %" : null;
                }
                case EFFECTS -> {
                    StringJoiner effects = new StringJoiner(" · ");
                    for (var effect : player.getActiveEffects()) {
                        if (!effect.showIcon()) continue;
                        String level = effect.getAmplifier() == 0 ? "" : " " + (effect.getAmplifier() + 1);
                        effects.add(effect.getEffect().value().getDisplayName().getString() + level
                                + (effect.isInfiniteDuration() ? "" : " " + duration((effect.getDuration() + 19L) / 20)));
                    }
                    yield effects.length() == 0 ? null : effects.toString();
                }
                case ITEMS -> {
                    var held = player.getMainHandItem();
                    if (held.isEmpty()) yield null;
                    yield held.getHoverName().getString() + " × " + player.getInventory().countItem(held.getItem());
                }
                case CLOCK -> LocalTime.now().format(TIME);
                case TIMER -> "Chrono " + duration((elapsed + (running() ? now - timer : 0)) / 1_000_000_000L);
                case SESSION -> "Partie " + duration((now - started) / 1_000_000_000L);
                case SOCIAL -> social(now);
                case MEETING -> guidance(game);
                default -> null;
            };
            labels.put(id, label);
        }
    }

    private static String durability(ItemStack stack) {
        int percent = Indicator.percent(stack.getDamageValue(), stack.getMaxDamage());
        return percent <= 10 ? "§c! " + percent + "§r" : Integer.toString(percent);
    }

    private String social(long now) {
        if ((lastRefresh == 0 || now - lastRefresh > 30_000_000_000L) && Friends.stale(30_000)) {
            lastRefresh = now;
            Friends.refresh(() -> {});
        }
        if (!Friends.loaded() || Friends.friendsError() != null) return null;
        int worlds = 0, unread = 0, requests = 0;
        for (var friend : Friends.friends()) if (!friend.muted) {
            if (friend.joinable()) worlds++;
            unread += friend.unread;
        }
        for (var group : Friends.groups()) if (!group.muted) unread += group.unread;
        for (var request : Friends.requests()) if (request.incoming) requests++;
        StringJoiner line = new StringJoiner(" · ");
        if (worlds > 0) line.add(worlds + (worlds == 1 ? " monde" : " mondes"));
        if (unread > 0) line.add(unread + (unread == 1 ? " message" : " messages"));
        if (requests > 0) line.add(requests + (requests == 1 ? " demande" : " demandes"));
        return line.length() == 0 ? null : line.toString();
    }

    private String guidance(Minecraft game) {
        if (meeting == null) return null;
        var pos = game.player.blockPosition();
        return meeting.guidance(dimension(game), pos.getX(), pos.getY(), pos.getZ(), game.player.getYRot());
    }

    int sample(int index) { return samples[(next + index) % samples.length]; }
}
