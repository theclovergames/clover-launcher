package fr.clovergames.client.ui;

import fr.clovergames.client.Friends;
import java.util.function.Consumer;
import net.minecraft.client.gui.screens.Screen;

/** Les réglages locaux restent accessibles même si le launcher ou le site est hors ligne. */
final class PortableMenu {
    private final CloverMenu menu;
    private final PortablePanel panel;

    PortableMenu(Screen parent, Friends.Publish publish, Consumer<Screen> show) {
        if (CloverMenu.takeInterface()) {
            menu = null;
            panel = new PortablePanel(() -> show.accept(parent));
        } else {
            panel = null;
            menu = new CloverMenu(parent, publish, show);
            HudSource.bind(menu);
        }
    }

    void render(Canvas canvas, int width, int height, int mouseX, int mouseY) {
        if (panel != null) panel.render(canvas, width, height, mouseX, mouseY);
        else menu.render(canvas, width, height, mouseX, mouseY);
    }

    void close() { if (panel != null) panel.close(); else menu.close(); }
    boolean typing() { return menu != null && menu.typing(); }
    boolean type(String text) { return menu != null && menu.type(text); }
    boolean click(double x, double y, int button) {
        return panel != null ? panel.click((int) x, (int) y, button) : menu.click(x, y, button);
    }
    boolean release() { return panel != null && panel.release(); }
    boolean key(int key) { return panel != null ? panel.key(key) : menu.key(key); }
    boolean scroll(double amount) { return panel != null ? panel.scroll(amount) : menu.scroll(amount); }
}
