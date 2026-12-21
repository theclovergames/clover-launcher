package fr.clovergames.client.ui;

import net.minecraft.client.gui.DrawableHelper;
import org.lwjgl.opengl.GL11;
import static fr.clovergames.client.ui.HudSource.GAME;

final class LegacyCanvas implements HudCanvas {
    static final LegacyCanvas INSTANCE = new LegacyCanvas();

    @Override public void fill(int x0, int y0, int x1, int y1, int color) { DrawableHelper.fill(x0, y0, x1, y1, color); }
    @Override public void text(String label, int x, int y, int color, boolean shadow) { LegacyApi.text(label, x, y, color, shadow); }
    @Override public int width(String label) { return GAME.textRenderer.getStringWidth(label); }
    @Override public void scaled(String label, int x, int y, int color, float scale, boolean shadow) {
        if (scale == 1) { text(label, x, y, color, shadow); return; }
        GL11.glPushMatrix();
        try {
            GL11.glTranslatef(x, y, 0);
            GL11.glScalef(scale, scale, 1);
            text(label, 0, 0, color, shadow);
        } finally { GL11.glPopMatrix(); }
    }
}
