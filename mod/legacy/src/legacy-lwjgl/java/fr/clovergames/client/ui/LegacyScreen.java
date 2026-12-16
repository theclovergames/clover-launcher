package fr.clovergames.client.ui;

import net.minecraft.client.gui.screen.Screen;
import org.lwjgl.input.Mouse;

final class LegacyScreen extends Screen {
    private final PortablePanel panel = new PortablePanel(HudSource::close);

    @Override public void render(int x, int y, float delta) { panel.render(LegacyCanvas.INSTANCE, width, height, x, y); }
    @Override protected void mouseClicked(int x, int y, int button) { panel.click(x, y, button); }
    @Override protected void mouseReleased(int x, int y, int button) { panel.release(); }
    @Override public void handleMouse() {
        super.handleMouse();
        if (Mouse.getEventDWheel() != 0) panel.scroll(Mouse.getEventDWheel());
    }
    @Override protected void keyPressed(char character, int code) {
        if (code == 1 || code == 54) panel.close();
        else if (code == 15) panel.key(258);
        else if (code == 11) panel.key(48);
        else if (code >= 2 && code <= 5) panel.key(code + 47);
    }
}
