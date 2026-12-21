package fr.clovergames.client.ui;

final class Rotation {
    private Rotation() {}

    static float drag(float yaw, double dx) {
        return (float) Math.IEEEremainder(yaw - dx * 2, 360);
    }

    static float head(float yaw, double dx) {
        double follow = Math.clamp(1 - Math.abs(yaw) / 85, 0, 1);
        return (float) (follow * Math.clamp(-yaw - Math.toDegrees(Math.atan(dx / 85)), -35, 35));
    }
}
