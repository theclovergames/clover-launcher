package fr.clovergames.client.ui;

/** Position relative au bord ou au centre le plus proche, en pixels d'interface. */
final class HudPosition {
    int anchorX, anchorY, offsetX = 6, offsetY = 6;

    int x(int width, int w) { return coordinate(width - w, anchorX, offsetX); }
    int y(int height, int h) { return coordinate(height - h, anchorY, offsetY); }

    void place(int x, int y, int width, int height, int w, int h) {
        int dx = Math.max(0, width - w), dy = Math.max(0, height - h);
        anchorX = anchor(dx, x);
        anchorY = anchor(dy, y);
        offsetX = coordinate(dx, 0, x) - dx * anchorX / 2;
        offsetY = coordinate(dy, 0, y) - dy * anchorY / 2;
    }

    private static int anchor(int space, int value) {
        return value < space / 4 ? 0 : value > space * 3 / 4 ? 2 : 1;
    }

    private static int coordinate(int space, int anchor, int offset) {
        if (space < 8) return Math.max(0, space / 2);
        return (int) Math.max(4L, Math.min(space - 4L, (long) space * anchor / 2 + offset));
    }

    static int clamp(int value, int min, int max) {
        return Math.max(min, Math.min(max, value));
    }
}
