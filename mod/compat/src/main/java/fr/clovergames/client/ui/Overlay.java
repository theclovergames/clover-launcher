package fr.clovergames.client.ui;

import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.awt.image.DataBufferInt;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.IntBuffer;
import org.lwjgl.input.Keyboard;
import org.lwjgl.input.Mouse;
import org.lwjgl.opengl.Display;

import static org.lwjgl.glfw.GLFW.*;
import static org.lwjgl.opengl.GL11.*;
import static org.lwjgl.opengl.GL12.GL_BGRA;
import static org.lwjgl.opengl.GL15.glBindBuffer;
import static org.lwjgl.opengl.GL21.*;
import static org.lwjgl.opengl.GL30.*;

/** Mode local sans dépendance aux classes, aux mappings ou à la session Minecraft. */
public final class Overlay implements Agent.Renderer {
    private static final Zoom ZOOM = new Zoom();
    private static final IntBuffer WIDTH = integers(1), HEIGHT = integers(1);
    private static final int W = 108, H = 28;
    private static final IntBuffer LABEL = integers(W * H);
    private static final int[] UNPACK = { GL_UNPACK_ROW_LENGTH, GL_UNPACK_SKIP_ROWS, GL_UNPACK_SKIP_PIXELS };
    private static final int[] SAVED = new int[UNPACK.length];
    private static long last, sample;
    private static int frames, fps, shown = -1;
    private static int label, zoom, texture, width, height;
    private static boolean started, disabled, hide, f1;

    private static IntBuffer integers(int size) {
        return ByteBuffer.allocateDirect(4 * size).order(ByteOrder.nativeOrder()).asIntBuffer();
    }

    @Override public double scroll(double delta) {
        return ZOOM.scroll(delta, 16) ? 0 : delta;
    }

    @Override public void frame(long window) {
        if (disabled) return;
        try {
            boolean play, key, toggle;
            int w, h;
            if (window == 0) {
                if (!Display.isCreated() || !Display.isCurrent() || !Mouse.isCreated() || !Keyboard.isCreated()) return;
                play = Display.isActive() && Mouse.isGrabbed();
                key = Keyboard.isKeyDown(Keyboard.KEY_C);
                toggle = Keyboard.isKeyDown(Keyboard.KEY_F1);
                w = Display.getWidth();
                h = Display.getHeight();
            } else {
                if (glfwGetCurrentContext() != window) return;
                play = glfwGetWindowAttrib(window, GLFW_FOCUSED) != 0 && glfwGetInputMode(window, GLFW_CURSOR) == GLFW_CURSOR_DISABLED;
                key = glfwGetKey(window, GLFW_KEY_C) == GLFW_PRESS;
                toggle = glfwGetKey(window, GLFW_KEY_F1) == GLFW_PRESS;
                glfwGetFramebufferSize(window, WIDTH, HEIGHT);
                w = WIDTH.get(0);
                h = HEIGHT.get(0);
            }
            if (!started) {
                System.out.println("[Clover] Module local actif sous " + (window == 0 ? "LWJGL 2" : "GLFW"));
                started = true;
            }
            if (!play || w < W + 24 || h < H + 24) {
                ZOOM.reset();
                sample = last = frames = 0;
                f1 = toggle;
                return;
            }
            if (toggle && !f1) hide = !hide;
            f1 = toggle;
            long now = System.nanoTime();
            if (last == 0) last = sample = now;
            if (key && !ZOOM.active()) ZOOM.press(false, 3);
            if (!key && ZOOM.active()) ZOOM.release(false);
            double factor = ZOOM.update((now - last) * 1e-9, 180);
            last = now;
            frames++;
            if (now - sample >= 500_000_000L) {
                fps = (int) Math.round(frames * 1e9 / (now - sample));
                frames = 0;
                sample = now;
            }
            if (factor > 1 || (!hide && fps > 0)) draw(w, h, factor);
        } catch (Exception | LinkageError failure) {
            ZOOM.reset();
            disabled = true;
            System.err.println("[Clover] Affichage local désactivé : " + failure);
        }
    }

    // Copie sur le GPU, sans relire l'image du jeu ni changer son programme de rendu.
    private static void draw(int w, int h, double factor) {
        int read = glGetInteger(GL_READ_FRAMEBUFFER_BINDING);
        int draw = glGetInteger(GL_DRAW_FRAMEBUFFER_BINDING);
        boolean scissor = glIsEnabled(GL_SCISSOR_TEST);
        try {
            if (scissor) glDisable(GL_SCISSOR_TEST);
            if (factor > 1) {
                if (zoom == 0 || w != width || h != height) {
                    if (zoom != 0) {
                        glDeleteFramebuffers(zoom);
                        glDeleteTextures(texture);
                    }
                    zoom = target(w, h, null);
                    width = w;
                    height = h;
                }
                int x = (int) (w * (1 - 1 / factor) / 2);
                int y = (int) (h * (1 - 1 / factor) / 2);
                glBindFramebuffer(GL_READ_FRAMEBUFFER, 0);
                glBindFramebuffer(GL_DRAW_FRAMEBUFFER, zoom);
                glBlitFramebuffer(0, 0, w, h, 0, 0, w, h, GL_COLOR_BUFFER_BIT, GL_NEAREST);
                glBindFramebuffer(GL_READ_FRAMEBUFFER, zoom);
                glBindFramebuffer(GL_DRAW_FRAMEBUFFER, 0);
                glBlitFramebuffer(x, y, w - x, h - y, 0, 0, w, h, GL_COLOR_BUFFER_BIT, GL_LINEAR);
            }
            if (!hide && fps > 0) {
                if (shown != fps) updateLabel();
                glBindFramebuffer(GL_READ_FRAMEBUFFER, label);
                glBindFramebuffer(GL_DRAW_FRAMEBUFFER, 0);
                glBlitFramebuffer(0, 0, W, H, 12, h - 12, W + 12, h - H - 12, GL_COLOR_BUFFER_BIT, GL_NEAREST);
            }
        } finally {
            glBindFramebuffer(GL_READ_FRAMEBUFFER, read);
            glBindFramebuffer(GL_DRAW_FRAMEBUFFER, draw);
            if (scissor) glEnable(GL_SCISSOR_TEST);
        }
    }

    private static int labelTexture;

    private static int target(int w, int h, IntBuffer data) {
        int previous = glGetInteger(GL_TEXTURE_BINDING_2D);
        int buffer = glGetInteger(GL_PIXEL_UNPACK_BUFFER_BINDING);
        for (int i = 0; i < UNPACK.length; i++) SAVED[i] = glGetInteger(UNPACK[i]);
        try {
            if (buffer != 0) glBindBuffer(GL_PIXEL_UNPACK_BUFFER, 0);
            for (int key : UNPACK) glPixelStorei(key, 0);
            int id = data != null && label != 0 ? labelTexture : glGenTextures();
            glBindTexture(GL_TEXTURE_2D, id);
            if (data != null && label != 0) {
                glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, w, h, GL_BGRA, GL_UNSIGNED_BYTE, data);
                return label;
            }
            glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
            glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, w, h, 0, GL_BGRA, GL_UNSIGNED_BYTE, data);
            int fbo = glGenFramebuffers();
            glBindFramebuffer(GL_FRAMEBUFFER, fbo);
            glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, id, 0);
            if (glCheckFramebufferStatus(GL_FRAMEBUFFER) != GL_FRAMEBUFFER_COMPLETE)
                throw new IllegalStateException("Tampon OpenGL incomplet");
            if (data == null) texture = id;
            else labelTexture = id;
            return fbo;
        } finally {
            glBindTexture(GL_TEXTURE_2D, previous);
            for (int i = 0; i < UNPACK.length; i++) glPixelStorei(UNPACK[i], SAVED[i]);
            if (buffer != 0) glBindBuffer(GL_PIXEL_UNPACK_BUFFER, buffer);
        }
    }

    private static void updateLabel() {
        BufferedImage image = new BufferedImage(W, H, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = image.createGraphics();
        try {
            g.setColor(new Color(0x12201f));
            g.fillRect(0, 0, W, H);
            g.setColor(new Color(0x70e2ae));
            g.fillRect(0, 0, 3, H);
            g.setFont(new Font(Font.MONOSPACED, Font.BOLD, 16));
            g.drawString("FPS", 68, 20);
            g.setColor(Color.WHITE);
            String value = Integer.toString(fps);
            g.drawString(value, 58 - g.getFontMetrics().stringWidth(value), 20);
        } finally {
            g.dispose();
        }
        LABEL.clear();
        LABEL.put(((DataBufferInt) image.getRaster().getDataBuffer()).getData());
        LABEL.flip();
        label = target(W, H, LABEL);
        shown = fps;
    }
}
