package fr.clovergames.client.ui;

/** Clics d'un bouton de souris pendant la dernière seconde. */
final class Clicks {
    private final long[] times = new long[128];
    private int next, size;
    private boolean down;

    void button(boolean pressed, long now) {
        down = pressed;
        if (pressed) press(now);
    }

    boolean active(long now) {
        return down || size > 0 && now - times[(next + times.length - 1) % times.length] < 65;
    }

    void reset() {
        size = next = 0;
        down = false;
    }

    void press(long now) {
        times[next] = now;
        next = (next + 1) % times.length;
        size = Math.min(times.length, size + 1);
    }

    int count(long now) {
        while (size > 0 && now - times[(next + times.length - size) % times.length] >= 1000) size--;
        return size;
    }
}
