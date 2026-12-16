package fr.clovergames.client.ui;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.renderer.RenderType;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.ResourceLocation;

/** Capture en texture dans l'interface, Minecraft 1.21.4 et 1.21.5 : `GuiGraphics` et `RenderType`. */
final class Blit {
    private static int textures;

    private Blit() {}

    /** Pixels de l'écran par unité d'interface : la capture est envoyée à cette définition. */
    static void push(GuiGraphics graphics, float scale) {
        graphics.pose().pushPose();
        graphics.pose().scale(scale, scale, 1);
    }

    static void pop(GuiGraphics graphics) {
        graphics.pose().popPose();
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
        graphics.blit(RenderType::guiTextured, id, x, y, 0, 0, w, h, tw, th, tw, th);
    }

    /** Le texte de 1.20 à 1.21.5 s'écrit en profondeur : sans recul, celui de la page perce la fenêtre. */
    static void above(GuiGraphics graphics, Runnable draw) {
        graphics.pose().pushPose();
        graphics.pose().translate(0, 0, 200);
        draw.run();
        graphics.pose().popPose();
    }
}
