package fr.clovergames.client.ui;

import com.mojang.blaze3d.platform.InputConstants;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import fr.clovergames.client.Terms;
import net.minecraft.client.Minecraft;
import net.minecraft.client.input.MouseButtonInfo;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.input.KeyEvent;

/** Commandes du jeu. Aucun changement de champ de vision ou de sensibilité dans les options. */
public final class GameControls {
    private static final Zoom ZOOM = new Zoom();
    private static ClientSettings settings = ClientSettings.load();
    private static long lastFrame, indicatorUntil;
    static final HudRenderer HUD = new HudRenderer();
    static final HudData DATA = new HudData();
    private static Object connection;
    private static String server;
    private static boolean hidHud;
    private static Profile previous;

    private GameControls() {}

    static ClientSettings settings() { return settings; }
    static String server() { return server; }

    private static String serverKey(String address) {
        try {
            byte[] data = address.strip().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public static void tick() {
        Minecraft game = Minecraft.getInstance();
        var current = game.player == null || game.level == null ? null : game.getConnection();
        if (connection != current) {
            connection = current;
            DATA.reset();
            ZOOM.reset();
            var info = game.getCurrentServer();
            server = current == null || info == null ? null : serverKey(info.ip);
            settings.enter(server);
            applyProfile(game);
        }
        if (current != null) DATA.tick(game, settings);
    }

    private static void applyProfile(Minecraft game) {
        DATA.labels.clear();
        HUD.reset();
        var hud = game.gui.hud;
        if (settings.active == Profile.PHOTO) {
            if (!hud.isHidden()) {
                hud.toggle();
                hidHud = true;
            }
        } else {
            if (hidHud && hud.isHidden()) hud.toggle();
            hidHud = false;
            if (connection != null && settings.widget(Indicator.SOCIAL).enabled && !settings.privateHud()
                    && !settings.quiet && Terms.accepted() == null) Terms.check();
        }
    }

    static void save(ClientSettings value) throws IOException {
        if (value.active == Profile.PHOTO && connection == null) value.active = settings.active;
        value.save();
        if (value.active == Profile.PHOTO && settings.active != Profile.PHOTO) previous = settings.active;
        settings = value;
        applyProfile(Minecraft.getInstance());
        ZOOM.reset();
    }

    static void open() {
        Minecraft game = Minecraft.getInstance();
        ZOOM.reset();
        game.gui.setScreen(new ControlScreen(game.gui.screen(), settings.copy(), false));
    }

    private static boolean playing(Minecraft game) {
        return game.player != null && game.level != null && game.gui.screen() == null && game.gui.overlay() == null
                && game.isWindowActive() && !game.player.isScoping() && !game.player.isSpectator();
    }

    public static boolean key(long window, int action, KeyEvent event) {
        Minecraft game = Minecraft.getInstance();
        if (window != 0 && window != game.getWindow().handle()) return false;
        int code = event.key();
        if (code == settings.zoomKey && action == InputConstants.RELEASE) ZOOM.release(settings.toggle);
        if (action != InputConstants.PRESS || event.repeat() || !playing(game) || game.options.keyDebugModifier.isDown()) return false;
        if (settings.active == Profile.PHOTO && game.options.keyScreenshot.matches(event)) {
            net.minecraft.client.Screenshot.grab(game, false);
            settings.active = previous;
            applyProfile(game);
            return true;
        }
        if (code == settings.interfaceKey) {
            if (event.hasControlDown()) {
                ZOOM.reset();
                game.gui.setScreen(new ControlScreen(null, settings.copy(), true));
            } else open();
            return true;
        }
        if (settings.zoom && code == settings.zoomKey) {
            lastFrame = System.nanoTime();
            ZOOM.press(settings.toggle, settings.factor);
            indicatorUntil = lastFrame + 850_000_000L;
        }
        return false;
    }

    public static void click(long window, MouseButtonInfo button, int action) {
        if (!settings.widget(Indicator.KEYS).enabled) return;
        Minecraft game = Minecraft.getInstance();
        if (window != game.getWindow().handle() || action == InputConstants.PRESS && !playing(game)) return;
        long now = System.nanoTime() / 1_000_000;
        if (button.isLeftMouse()) HUD.keys.left.button(action == InputConstants.PRESS, now);
        if (button.isRightMouse()) HUD.keys.right.button(action == InputConstants.PRESS, now);
    }

    public static boolean crosshair(GuiGraphicsExtractor graphics) {
        var layout = settings.layout();
        if (layout.crosshair == 0 || settings.active == Profile.PHOTO) return false;
        HudRenderer.crosshair(CloverScreen.canvas(graphics, Minecraft.getInstance().font), graphics.guiWidth() / 2, graphics.guiHeight() / 2, layout);
        return true;
    }

    public static boolean scroll(long window, double amount) {
        Minecraft game = Minecraft.getInstance();
        if (window != game.getWindow().handle() || !playing(game) || !ZOOM.scroll(amount, settings.limit)) return false;
        indicatorUntil = System.nanoTime() + 850_000_000L;
        return true;
    }

    public static float fov(float base) {
        if (!ZOOM.active() && ZOOM.factor() == 1) return base;
        if (!playing(Minecraft.getInstance())) {
            ZOOM.reset();
            return base;
        }
        long now = System.nanoTime();
        double factor = ZOOM.update((now - lastFrame) / 1e9, settings.duration);
        lastFrame = now;
        return (float) Math.toDegrees(2 * Math.atan(Math.tan(Math.toRadians(base) / 2) / factor));
    }

    public static double sensitivity() {
        return settings.adapt && ZOOM.factor() != 1 && playing(Minecraft.getInstance()) ? 1 / ZOOM.factor() : 1;
    }

    public static void hud(GuiGraphicsExtractor graphics) {
        Minecraft game = Minecraft.getInstance();
        if (game.player == null || game.gui.hud.isHidden() || game.getDebugOverlay().showDebugScreen()
                || game.gui.screen() instanceof ControlScreen) return;
        var canvas = CloverScreen.canvas(graphics, game.font);
        for (Indicator id : Indicator.ALL) {
            var widget = settings.widget(id);
            String label = DATA.labels.get(id);
            if (widget.enabled && label != null && HudData.visible(id, game, settings)) {
                HUD.draw(canvas, graphics.guiWidth(), graphics.guiHeight(), settings.layout(), id, label, false, false);
            }
        }
        if (settings.indicator && ZOOM.active() && System.nanoTime() < indicatorUntil) {
            String label = "×" + Math.round(10 * ZOOM.factor()) / 10.0;
            graphics.text(game.font, label, (graphics.guiWidth() - game.font.width(label)) / 2, graphics.guiHeight() / 2 + 14, Ui.PAPER, true);
        }
    }

    static String coordinates(Minecraft game) {
        if (game.player == null || game.showOnlyReducedInfo()) return "X 128  Y 64  Z -32";
        var pos = game.player.blockPosition();
        return "X " + pos.getX() + "  Y " + pos.getY() + "  Z " + pos.getZ();
    }
}
