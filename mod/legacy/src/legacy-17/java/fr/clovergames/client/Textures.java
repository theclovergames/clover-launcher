package fr.clovergames.client;

import java.io.IOException;
import java.io.InputStream;
import javax.imageio.ImageIO;
import net.minecraft.client.texture.NativeImageBackedTexture;
import org.lwjgl.opengl.GL11;

/** Texture du trèfle, chargée depuis le JAR sans passer par les ressources du jeu (1.7). */
final class Textures {
    private Textures() {}

    static NativeImageBackedTexture badge() throws IOException {
        try (InputStream in = Badge.class.getResourceAsStream(Badge.TEXTURE)) {
            return new NativeImageBackedTexture(ImageIO.read(in));
        }
    }

    /** Transparence du trèfle, couleur d'origine (pas de `GlStateManager` avant la 1.8). */
    static void prepare(float alpha) {
        GL11.glEnable(GL11.GL_BLEND);
        GL11.glColor4f(1f, 1f, 1f, alpha);
    }
}
