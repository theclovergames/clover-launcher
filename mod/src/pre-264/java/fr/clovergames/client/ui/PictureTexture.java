package fr.clovergames.client.ui;

import com.mojang.blaze3d.platform.NativeImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.lang.reflect.Constructor;
import java.util.function.Supplier;
import net.minecraft.client.renderer.texture.DynamicTexture;

/** Jusqu'à 26.3, le jeu reçoit directement une image native. */
abstract class PictureTexture {
    private volatile NativeImage image;
    volatile boolean failed;

    void prepare(byte[] png) throws IOException {
        image = NativeImage.read(new ByteArrayInputStream(png));
    }

    boolean prepared() {
        return image != null;
    }

    void discard() {
        NativeImage unsent = image;
        image = null;
        if (unsent != null) unsent.close();
    }

    /**
     * Texture de la capture décodée, une fois, sur le thread du rendu ; `null` si la version la
     * refuse (l'image passe alors en échec). Le constructeur est cherché par types : il prend un nom
     * en plus de l'image depuis 1.21.5.
     */
    DynamicTexture upload() {
        NativeImage decoded = image;
        image = null;
        try {
            for (Constructor<?> constructor : DynamicTexture.class.getConstructors()) {
                Class<?>[] types = constructor.getParameterTypes();
                if (types.length == 1 && types[0] == NativeImage.class) return (DynamicTexture) constructor.newInstance(decoded);
                if (types.length == 2 && types[1] == NativeImage.class && types[0] == Supplier.class) return (DynamicTexture) constructor.newInstance((Supplier<String>) () -> "Clover picture", decoded);
                if (types.length == 2 && types[1] == NativeImage.class && types[0] == String.class) return (DynamicTexture) constructor.newInstance("Clover picture", decoded);
            }
        } catch (ReflectiveOperationException | RuntimeException e) {
            System.out.println("[cloverclient] texture refusée : " + e);
        }
        decoded.close();
        failed = true;
        return null;
    }
}
