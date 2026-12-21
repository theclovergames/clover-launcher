package fr.clovergames.client.ui;

import java.io.IOException;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.EnumMap;
import java.util.Locale;
import static fr.clovergames.client.ui.Indicator.*;

/** Moteur Java 8 des versions antérieures à la 26.4. Les adaptateurs fournissent les données du jeu. */
public final class PortableHud {
    private static final Zoom ZOOM = new Zoom();
    static final HudRenderer HUD = new HudRenderer();
    private static final DateTimeFormatter CLOCK_FORMAT = DateTimeFormatter.ofPattern("HH:mm");
    private static final String[] COMPASS = {"Sud", "Sud-ouest", "Ouest", "Nord-ouest", "Nord", "Nord-est", "Est", "Sud-est"};
    private static final EnumMap<Indicator, String> labels = new EnumMap<>(Indicator.class);
    private static int frames, fps;
    private static long sampleStart, session, timer, elapsed, lastFrame, nextRefresh, showZoom;
    private static Object connection;
    private static Profile beforePhoto;
    private static boolean hiddenBeforePhoto;
    private static int restore;
    static ClientSettings settings = ClientSettings.load();
    static boolean picker;

    private PortableHud() {}

    public static void tick() {
        Object current = HudSource.connection();
        if (current != connection) {
            finishPhoto();
            connection = current;
            session = sampleStart = System.nanoTime();
            frames = fps = 0;
            timer = elapsed = nextRefresh = 0;
            HUD.reset();
            labels.clear();
            ZOOM.reset();
            HudSource.reset();
            settings.enter(current == null ? null : HudSource.server());
        }
        if (restore > 0 && --restore == 0) finishPhoto();
        if (!HudSource.playing()) {
            ZOOM.reset();
            HUD.keys.left.reset();
            HUD.keys.right.reset();
        }
    }

    static void save(ClientSettings draft) throws IOException {
        boolean photo = draft.active == Profile.PHOTO;
        if (!photo) {
            String server = HudSource.server();
            if (server != null && draft.servers.containsKey(server)) draft.servers.put(server, draft.active);
            else draft.preferred = draft.active;
        }
        draft.save();
        if (!photo) finishPhoto();
        else if (beforePhoto == null) {
            beforePhoto = settings.active;
            hiddenBeforePhoto = HudSource.hidden();
            HudSource.hide(true);
        }
        settings = draft;
        HUD.reset();
        labels.clear();
        nextRefresh = 0;
        ZOOM.reset();
    }

    private static void finishPhoto() {
        if (beforePhoto == null) return;
        if (!hiddenBeforePhoto && HudSource.hidden()) HudSource.hide(false);
        settings.active = beforePhoto;
        beforePhoto = null;
        restore = 0;
        nextRefresh = 0;
    }

    /** Le jeu garde ses raccourcis de débogage et sa capture native. */
    public static boolean key(int code, boolean down, boolean control, boolean debug) {
        if (code == KeyDefaults.ZOOM && !down) ZOOM.release(settings.toggle);
        if (!down || debug || !HudSource.playing()) return false;
        if (code == 291 && beforePhoto != null) restore = 2;
        if (code == KeyDefaults.INTERFACE) {
            picker = control;
            ZOOM.reset();
            HudSource.open();
            return true;
        }
        if (settings.zoom && code == KeyDefaults.ZOOM) {
            lastFrame = System.nanoTime();
            ZOOM.press(settings.toggle, settings.factor);
            showZoom = lastFrame + 850_000_000L;
        }
        return false;
    }

    public static boolean scroll(double amount) {
        if (!ZOOM.active() || !HudSource.playing() || !ZOOM.scroll(amount, settings.limit)) return false;
        showZoom = System.nanoTime() + 850_000_000L;
        return true;
    }

    public static void click(boolean left, boolean pressed) {
        if (settings.widget(KEYS).enabled && (!pressed || HudSource.playing())) {
            (left ? HUD.keys.left : HUD.keys.right).button(pressed, System.nanoTime() / 1_000_000);
        }
    }

    public static double fov(double base) {
        if (!ZOOM.active() && ZOOM.factor() == 1) return base;
        if (!HudSource.playing()) { ZOOM.reset(); return base; }
        long now = System.nanoTime();
        double factor = ZOOM.update((now - lastFrame) / 1.0e9, settings.duration);
        lastFrame = now;
        return Math.toDegrees(2 * Math.atan(Math.tan(Math.toRadians(base) / 2) / factor));
    }

    static String heading(float yaw) {
        return COMPASS[Math.floorMod(Math.round(yaw / 45), 8)] + " · " + Math.floorMod(Math.round(yaw), 360) + "°";
    }

    static String coordinates(double x, double y, double z) {
        return "X " + (int) Math.floor(x) + "  Y " + (int) Math.floor(y) + "  Z " + (int) Math.floor(z);
    }

    static String duration(long seconds) {
        return (seconds < 3600 ? "" : seconds / 3600 + ":") + String.format(Locale.ROOT, "%02d:%02d", seconds / 60 % 60, seconds % 60);
    }

    static boolean running() { return timer != 0; }

    public static boolean customCrosshair() {
        return HudSource.canReplaceCrosshair() && settings.layout().crosshair != 0 && connection != null && !HudSource.hidden() && !HudSource.debug()
                && HudSource.firstPerson() && HudSource.playing();
    }

    static void stopwatch(boolean clear) {
        if (clear) timer = elapsed = 0;
        else if (timer == 0) timer = System.nanoTime();
        else { elapsed += System.nanoTime() - timer; timer = 0; }
    }

    private static boolean allowed(Indicator id, ClientSettings prefs) {
        switch (id) {
            case XYZ: case HEADING: case BIOME: case MEETING:
                return !prefs.privateHud() && !HudSource.reduced();
            case SOCIAL:
                return !prefs.privateHud() && !prefs.quiet;
            default: return true;
        }
    }

    public static void render(HudCanvas canvas, int width, int height) {
        if (connection == null || connection != HudSource.connection() || HudSource.hidden() || HudSource.debug() || settings.active == Profile.PHOTO) return;
        if (customCrosshair()) HudRenderer.crosshair(canvas, width / 2, height / 2, settings.layout());
        long now = System.nanoTime();
        if (settings.widget(FPS).enabled) {
            frames++;
            if (now - sampleStart >= 1_000_000_000L) {
                fps = (int) Math.round(frames * 1.0e9 / (now - sampleStart));
                sampleStart = now;
                frames = 0;
            }
        }
        if (now >= nextRefresh) {
            nextRefresh = now + 150_000_000;
            for (Indicator id : ALL) {
                if (!settings.widget(id).enabled || !HudSource.supports(id) || !allowed(id, settings)) { labels.remove(id); continue; }
                String label;
                switch (id) {
                    case FPS:
                        if (settings.layout().graph) HUD.sample(fps);
                        label = fps == 0 ? null : fps + " FPS";
                        break;
                    case CLOCK: label = LocalTime.now().format(CLOCK_FORMAT); break;
                    case TIMER: label = "Chrono " + duration((elapsed + (running() ? now - timer : 0)) / 1_000_000_000L); break;
                    case SESSION: label = "Partie " + duration((now - session) / 1_000_000_000L); break;
                    case KEYS: HudSource.bindKeys(HUD.keys); label = ""; break;
                    default: label = HudSource.label(id);
                }
                labels.put(id, label);
            }
        }
        if (settings.widget(KEYS).enabled) HudSource.updateKeys(HUD.keys);
        for (Indicator id : ALL) {
            String label = labels.get(id);
            if (label != null && allowed(id, settings)) HUD.draw(canvas, width, height, settings.layout(), id, label, false, false);
        }
        if (settings.indicator && ZOOM.active() && now < showZoom) {
            String label = "×" + Math.round(10 * ZOOM.factor()) / 10.0;
            canvas.text(label, (width - canvas.width(label)) / 2, height / 2 + 14, ClientSettings.COLORS[0], true);
        }
    }
}
