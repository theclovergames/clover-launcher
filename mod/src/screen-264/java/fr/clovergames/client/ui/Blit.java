package fr.clovergames.client.ui;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.GuiPipeline;
import net.minecraft.client.renderer.texture.Base64TextureProvider2d;
import net.minecraft.resources.Identifier;

/** Capture en texture dans l'interface, Minecraft 26.4 : `GuiGraphicsExtractor` et `Identifier`. */
final class Blit {
    private static int textures;

    private Blit() {}

    /** Pixels de l'écran par unité d'interface : la capture est envoyée à cette définition. */
    static int scale() {
        return Math.max(1, (int) Math.round(Minecraft.getInstance().getWindow().getGuiScale()));
    }

    static void draw(GuiGraphicsExtractor graphics, Pixels pixels, int x, int y, int w, int h) {
        if (pixels.texture == null) {
            Base64TextureProvider2d texture = pixels.upload();
            if (texture == null) return;
            Identifier id = Identifier.tryParse("cloverclient:picture/" + textures++);
            Minecraft.getInstance().getTextureManager().registerProvider(id, texture);
            pixels.texture = id;
            pixels.release = () -> Minecraft.getInstance().getTextureManager().release(id);
        }
        Identifier id = (Identifier) pixels.texture;
        int tw = pixels.width, th = pixels.height;
        graphics.blit(GuiPipeline.TEXTURED, id, x, y, 0, 0, w, h, tw, th, tw, th);
    }
}
