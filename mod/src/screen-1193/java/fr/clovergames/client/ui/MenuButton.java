package fr.clovergames.client.ui;

import com.mojang.blaze3d.vertex.PoseStack;
import fr.clovergames.client.Friends;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.Button;
import net.minecraft.network.chat.Component;

/** Bouton de la barre du menu Clover, dessiné comme le menu. Minecraft 1.19.3 et 1.19.4. */
public final class MenuButton extends Button {
    private final CloverMenu.Tab page;

    public MenuButton(int x, int y, int width, CloverMenu.Tab page, Runnable press) {
        super(x, y, width, CloverMenu.ENTRY_SIZE, Component.literal(page.label), button -> press.run(), DEFAULT_NARRATION);
        this.page = page;
        if (page == CloverMenu.Tab.ACCOUNT) CloverMenu.closeAccounts();
        Friends.refresh(() -> {});
    }

    @Override
    public void render(PoseStack pose, int mouseX, int mouseY, float partialTick) {
        if (!visible) return;
        int x = getX(), y = getY();
        Canvas canvas = CloverScreen.canvas(pose, Minecraft.getInstance().font);
        CloverMenu.entry(canvas, x, y, width, height, mouseX >= x && mouseY >= y && mouseX < x + width && mouseY < y + height, page);
        // Menu du bouton Compte : dessiné à la fin de l'écran, par-dessus logo et textes.
        if (page == CloverMenu.Tab.ACCOUNT && CloverMenu.accountsOpen()) CloverMenu.queueAccounts(canvas, x + width, y + height + 3, mouseX, mouseY);
    }

    /** Menu des comptes ouvert : il prend tous les clics (dehors, il se ferme). */
    @Override
    public boolean mouseClicked(double x, double y, int button) {
        if (page == CloverMenu.Tab.ACCOUNT && CloverMenu.accountsOpen()) {
            if (!CloverMenu.accountsClick(x, y)) CloverMenu.closeAccounts();
            return true;
        }
        return super.mouseClicked(x, y, button);
    }

    @Override
    public boolean isMouseOver(double x, double y) {
        return page == CloverMenu.Tab.ACCOUNT && CloverMenu.accountsOpen() || super.isMouseOver(x, y);
    }
}
