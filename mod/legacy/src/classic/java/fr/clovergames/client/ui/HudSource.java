package fr.clovergames.client.ui;

import net.minecraft.client.util.Window;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.item.ItemStack;

/** Avant la 1.7, il n'y a ni profil authentifié moderne, ni réduction du débogage par le serveur. */
final class HudSource extends ClassicGame {
    static Object connection() { return player() == null ? null : GAME.world; }
    static boolean playing() { return connection() != null && GAME.currentScreen == null && LegacyInput.focused(); }
    static boolean reduced() { return false; }
    static boolean debug() { return GAME.options.debugEnabled || GAME.currentScreen instanceof LegacyScreen; }
    static boolean hidden() { return LegacyInput.hidden(); }
    static void hide(boolean value) { LegacyInput.hide(value); }
    static boolean firstPerson() { return GAME.options.perspective == 0; }
    static boolean canReplaceCrosshair() { return false; }
    static String server() { return null; }
    static void reset() {}
    static void open() { show(new LegacyScreen()); }
    static void close() { show(null); }
    static void render() {
        Window window = new Window(GAME.options, GAME.width, GAME.height);
        PortableHud.render(LegacyCanvas.INSTANCE, window.getWidth(), window.getHeight());
    }
    static boolean supports(Indicator id) {
        switch (id) {
            case SOCIAL: case MEETING: case EFFECTS: case ITEMS: case BIOME: case ARMOR: case LATENCY: return false;
            default: return true;
        }
    }
    static void bindKeys(Keystrokes keys) {
        keys.bind(LegacyInput.keyName(GAME.options.forwardKey.code), LegacyInput.keyName(GAME.options.leftKey.code),
                LegacyInput.keyName(GAME.options.backKey.code), LegacyInput.keyName(GAME.options.rightKey.code), LegacyInput.keyName(GAME.options.jumpKey.code));
    }

    static void updateKeys(Keystrokes keys) {
        keys.update(GAME.options.forwardKey.pressed, GAME.options.leftKey.pressed,
                GAME.options.backKey.pressed, GAME.options.rightKey.pressed, GAME.options.jumpKey.pressed);
    }

    static String label(Indicator id) {
        PlayerEntity player = player();
        switch (id) {
            case XYZ: return PortableHud.coordinates(player.x, player.y, player.z);
            case HEADING: return PortableHud.heading(player.yaw);
            case TOOL:
                ItemStack stack = player.getMainHandStack();
                if (stack == null || !stack.isDamageable()) return null;
                return "Outil " + Indicator.percent(stack.getDamage(), stack.getMaxDamage()) + " %";
            default: return null;
        }
    }
}
