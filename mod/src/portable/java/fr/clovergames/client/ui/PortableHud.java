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
    private static final Clicks LEFT = new Clicks(), RIGHT = new Clicks();
    private static final DateTimeFormatter CLOCK_FORMAT = DateTimeFormatter.ofPattern("HH:mm");
    private static final String[] COMPASS = {"Sud", "Sud-ouest", "Ouest", "Nord-ouest", "Nord", "Nord-est", "Est", "Sud-est"};
    private static final EnumMap<Indicator, String> labels = new EnumMap<>(Indicator.class);
    private static final int[] graph = new int[36];
    private static int cursor, frames, fps;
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
            frames = fps = cursor = 0;
            timer = elapsed = nextRefresh = 0;
            java.util.Arrays.fill(graph, 0);
            labels.clear();
            ZOOM.reset();
            HudSource.reset();
            settings.enter(current == null ? null : HudSource.server());
        }
        if (restore > 0 && --restore == 0) finishPhoto();
        if (!HudSource.playing()) ZOOM.reset();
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

    public static void click(boolean left) {
        if (settings.widget(CPS).enabled && HudSource.playing()) (left ? LEFT : RIGHT).press(System.nanoTime() / 1_000_000);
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

    static String keys(boolean up, boolean left, boolean down, boolean right, boolean jump) {
        return (up ? "↑ " : "· ") + (left ? "← " : "· ") + (down ? "↓ " : "· ") + (right ? "→" : "·") + (jump ? " Saut" : "");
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

    private static void crosshair(HudCanvas c, int x, int y) {
        ClientSettings.Layout layout = settings.layout();
        int r = layout.radius, color = ClientSettings.COLORS[layout.tint];
        if (layout.crosshair == 1) {
            int d = r / 3;
            c.fill(x - d, y - d, x + d + 1, y + d + 1, color);
        } else {
            int gap = layout.crosshair == 2 ? 0 : 2;
            c.fill(x - r, y, x + 1 - gap, y + 1, color);
            c.fill(x + gap, y, x + r + 1, y + 1, color);
            c.fill(x, y - r, x + 1, y + 1 - gap, color);
            c.fill(x, y + gap, x + 1, y + r + 1, color);
        }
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
        if (customCrosshair()) crosshair(canvas, width / 2, height / 2);
        long now = System.nanoTime();
        if (settings.widget(FPS).enabled || settings.widget(GRAPH).enabled) {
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
                    case GRAPH: graph[cursor++ % graph.length] = fps;
                    case FPS: label = fps == 0 ? null : fps + " FPS"; break;
                    case CLOCK: label = LocalTime.now().format(CLOCK_FORMAT); break;
                    case TIMER: label = "Chrono " + duration((elapsed + (running() ? now - timer : 0)) / 1_000_000_000L); break;
                    case SESSION: label = "Partie " + duration((now - session) / 1_000_000_000L); break;
                    case CPS: label = "CPS " + LEFT.count(now / 1_000_000) + " / " + RIGHT.count(now / 1_000_000); break;
                    case KEYS: continue;
                    default: label = HudSource.label(id);
                }
                labels.put(id, label);
            }
        }
        if (settings.widget(KEYS).enabled) labels.put(KEYS, HudSource.label(KEYS));
        for (Indicator id : ALL) {
            String label = labels.get(id);
            if (label != null && allowed(id, settings)) draw(canvas, width, height, id, settings.widget(id), label, false);
        }
        if (settings.indicator && ZOOM.active() && now < showZoom) {
            String label = "×" + Math.round(10 * ZOOM.factor()) / 10.0;
            canvas.text(label, (width - canvas.width(label)) / 2, height / 2 + 14, ClientSettings.COLORS[0], true);
        }
    }

    static int draw(HudCanvas c, int width, int height, Indicator id, ClientSettings.Widget item, String label, boolean selected) {
        float scale = item.scale / 100f;
        int extra = id == GRAPH ? graph.length + 4 : 0;
        int limit = Math.max(10, (int) ((width - 8) / scale) - 10 - extra);
        if (label.length() > 160) label = label.substring(0, 160);
        if (c.width(label) > limit) {
            while (label.length() > 1 && c.width(label) > limit - 8) label = label.substring(0, label.length() - 1);
            label += "…";
        }
        int w = (int) Math.ceil((c.width(label) + 10 + extra) * scale), h = (int) Math.ceil(16 * scale);
        int x = item.position.x(width, w), y = item.position.y(height, h);
        if (selected) c.fill(x - 1, y - 1, x + w + 1, y + h + 1, 0xFF34764D);
        if (item.background != 0) c.fill(x, y, x + w, y + h, item.background * 255 / 100 << 24 | 0x100E0B);
        c.scaled(label, x + Math.round(5 * scale), y + Math.round(4 * scale), ClientSettings.COLORS[item.color], scale);
        if (id == GRAPH) {
            int peak = 1;
            for (int sample : graph) peak = Math.max(peak, sample);
            for (int i = 0; i < graph.length; i++) {
                int px = x + w - Math.round((graph.length + 4 - i) * scale);
                int py = y + h - Math.round((3 + graph[(cursor + i) % graph.length] * 10 / peak) * scale);
                c.fill(px, py, px + Math.round(scale), py + 2, ClientSettings.COLORS[1]);
            }
        }
        return w;
    }
}
