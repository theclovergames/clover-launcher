package fr.clovergames.client.ui;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;
import javax.imageio.ImageIO;
import net.minecraft.client.Minecraft;
import org.lwjgl.sdl.SDLClipboard;
import org.lwjgl.sdl.SDL_ClipboardCleanupCallback;
import org.lwjgl.sdl.SDL_ClipboardDataCallback;
import org.lwjgl.system.MemoryStack;
import org.lwjgl.system.MemoryUtil;

/** Copie locale sur demande. SDL conserve les données jusqu'au remplacement du presse-papiers. */
final class PhotoClipboard {
    private static final ConcurrentHashMap<Long, ByteBuffer> pending = new ConcurrentHashMap<>();
    private static final SDL_ClipboardDataCallback DATA = SDL_ClipboardDataCallback.create((key, mime, size) -> {
        ByteBuffer bytes = pending.get(key);
        if (bytes == null || mime == 0 || size == 0 || !"image/png".equals(MemoryUtil.memUTF8(mime))) return 0L;
        MemoryUtil.memPutAddress(size, bytes.remaining());
        return MemoryUtil.memAddress(bytes);
    });
    private static final SDL_ClipboardCleanupCallback CLEANUP = SDL_ClipboardCleanupCallback.create(key -> pending.remove(key));

    private PhotoClipboard() {}

    static void copy(File file, Consumer<String> done) {
        Minecraft game = Minecraft.getInstance();
        CompletableFuture.supplyAsync(() -> encode(file)).whenCompleteAsync((bytes, error) -> {
            boolean copied = false;
            if (bytes != null) {
                try (MemoryStack stack = MemoryStack.stackPush()) {
                    long key = MemoryUtil.memAddress(bytes);
                    pending.put(key, bytes);
                    try {
                        copied = SDLClipboard.SDL_SetClipboardData(DATA, CLEANUP, key, stack.pointers(stack.UTF8("image/png")));
                    } finally {
                        if (!copied) pending.remove(key);
                    }
                }
            }
            done.accept(copied ? "Image copiée" : "Copie impossible");
        }, game);
    }

    private static ByteBuffer encode(File file) {
        try {
            if (!Files.isRegularFile(file.toPath(), LinkOption.NOFOLLOW_LINKS) || file.length() > 32L * 1024 * 1024) return null;
            // Ne transmettre ni chemin local ni métadonnées du fichier.
            var image = ImageIO.read(file);
            if (image == null) return null;
            var out = new ByteArrayOutputStream();
            if (!ImageIO.write(image, "png", out)) return null;
            return ByteBuffer.allocateDirect(out.size()).put(out.toByteArray()).flip();
        } catch (IOException e) {
            return null;
        }
    }
}
