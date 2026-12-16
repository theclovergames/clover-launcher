package fr.clovergames.client.ui;

/** Clics d'un bouton de souris pendant la dernière seconde. */
final class Clicks {
    private final long[] times = new long[128];
    private int next, size;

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
