package fr.clovergames.client.ui;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Point fixe dans un message de groupe. Seule la date du site détermine sa durée de vie. */
final class Meeting {
    static final long LIFETIME = 600_000L;
    private static final String PREFIX = "Rendez-vous Clover · ";
    private static final Pattern FORMAT = Pattern.compile(PREFIX
            + "([a-z0-9_.-]{1,32}:[a-z0-9_./-]{1,64}) · X (-?[0-9]{1,8}) Y (-?[0-9]{1,4}) Z (-?[0-9]{1,8})");
    private static final String[] BEARINGS = {"devant", "avant droit", "droite", "arrière droit",
            "derrière", "arrière gauche", "gauche", "avant gauche"};
    final String dimension;
    final int x, y, z;
    final long expires;

    Meeting(String dimension, int x, int y, int z, long at) {
        this.dimension = dimension;
        this.x = x;
        this.y = y;
        this.z = z;
        expires = at + LIFETIME;
    }

    String coordinates() { return "X " + x + " Y " + y + " Z " + z; }
    String text() { return PREFIX + dimension + " · " + coordinates(); }

    static Meeting parse(String text, long at, long now) {
        if (at <= now - LIFETIME || at > now + 5_000 || text.length() > 180 || !text.startsWith(PREFIX)) return null;
        Matcher match = FORMAT.matcher(text);
        if (!match.matches()) return null;
        int x = Integer.parseInt(match.group(2)), y = Integer.parseInt(match.group(3)), z = Integer.parseInt(match.group(4));
        if (Math.abs(x) > 30_000_000 || Math.abs(z) > 30_000_000 || y < -2032 || y > 2031) return null;
        return new Meeting(match.group(1), x, y, z, at);
    }

    boolean arrived(int px, int py, int pz) {
        return Math.hypot(x - px, z - pz) <= 3 && Math.abs(y - py) <= 3;
    }

    String guidance(String world, int px, int py, int pz, float yaw) {
        long minutes = Math.max(1, (expires - System.currentTimeMillis() + 59_999) / 60_000L);
        String target = dimension.replace("minecraft:", "");
        if (dimension.equals(world)) {
            long distance = Math.round(Math.hypot(x - px, z - pz));
            int dy = y - py;
            target = (distance <= 3 ? "" : bearing(px, pz, yaw) + " · " + distance + " m")
                    + (Math.abs(dy) <= 3 ? "" : " Y " + (dy > 0 ? "+" : "") + dy);
        }
        return "RDV " + target + " · " + minutes + " min";
    }

    String bearing(int px, int pz, float yaw) {
        double heading = Math.toDegrees(Math.atan2(px - x, z - pz));
        return BEARINGS[Math.floorMod((int) Math.round((heading - yaw) / 45), 8)];
    }
}
