package fr.clovergames.client.ui;

import com.mojang.blaze3d.vertex.PoseStack;
import fr.clovergames.client.Compat;
import fr.clovergames.client.Friends;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.Button;

/** Bouton de la barre du menu Clover, dessiné comme le menu. Minecraft 1.16 à 1.19.2. */
public final class MenuButton extends Button {
    private final CloverMenu.Tab page;

    public MenuButton(int x, int y, int width, CloverMenu.Tab page, Runnable press) {
        super(x, y, width, CloverMenu.ENTRY_SIZE, Compat.text(page.label), button -> press.run());
        this.page = page;
        if (page == CloverMenu.Tab.ACCOUNT) CloverMenu.closeAccounts();
        Friends.refresh(() -> {});
    }

    @Override
    public void render(PoseStack pose, int mouseX, int mouseY, float partialTick) {
        if (!visible) return;
        int x = this.x, y = this.y;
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
