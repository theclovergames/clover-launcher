//! Textures du décor lues en mémoire dans le client déjà installé, sans extraction sur disque.
use std::{collections::BTreeMap, fs::File, io::Read, path::Path};

use base64::{engine::general_purpose::STANDARD, Engine};

type Tiles = BTreeMap<String, String>;
const BLOCKS: &[&str] = &[
    "grass_block_top",
    "grass_block_side",
    "grass_block_side_overlay",
    "dirt",
    "stone",
    "cobblestone",
    "oak_log",
    "oak_log_top",
    "birch_log",
    "birch_log_top",
    "oak_leaves",
    "birch_leaves",
    "oak_planks",
    "spruce_planks",
    "glass",
    "dirt_path_top",
    "short_grass",
    "poppy",
    "dandelion",
    "sand",
    "sandstone",
    "sandstone_top",
    "cut_sandstone",
    "orange_terracotta",
    "cactus_side",
    "cactus_top",
    "dead_bush",
    "netherrack",
    "nether_bricks",
    "lava_still",
    "glowstone",
    "magma",
    "obsidian",
    "end_stone",
    "chorus_plant",
    "chorus_flower",
];

fn read_tiles(root: &Path, version: &str) -> Option<Tiles> {
    crate::instances::validate_version_id(version).ok()?;
    let path = root
        .join("versions")
        .join(version)
        .join(format!("{version}.jar"));
    let mut jar = zip::ZipArchive::new(File::open(path).ok()?).ok()?;
    let mut tiles = Tiles::new();
    for &name in BLOCKS {
        let Ok(file) = jar.by_name(&format!("assets/minecraft/textures/block/{name}.png")) else {
            continue;
        };
        let mut bytes = Vec::new();
        if file.take(65537).read_to_end(&mut bytes).is_err()
            || bytes.len() > 65536
            || !bytes.starts_with(b"\x89PNG\r\n\x1a\n")
        {
            continue;
        }
        // L'animation de la lave est une bande verticale.
        if bytes.get(16..20) != Some(&16u32.to_be_bytes())
            || !matches!(
                bytes.get(20..24),
                Some([0, 0, 0, 16..=255] | [0, 0, 1..=7, _])
            )
        {
            continue;
        }
        tiles.insert(
            name.to_owned(),
            format!("data:image/png;base64,{}", STANDARD.encode(bytes)),
        );
    }
    Some(tiles)
}

#[tauri::command]
pub async fn scenery_textures(
    state: tauri::State<'_, crate::AppState>,
    version: String,
) -> Result<Option<Tiles>, String> {
    let root = state.root.clone();
    tauri::async_runtime::spawn_blocking(move || read_tiles(&root, &version))
        .await
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn limits_scenery_to_known_local_tiles() {
        let root = std::env::temp_dir().join(format!("clover-tiles-{}", std::process::id()));
        assert!(read_tiles(&root, "../client").is_none());
        assert!(read_tiles(&root, "absent").is_none());
        std::fs::create_dir(&root).unwrap();
        let dir = root.join("versions/test");
        std::fs::create_dir_all(&dir).unwrap();
        let mut jar = zip::ZipWriter::new(File::create(dir.join("test.jar")).unwrap());
        for (name, height) in [
            ("stone", 16u32),
            ("lava_still", 512),
            ("sand", 65535),
            ("other", 16),
        ] {
            jar.start_file(
                format!("assets/minecraft/textures/block/{name}.png"),
                zip::write::SimpleFileOptions::default(),
            )
            .unwrap();
            jar.write_all(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0\x10")
                .unwrap();
            jar.write_all(&height.to_be_bytes()).unwrap();
        }
        drop(jar.finish().unwrap());
        let tiles = read_tiles(&root, "test").unwrap();
        std::fs::remove_dir_all(&root).unwrap();
        assert_eq!(
            tiles.keys().map(String::as_str).collect::<Vec<_>>(),
            ["lava_still", "stone"]
        );
    }
}
