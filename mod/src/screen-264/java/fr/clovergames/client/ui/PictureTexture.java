package fr.clovergames.client.ui;

import java.util.Base64;
import net.minecraft.client.renderer.texture.Base64TextureProvider2d;

/** Le fournisseur de 26.4 conserve le PNG pour les rechargements de ressources. */
abstract class PictureTexture {
    private volatile Base64TextureProvider2d provider;
    volatile boolean failed;

    void prepare(byte[] png) {
        provider = new Base64TextureProvider2d(Base64.getEncoder().encodeToString(png));
    }

    boolean prepared() {
        return provider != null;
    }

    void discard() {
        provider = null;
    }

    Base64TextureProvider2d upload() {
        Base64TextureProvider2d pending = provider;
        discard();
        return pending;
    }
}
