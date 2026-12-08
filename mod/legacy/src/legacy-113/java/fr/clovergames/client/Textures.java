package fr.clovergames.client;

import com.mojang.blaze3d.platform.GlStateManager;
import java.io.IOException;
import java.io.InputStream;
import net.minecraft.class_4277;
import net.minecraft.client.texture.NativeImageBackedTexture;

/** Texture du trèfle, chargée depuis le JAR sans passer par les ressources du jeu (`class_4277` : `NativeImage`). */
final class Textures {
    private Textures() {}

    static NativeImageBackedTexture badge() throws IOException {
        try (InputStream in = Badge.class.getResourceAsStream(Badge.TEXTURE)) {
            return new NativeImageBackedTexture(class_4277.method_19472(in));
        }
    }

    /** Transparence du trèfle, couleur d'origine. */
    static void prepare(float alpha) {
        GlStateManager.enableBlend();
        GlStateManager.color(1f, 1f, 1f, alpha);
    }
}
