package fr.clovergames.client.ui;

/** Grossissement de la caméra en temps réel, indépendant de la cadence du jeu. */
final class Zoom {
    private boolean active;
    private double start = 1, factor = 1, target = 1, elapsed;

    boolean active() { return active; }
    double factor() { return factor; }

    void press(boolean toggle, int initial) {
        active = !toggle || !active;
        aim(active ? initial : 1);
    }

    void release(boolean toggle) {
        if (!toggle) {
            active = false;
            aim(1);
        }
    }

    boolean scroll(double amount, int limit) {
        if (!active || amount == 0) return false;
        aim(Math.max(1, Math.min(limit, target * Math.pow(1.25, amount))));
        return true;
    }

    void reset() {
        active = false;
        start = factor = target = 1;
    }

    private void aim(double next) {
        if (next == target) return;
        start = factor;
        target = next;
        elapsed = 0;
    }

    double update(double seconds, int durationMs) {
        if (factor == target) return factor;
        elapsed += seconds * 1000;
        double t = durationMs == 0 ? 1 : Math.max(0, Math.min(1, elapsed / durationMs));
        factor = t >= 1 ? target : start + (target - start) * (1 - Math.pow(1 - t, 3));
        return factor;
    }
}
