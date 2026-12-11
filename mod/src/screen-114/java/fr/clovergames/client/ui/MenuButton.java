package fr.clovergames.client.ui;

import fr.clovergames.client.Friends;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.Button;

/** Bouton de la barre du menu Clover, dessiné comme le menu. Minecraft 1.14 et 1.15. */
public final class MenuButton extends Button {
    private final CloverMenu.Tab page;

    public MenuButton(int x, int y, int width, CloverMenu.Tab page, Runnable press) {
        super(x, y, width, CloverMenu.ENTRY_SIZE, page.label, button -> press.run());
        this.page = page;
        if (page == CloverMenu.Tab.ACCOUNT) CloverMenu.closeAccounts();
        Friends.refresh(() -> {});
    }

    @Override
    public void renderButton(int mouseX, int mouseY, float partialTick) {
        Canvas canvas = CloverScreen.canvas(Minecraft.getInstance().font);
        CloverMenu.entry(canvas, x, y, width, height, isHovered(), page);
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
