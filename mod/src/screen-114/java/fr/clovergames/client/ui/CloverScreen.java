package fr.clovergames.client.ui;

import fr.clovergames.client.Friends;
import java.util.function.Consumer;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiComponent;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.TextComponent;

/** Écran du menu Clover, Minecraft 1.14 et 1.15 : `render(int, int, float)`, dessin statique. */
public final class CloverScreen extends Screen {
    private final PortableMenu menu;

    public CloverScreen(Screen parent, Friends.Publish publish, Consumer<Screen> show) {
        super(new TextComponent("Clover"));
        menu = new PortableMenu(parent, publish, show);
    }

    @Override
    public void onClose() {
        menu.close();
    }

    @Override
    public void render(int mouseX, int mouseY, float partialTick) {
        // Le rendu du jeu, même sans widget : d'autres mods s'y accrochent pour suivre l'écran
        // ouvert, et prennent sinon les clics.
        super.render(mouseX, mouseY, partialTick);
        menu.render(canvas(font), width, height, mouseX, mouseY);
    }

    @Override
    public boolean mouseClicked(double x, double y, int button) {
        return menu.click(x, y, button);
    }

    @Override
    public boolean mouseReleased(double x, double y, int button) {
        return menu.release() || super.mouseReleased(x, y, button);
    }

    @Override
    public boolean charTyped(char c, int modifiers) {
        return menu.type(String.valueOf(c));
    }

    @Override
    public boolean keyPressed(int key, int scancode, int modifiers) {
        return menu.key(key) || super.keyPressed(key, scancode, modifiers);
    }

    @Override
    public boolean mouseScrolled(double x, double y, double amount) {
        return menu.scroll(amount);
    }

    /** Toile de dessin sur l'API de rendu de cette version. */
    public static Canvas canvas(Font font) {
        return new Canvas() {
            @Override
            public void scaled(String label, int x, int y, int color, float scale, boolean shadow) {
                org.lwjgl.opengl.GL11.glPushMatrix();
                org.lwjgl.opengl.GL11.glScalef(scale, scale, 1);
                text(label, Math.round(x / scale), Math.round(y / scale), color, shadow);
                org.lwjgl.opengl.GL11.glPopMatrix();
            }

            @Override
            public void fill(int x0, int y0, int x1, int y1, int argb) {
                GuiComponent.fill(x0, y0, x1, y1, argb);
            }

            @Override
            public void text(String text, int x, int y, int argb, boolean shadow) {
                if (shadow) font.drawShadow(text, x, y, argb);
                else font.draw(text, x, y, argb);
            }

            @Override
            public int width(String text) {
                return font.width(text);
            }

            @Override
            public void image(Pixels pixels, int x, int y, int w, int h) {
                Blit.draw(pixels, x, y, w, h);
            }
        };
    }
}
