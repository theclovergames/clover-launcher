package fr.clovergames.client.ui;

import fr.clovergames.client.Friends;
import fr.clovergames.client.Terms;
import java.util.StringJoiner;
import java.util.UUID;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import net.minecraft.client.Minecraft;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.effect.MobEffectInstance;

/** Données de jeu pour la 1.14 à la 26.3. Les commandes sociales restent dans le menu Clover. */
final class HudSource {
    private static final Minecraft GAME = Minecraft.getInstance();
    private static final EquipmentSlot[] ARMOR = {EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET};
    private static Meeting meeting;
    private static long refreshed;

    private HudSource() {}

    static void reset() { meeting = null; }
    static Object connection() { return GAME.player == null || GAME.level == null ? null : GAME.getConnection(); }
    static boolean playing() { return connection() != null && SessionApi.screen(GAME) == null && GAME.isWindowActive() && !GAME.player.isSpectator(); }
    static boolean reduced() { return GAME.player == null || GAME.showOnlyReducedInfo(); }
    static boolean debug() { return SessionApi.debug(GAME) || SessionApi.screen(GAME) instanceof CloverScreen; }
    static boolean hidden() { return SessionApi.hidden(GAME); }
    static void hide(boolean value) { SessionApi.hide(GAME, value); }
    static boolean supports(Indicator id) { return true; }
    static boolean canReplaceCrosshair() { return true; }
    static boolean firstPerson() { return WorldApi.firstPerson(GAME); }

    static String server() {
        if (GAME.getCurrentServer() == null) return null;
        String address = GAME.getCurrentServer().ip.trim().toLowerCase(Locale.ROOT);
        return UUID.nameUUIDFromBytes(address.getBytes(StandardCharsets.UTF_8)).toString();
    }

    static void open() {
        CloverMenu.openNext(CloverMenu.Tab.INTERFACE);
        SessionApi.show(GAME, new CloverScreen(null, null, next -> SessionApi.show(GAME, next)));
    }

    static void bind(CloverMenu menu) {
        menu.location = HudSource::location;
        menu.follow = point -> {
            meeting = point;
            PortableHud.settings.widget(Indicator.MEETING).enabled = true;
        };
    }

    private static Meeting location() {
        if (connection() == null || reduced() || PortableHud.settings.privateHud()) return null;
        String dimension = WorldApi.dimension(GAME);
        if (dimension == null) return null;
        return new Meeting(dimension, (int) Math.floor(GAME.player.position().x), (int) Math.floor(GAME.player.position().y),
                (int) Math.floor(GAME.player.position().z), System.currentTimeMillis());
    }

    private static String keyName(net.minecraft.client.KeyMapping key) {
        // Avant la 1.16, le jeu renvoie directement une chaîne.
        Object label = key.getTranslatedKeyMessage();
        return label instanceof net.minecraft.network.chat.Component ? ((net.minecraft.network.chat.Component) label).getString() : label.toString();
    }

    static void bindKeys(Keystrokes keys) {
        keys.bind(keyName(GAME.options.keyUp), keyName(GAME.options.keyLeft),
                keyName(GAME.options.keyDown), keyName(GAME.options.keyRight), keyName(GAME.options.keyJump));
    }

    static void updateKeys(Keystrokes keys) {
        keys.update(GAME.options.keyUp.isDown(), GAME.options.keyLeft.isDown(),
                GAME.options.keyDown.isDown(), GAME.options.keyRight.isDown(), GAME.options.keyJump.isDown());
    }

    static String label(Indicator id) {
        switch (id) {
            case XYZ: return PortableHud.coordinates(GAME.player.position().x, GAME.player.position().y, GAME.player.position().z);
            case HEADING: return PortableHud.heading(GAME.player.getYHeadRot());
            case BIOME: return WorldApi.biome(GAME);
            case LATENCY:
                if (GAME.isLocalServer()) return "Local";
                if (GAME.getConnection().getPlayerInfo(GAME.player.getUUID()) == null) return null;
                int ms = GAME.getConnection().getPlayerInfo(GAME.player.getUUID()).getLatency();
                return ms < 0 ? null : ms + " ms";
            case TOOL:
                ItemStack tool = GAME.player.getMainHandItem();
                return tool.isDamageableItem() ? "Outil " + durability(tool) + " %" : null;
            case ITEMS:
                ItemStack held = GAME.player.getMainHandItem();
                return held.isEmpty() ? null : held.getHoverName().getString() + " × " + held.getCount();
            case ARMOR:
                StringJoiner armor = new StringJoiner(" / ");
                boolean equipped = false;
                for (EquipmentSlot slot : ARMOR) {
                    ItemStack stack = GAME.player.getItemBySlot(slot);
                    equipped |= stack.isDamageableItem();
                    armor.add(stack.isDamageableItem() ? durability(stack) : "·");
                }
                return equipped ? "Armure " + armor + " %" : null;
            case EFFECTS:
                StringJoiner effects = new StringJoiner(" · ");
                for (MobEffectInstance effect : GAME.player.getActiveEffects()) {
                    if (!effect.showIcon()) continue;
                    String key = effect.getDescriptionId();
                    effects.add(key.substring(key.lastIndexOf('.') + 1).replace('_', ' ')
                            + (effect.getDuration() < 0 ? "" : " " + PortableHud.duration((effect.getDuration() + 19L) / 20)));
                }
                return effects.length() == 0 ? null : effects.toString();
            case SOCIAL: return social();
            case MEETING:
                if (meeting == null) return null;
                Meeting here = location();
                if (here == null) return null;
                if (meeting.expires <= System.currentTimeMillis() || (meeting.dimension.equals(here.dimension)
                        && meeting.arrived(here.x, here.y, here.z))) {
                    meeting = null;
                    return null;
                }
                return meeting.guidance(here.dimension, here.x, here.y, here.z, GAME.player.getYHeadRot());
            default: return null;
        }
    }

    private static String social() {
        if (!Boolean.TRUE.equals(Terms.accepted()) || "busy".equals(Friends.status()) || "invisible".equals(Friends.status())) return null;
        long now = System.currentTimeMillis();
        if (now - refreshed > 30_000 && Friends.stale(30_000)) {
            refreshed = now;
            Friends.refresh(() -> {});
        }
        if (!Friends.loaded() || Friends.friendsError() != null) return null;
        int unread = 0, worlds = 0, pending = 0;
        for (Friends.Friend friend : Friends.friends()) if (!friend.muted) {
            if (friend.joinable()) worlds++;
            unread += friend.unread;
        }
        for (Friends.Group group : Friends.groups()) if (!group.muted) unread += group.unread;
        for (Friends.Request request : Friends.requests()) if (request.incoming) pending++;
        return worlds + unread + pending == 0 ? null : "Mondes " + worlds + " · Messages " + unread + " · Demandes " + pending;
    }

    private static String durability(ItemStack stack) {
        int value = Indicator.percent(stack.getDamageValue(), stack.getMaxDamage());
        return value <= 10 ? "§c! " + value + "§r" : Integer.toString(value);
    }
}
