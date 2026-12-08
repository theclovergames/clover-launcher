package fr.clovergames.client;

import java.util.UUID;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawableHelper;
import net.minecraft.util.Identifier;

/**
 * Trèfle devant le nom d'un joueur du launcher. Pas de police par texte avant la 1.16 : le nom
 * reçoit un préfixe invisible (codes de couleur vides, puis la place du trèfle en espaces), et le
 * trèfle est dessiné là où la police écrit ce préfixe ({@link #draw}). La largeur des colonnes de la
 * tablist et du fond des nametags en tient compte d'elle-même.
 */
public final class Badge {
    /** Trois `§r` (aucun texte n'en commence par trois) et 12 px d'espaces : le trèfle (9 px), puis 3 px. */
    public static final String PREFIX = "§r§r§r   ";
    private static final int SIZE = 9;
    static final String TEXTURE = "/assets/cloverclient/textures/font/badge.png";
    private static Identifier texture;
    /** Désactivé pour la partie si l'API de cette version ne répond pas comme prévu. */
    private static boolean broken;

    private Badge() {}

    public static String decorate(UUID player, String name) {
        return name == null || broken || !Presence.has(player) ? name : PREFIX + name;
    }

    /** Appelé par la police avant d'écrire `text` en (`x`, `y`), sur le thread du rendu. */
    public static void draw(String text, float x, float y, int color) {
        if (broken || text == null || !text.startsWith(PREFIX)) return;
        try {
            MinecraftClient client = MinecraftClient.getInstance();
            if (texture == null) {
                texture = client.getTextureManager().registerDynamicTexture("cloverclient_badge", Textures.badge());
            }
            // La police rend opaque une couleur sans alpha ; le nametag vu à travers les murs est translucide.
            int alpha = color >>> 24 == 0 ? 255 : color >>> 24;
            client.getTextureManager().bindTexture(texture);
            Textures.prepare(alpha / 255f);
            DrawableHelper.drawTexture((int) x, (int) y - 1, 0, 0, SIZE, SIZE, SIZE, SIZE);
        } catch (Exception | LinkageError e) {
            broken = true;
        }
    }
}
