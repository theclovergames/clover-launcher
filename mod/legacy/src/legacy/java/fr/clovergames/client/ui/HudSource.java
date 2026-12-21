package fr.clovergames.client.ui;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.UUID;
import net.minecraft.client.MinecraftClient;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemStack;

/** Les anciennes versions ne proposent que les indicateurs qu'elles savent lire. */
final class HudSource {
    static final MinecraftClient GAME = MinecraftClient.getInstance();

    private HudSource() {}

    static void reset() {}
    static Object connection() { return GAME.world == null || LegacyApi.player() == null ? null : GAME.getNetworkHandler(); }
    static boolean playing() { return connection() != null && GAME.currentScreen == null && LegacyInput.focused(); }
    static boolean reduced() { return LegacyApi.reduced(); }
    static boolean debug() { return GAME.options.debugEnabled || GAME.currentScreen instanceof LegacyScreen; }
    static boolean hidden() { return LegacyInput.hidden(); }
    static void hide(boolean value) { LegacyInput.hide(value); }
    static boolean firstPerson() { return GAME.options.perspective == 0; }
    static boolean canReplaceCrosshair() { return false; }
    static void open() { GAME.setScreen(new LegacyScreen()); }
    static void close() { GAME.setScreen(null); }

    static boolean supports(Indicator id) {
        switch (id) {
            case SOCIAL: case MEETING: case EFFECTS: case ITEMS: case BIOME: case ARMOR: return false;
            case LATENCY: return LegacyApi.LATENCY;
            default: return true;
        }
    }

    static String server() {
        if (GAME.isInSingleplayer() || GAME.getCurrentServerEntry() == null) return null;
        String address = GAME.getCurrentServerEntry().address.trim().toLowerCase(Locale.ROOT);
        return UUID.nameUUIDFromBytes(address.getBytes(StandardCharsets.UTF_8)).toString();
    }

    static void bindKeys(Keystrokes keys) {
        keys.bind(LegacyApi.keyName(GAME.options.forwardKey), LegacyApi.keyName(GAME.options.leftKey),
                LegacyApi.keyName(GAME.options.backKey), LegacyApi.keyName(GAME.options.rightKey), LegacyApi.keyName(GAME.options.jumpKey));
    }

    static void updateKeys(Keystrokes keys) {
        keys.update(GAME.options.forwardKey.isPressed(), GAME.options.leftKey.isPressed(),
                GAME.options.backKey.isPressed(), GAME.options.rightKey.isPressed(), GAME.options.jumpKey.isPressed());
    }

    static String label(Indicator id) {
        PlayerEntity player = LegacyApi.player();
        switch (id) {
            case XYZ: return PortableHud.coordinates(player.x, player.y, player.z);
            case HEADING: return PortableHud.heading(player.yaw);
            case LATENCY: return GAME.isInSingleplayer() ? "Local" : LegacyApi.latency();
            case TOOL:
                ItemStack stack = player.getMainHandStack();
                if (stack == null || !stack.isDamageable()) return null;
                return "Outil " + Indicator.percent(stack.getDamage(), stack.getMaxDamage()) + " %";
            default: return null;
        }
    }
}
