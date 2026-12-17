import { inferModelType, loadSkinToCanvas } from "skinview-utils";
import type { SkinModel } from "@/types";

/** Un PNG local ne contient pas la variante que Mojang fournit avec le profil. */
export async function readSkinFile(file: File): Promise<{ bytes: Uint8Array; model: SkinModel }> {
  const invalid = new Error("Choisis un skin PNG de 64 × 64 ou 64 × 32 pixels, de 256 Kio maximum.");
  if (file.size < 24 || file.size > 256 * 1024) throw invalid;
  const bytes = new Uint8Array(await file.arrayBuffer().catch(() => { throw new Error("Impossible de lire ce fichier."); }));
  // Borner le décodage avant le contrôle indépendant de skins::validate côté Rust.
  const header = new DataView(bytes.buffer);
  const height = header.getUint32(20);
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(16) !== 64 || (height !== 64 && height !== 32)) throw invalid;

  const image = await createImageBitmap(new Blob([bytes], { type: "image/png" })).catch(() => { throw invalid; });
  try {
    if (height === 32) return { bytes, model: "classic" };
    const canvas = document.createElement("canvas");
    loadSkinToCanvas(canvas, image);
    return { bytes, model: inferModelType(canvas) === "slim" ? "slim" : "classic" };
  } catch {
    throw new Error("Impossible de déterminer le modèle de ce skin.");
  } finally {
    image.close();
  }
}
