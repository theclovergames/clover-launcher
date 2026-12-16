package fr.clovergames.client.ui;

import java.lang.instrument.ClassFileTransformer;
import java.lang.instrument.Instrumentation;
import java.net.URL;
import java.net.URLClassLoader;
import java.security.ProtectionDomain;
import org.objectweb.asm.ClassReader;
import org.objectweb.asm.ClassVisitor;
import org.objectweb.asm.ClassWriter;
import org.objectweb.asm.MethodVisitor;
import static org.objectweb.asm.Opcodes.*;

/** Entrée réservée au démarrage du jeu. Seuls la présentation et le défilement LWJGL sont concernés. */
public final class Agent implements ClassFileTransformer {
    private static final String HOOK = "fr/clovergames/client/ui/Agent";
    private static final String DISPLAY = "org/lwjgl/opengl/Display";
    private static final String MOUSE = "org/lwjgl/input/Mouse";
    private static final String GLFW = "org/lwjgl/glfw/GLFW";
    private static final String SCROLL = "org/lwjgl/glfw/GLFWScrollCallbackI";

    public static void premain(String unused, Instrumentation instrumentation) {
        instrumentation.addTransformer(new Agent());
    }

    public interface Renderer {
        void frame(long window);
        double scroll(double delta);
    }

    private static Renderer renderer;
    private static boolean failed;

    public static void frame(long window, Class<?> display) {
        if (failed) return;
        try {
            if (renderer == null) {
                URL base = Agent.class.getResource("/render/fr/clovergames/client/ui/Overlay.class");
                URLClassLoader classes = new URLClassLoader(new URL[] {new URL(base, "../../../../")}, display.getClassLoader());
                renderer = (Renderer) classes.loadClass("fr.clovergames.client.ui.Overlay").getDeclaredConstructor().newInstance();
            }
            renderer.frame(window);
        } catch (Exception | LinkageError failure) {
            failed = true;
            System.err.println("[Clover] Affichage local désactivé : " + failure);
        }
    }

    public static double scroll(double delta) {
        return failed || renderer == null ? delta : renderer.scroll(delta);
    }

    public static int wheel(int delta) {
        return scroll(delta / 120.0) == 0 ? 0 : delta;
    }

    @Override public byte[] transform(ClassLoader loader, String type, Class<?> previous, ProtectionDomain domain, byte[] bytes) {
        if (!DISPLAY.equals(type) && !MOUSE.equals(type) && !GLFW.equals(type) && !SCROLL.equals(type)) return null;
        try {
            // Le chargeur d'un modpack peut isoler ses bibliothèques du reste de la JVM.
            Class.forName(HOOK.replace('/', '.'), false, loader);
            ClassReader source = new ClassReader(bytes);
            ClassWriter output = new ClassWriter(source, ClassWriter.COMPUTE_MAXS);
            source.accept(new ClassVisitor(ASM9, output) {
                @Override public MethodVisitor visitMethod(int flags, String name, String desc, String signature, String[] errors) {
                    MethodVisitor method = super.visitMethod(flags, name, desc, signature, errors);
                    boolean modern = GLFW.equals(type) && "glfwSwapBuffers".equals(name) && "(J)V".equals(desc);
                    boolean legacy = DISPLAY.equals(type) && "update".equals(name) && "(Z)V".equals(desc);
                    boolean wheel = MOUSE.equals(type) && "getEventDWheel".equals(name) && "()I".equals(desc);
                    boolean scroll = SCROLL.equals(type) && "callback".equals(name);
                    if (!modern && !legacy && !wheel && !scroll) return method;
                    return new MethodVisitor(ASM9, method) {
                        @Override public void visitCode() {
                            super.visitCode();
                            if (modern || legacy) {
                                if (modern) mv.visitVarInsn(LLOAD, 0);
                                else mv.visitInsn(LCONST_0);
                                mv.visitLdcInsn(org.objectweb.asm.Type.getObjectType(type));
                                mv.visitMethodInsn(INVOKESTATIC, HOOK, "frame", "(JLjava/lang/Class;)V", false);
                            }
                        }

                        @Override public void visitInsn(int op) {
                            if (wheel && op == IRETURN) mv.visitMethodInsn(INVOKESTATIC, HOOK, "wheel", "(I)I", false);
                            super.visitInsn(op);
                        }

                        @Override public void visitMethodInsn(int op, String owner, String target, String desc, boolean itf) {
                            if (scroll && SCROLL.equals(owner) && "invoke".equals(target) && "(JDD)V".equals(desc)) {
                                mv.visitMethodInsn(INVOKESTATIC, HOOK, "scroll", "(D)D", false);
                            }
                            super.visitMethodInsn(op, owner, target, desc, itf);
                        }
                    };
                }
            }, 0);
            return output.toByteArray();
        } catch (ClassNotFoundException | RuntimeException | LinkageError failure) {
            System.err.println("[Clover] Extension indisponible sur " + type + " : " + failure);
            return null;
        }
    }
}
