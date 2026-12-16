package fr.clovergames.client.ui;

import fr.clovergames.client.Friends;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

/** Bouton de la barre du menu Clover, dessiné comme le menu. Minecraft 26.4. */
public final class MenuButton extends Button {
    private final CloverMenu.Tab page;

    public MenuButton(int x, int y, int width, CloverMenu.Tab page, Runnable press) {
        super(x, y, width, CloverMenu.ENTRY_SIZE, Component.literal(page.label), button -> {
            if (page == CloverMenu.Tab.INTERFACE) GameControls.open();
            else press.run();
        }, DEFAULT_NARRATION);
        this.page = page;
        if (page == CloverMenu.Tab.ACCOUNT) CloverMenu.closeAccounts();
        Friends.refresh(() -> {});
    }

    @Override
    protected void extractContents(GuiGraphicsExtractor graphics) {
        Canvas canvas = CloverScreen.canvas(graphics, Minecraft.getInstance().font);
        CloverMenu.entry(canvas, getX(), getY(), width, height, isHovered() || isFocused(), page);
        // Menu du bouton Compte : dessiné à la fin de l'écran, par-dessus logo et textes.
        if (page == CloverMenu.Tab.ACCOUNT && CloverMenu.accountsOpen()) CloverMenu.queueAccounts(canvas, getX() + width, getY() + height + 3, graphics.mouseX(), graphics.mouseY());
    }

    /** Menu des comptes ouvert : il prend tous les clics (dehors, il se ferme). */
    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
        if (page == CloverMenu.Tab.ACCOUNT && CloverMenu.accountsOpen()) {
            if (!CloverMenu.accountsClick(event.x(), event.y())) CloverMenu.closeAccounts();
            return true;
        }
        return super.mouseClicked(event, doubleClick);
    }

    @Override
    public boolean isMouseOver(double x, double y) {
        return page == CloverMenu.Tab.ACCOUNT && CloverMenu.accountsOpen() || super.isMouseOver(x, y);
    }
}
