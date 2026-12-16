package fr.clovergames.client.ui;

import net.minecraft.client.gui.screen.Screen;
import static fr.clovergames.client.ui.HudSource.GAME;

final class LegacyScreen extends Screen {
    private final PortablePanel panel = new PortablePanel(() -> GAME.setScreen(null));

    @Override public void render(int x, int y, float delta) { panel.render(LegacyCanvas.INSTANCE, width, height, x, y); }
    @Override public boolean mouseClicked(double x, double y, int button) { return panel.click((int) x, (int) y, button); }
    @Override public boolean mouseReleased(double x, double y, int button) { return panel.release(); }
    @Override public boolean mouseScrolled(double wheel) { return panel.scroll(wheel); }
    @Override public boolean keyPressed(int key, int scan, int mods) { return panel.key(key); }
}
