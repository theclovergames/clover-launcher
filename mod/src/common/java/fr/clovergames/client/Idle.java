package fr.clovergames.client;

import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.model.geom.ModelPart;

/**
 * Le modèle du joueur de l'écran titre vit comme un joueur AFK en partie : bras qui se balancent
 * (la formule du jeu au repos) et tête qui suit le curseur, comme dans l'inventaire. Le widget du
 * jeu ne réinitialise jamais la pose, on la réécrit donc à chaque image.
 */
public final class Idle {
    /** Distance (px d'interface) à laquelle le curseur fait tourner la tête de 45°. */
    private static final double REACH = 40;
    private static final float YAW_MAX = 1.1F, PITCH_MAX = 0.7F;
    private static Field tilt, rotation;
    private static boolean rotationMissing;

    private Idle() {}

    /**
     * Pose de l'image ; `dx`, `dy` : curseur par rapport aux yeux du modèle, en px d'interface. La
     * tête compense la rotation du corps (qu'on change en glissant le modèle) pour viser le curseur.
     */
    public static void pose(Object widget, double dx, double dy, ModelPart head, ModelPart rightArm, ModelPart leftArm) {
        float t = (System.currentTimeMillis() % 3_600_000L) / 50F;
        float sway = (float) Math.cos(t * 0.09F) * 0.05F + 0.05F, swing = (float) Math.sin(t * 0.067F) * 0.05F;
        rightArm.zRot = sway;
        leftArm.zRot = -sway;
        rightArm.xRot = swing;
        leftArm.xRot = -swing;
        // Curseur à droite : la tête tourne en négatif ; la rotation du corps s'ajoute pour la compenser.
        float body = bodyYaw(widget);
        // De dos, la tête revient dans l'axe au lieu de sauter d'une épaule à l'autre.
        float yaw = (body - (float) Math.atan(dx / REACH)) * Math.max(0, Math.min(1, (float) Math.PI - Math.abs(body)));
        float pitch = (float) Math.atan(dy / REACH);
        head.yRot = Math.max(-YAW_MAX, Math.min(YAW_MAX, yaw));
        head.xRot = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, pitch)) + (float) Math.sin(t * 0.019F) * 0.03F;
    }

    /** Le widget incline tout le corps jusqu'à 50° au glisser, ce qui projette les pieds devant le torse. */
    private static float bodyYaw(Object widget) {
        if (rotation == null && !rotationMissing) {
            for (Field field : widget.getClass().getDeclaredFields()) {
                if (Modifier.isStatic(field.getModifiers()) || field.getType() != float.class) continue;
                field.setAccessible(true);
                if (tilt == null) {
                    tilt = field;
                    continue;
                }
                rotation = field;
                break;
            }
            rotationMissing = rotation == null;
        }
        try {
            if (rotation == null) return 0;
            float pitch = tilt.getFloat(widget);
            if (Math.abs(pitch) > 10) tilt.setFloat(widget, Math.copySign(10F, pitch));
            return (float) Math.toRadians(Math.IEEEremainder(rotation.getFloat(widget), 360));
        } catch (IllegalAccessException e) {
            return 0;
        }
    }

    /**
     * Valeurs de type `type` dans les champs de `owner`, ou un niveau plus bas (les modèles sont dans
     * un record avant 1.21.5). Par type et non par nom : les noms sont obfusqués en jeu. Liste vide
     * si l'accès échoue, le modèle reste alors immobile.
     */
    public static <T> List<T> find(Object owner, Class<T> type) {
        List<T> found = new ArrayList<>();
        try {
            collect(owner, type, found, 1);
        } catch (ReflectiveOperationException | RuntimeException e) {
            found.clear();
        }
        return found;
    }

    private static <T> void collect(Object owner, Class<T> type, List<T> found, int depth) throws ReflectiveOperationException {
        for (Field field : owner.getClass().getDeclaredFields()) {
            if (Modifier.isStatic(field.getModifiers()) || field.getType().isPrimitive()) continue;
            field.setAccessible(true);
            Object value = field.get(owner);
            if (type.isInstance(value)) found.add(type.cast(value));
            else if (depth > 0 && value != null && value.getClass().getName().startsWith("net.minecraft.")) collect(value, type, found, depth - 1);
        }
    }
}
