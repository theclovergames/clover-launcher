package fr.clovergames.client.ui;

import com.mojang.blaze3d.systems.RenderSystem;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiComponent;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.ResourceLocation;

/** Capture en texture dans l'interface, Minecraft 1.15 : texture liée, couleur remise à blanc après les rectangles. */
final class Blit {
    private static int textures;

    private Blit() {}

    /** Pixels de l'écran par unité d'interface : la capture est envoyée à cette définition. */
    static int scale() {
        return Math.max(1, (int) Math.round(Minecraft.getInstance().getWindow().getGuiScale()));
    }

    static void draw(Pixels pixels, int x, int y, int w, int h) {
        if (pixels.texture == null) {
            DynamicTexture texture = pixels.upload();
            if (texture == null) return;
            ResourceLocation id = new ResourceLocation("cloverclient:picture/" + textures++);
            Minecraft.getInstance().getTextureManager().register(id, texture);
            pixels.texture = id;
            pixels.release = () -> Minecraft.getInstance().getTextureManager().release(id);
        }
        ResourceLocation id = (ResourceLocation) pixels.texture;
        int tw = pixels.width, th = pixels.height;
        Minecraft.getInstance().getTextureManager().bind(id);
        RenderSystem.color4f(1, 1, 1, 1);
        GuiComponent.blit(x, y, w, h, 0, 0, tw, th, tw, th);
    }
}
