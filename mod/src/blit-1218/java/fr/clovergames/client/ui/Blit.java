package fr.clovergames.client.ui;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.ResourceLocation;

/** Capture en texture dans l'interface, Minecraft 1.21.8 et 1.21.10 : `GuiGraphics` et `RenderPipelines`. */
final class Blit {
    private static int textures;

    private Blit() {}

    /** Pixels de l'écran par unité d'interface : la capture est envoyée à cette définition. */
    static void push(GuiGraphics graphics, float scale) {
        graphics.pose().pushMatrix().scale(scale);
    }

    static void pop(GuiGraphics graphics) {
        graphics.pose().popMatrix();
    }

    static int scale() {
        return Math.max(1, (int) Math.round(Minecraft.getInstance().getWindow().getGuiScale()));
    }

    static void draw(GuiGraphics graphics, Pixels pixels, int x, int y, int w, int h) {
        if (pixels.texture == null) {
            DynamicTexture texture = pixels.upload();
            if (texture == null) return;
            ResourceLocation id = ResourceLocation.tryParse("cloverclient:picture/" + textures++);
            Minecraft.getInstance().getTextureManager().register(id, texture);
            pixels.texture = id;
            pixels.release = () -> Minecraft.getInstance().getTextureManager().release(id);
        }
        ResourceLocation id = (ResourceLocation) pixels.texture;
        int tw = pixels.width, th = pixels.height;
        graphics.blit(RenderPipelines.GUI_TEXTURED, id, x, y, 0, 0, w, h, tw, th, tw, th);
    }

    /** Interface sans profondeur depuis 1.21.6 : une couche au-dessus de tout ce qui précède, texte compris. */
    static void above(GuiGraphics graphics, Runnable draw) {
        graphics.nextStratum();
        draw.run();
    }
}
