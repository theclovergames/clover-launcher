package fr.clovergames.client.ui;

import org.lwjgl.input.Keyboard;
import org.lwjgl.opengl.Display;
import static fr.clovergames.client.ui.HudSource.GAME;

public final class LegacyInput {
    private LegacyInput() {}

    public static void render() { LegacyApi.render(); }
    static String keyName(int code) {
        return code > 0 && code < Keyboard.KEYBOARD_SIZE ? Keyboard.getKeyName(code) : "?";
    }

    static boolean focused() { return Display.isActive(); }
    static boolean hidden() { return GAME.options.hudHidden; }
    static void hide(boolean value) { GAME.options.hudHidden = value; }

    private static boolean menu, zoom, photo;

    public static void tick() {
        PortableHud.tick();
        if (!Keyboard.isCreated()) return;
        menu = key(Keyboard.KEY_RSHIFT, KeyDefaults.INTERFACE, menu);
        zoom = key(Keyboard.KEY_C, KeyDefaults.ZOOM, zoom);
        photo = key(Keyboard.KEY_F2, 291, photo);
    }

    private static boolean key(int physical, int logical, boolean previous) {
        boolean down = Keyboard.isKeyDown(physical);
        if (down != previous) PortableHud.key(logical, down, Keyboard.isKeyDown(Keyboard.KEY_LCONTROL)
                || Keyboard.isKeyDown(Keyboard.KEY_RCONTROL), Keyboard.isKeyDown(Keyboard.KEY_F3));
        return down;
    }
}
