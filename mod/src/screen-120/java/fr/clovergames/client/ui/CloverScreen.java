package fr.clovergames.client.ui;

import fr.clovergames.client.Friends;
import java.util.function.Consumer;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

/** Écran du menu Clover, Minecraft 1.20 à 1.21.8 : `GuiGraphics`. */
public final class CloverScreen extends Screen {
    private final PortableMenu menu;

    public CloverScreen(Screen parent, Friends.Publish publish, Consumer<Screen> show) {
        super(Component.literal("Clover"));
        menu = new PortableMenu(parent, publish, show);
    }

    @Override
    public void onClose() {
        menu.close();
    }

    @Override
    public void render(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
        // Le rendu du jeu, même sans widget : d'autres mods s'y accrochent pour suivre l'écran
        // ouvert, et prennent sinon les clics.
        super.render(graphics, mouseX, mouseY, partialTick);
        menu.render(canvas(graphics, font), width, height, mouseX, mouseY);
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

    /** Molette jusqu'à 1.20.1. */
    public boolean mouseScrolled(double x, double y, double amount) {
        return menu.scroll(amount);
    }

    /** Molette depuis 1.20.2. */
    public boolean mouseScrolled(double x, double y, double scrollX, double scrollY) {
        return menu.scroll(scrollY);
    }

    /** Toile de dessin sur l'API de rendu de cette version. */
    public static Canvas canvas(GuiGraphics graphics, Font font) {
        return new Canvas() {
            @Override
            public void scaled(String label, int x, int y, int color, float scale, boolean shadow) {
                Blit.push(graphics, scale);
                text(label, Math.round(x / scale), Math.round(y / scale), color, shadow);
                Blit.pop(graphics);
            }

            @Override
            public void fill(int x0, int y0, int x1, int y1, int argb) {
                graphics.fill(x0, y0, x1, y1, argb);
            }

            @Override
            public void text(String text, int x, int y, int argb, boolean shadow) {
                graphics.drawString(font, text, x, y, argb, shadow);
            }

            @Override
            public int width(String text) {
                return font.width(text);
            }

            @Override
            public void above(Runnable draw) {
                Blit.above(graphics, draw);
            }

            @Override
            public void image(Pixels pixels, int x, int y, int w, int h) {
                Blit.draw(graphics, pixels, x, y, w, h);
            }
        };
    }
}
