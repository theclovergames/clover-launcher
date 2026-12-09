//! `server.properties` : lignes `clé=valeur` et commentaires `#`. Les valeurs restent telles que
//! le serveur les écrit (échappements `é` compris) ; une modification se fait sur place, en
//! gardant l'ordre, les commentaires et les clés que le launcher ne connaît pas.

/// Paires du fichier, dans son ordre.
pub fn parse(text: &str) -> Vec<(String, String)> {
    text.lines().filter_map(entry).map(|(key, value)| (key.to_owned(), value.to_owned())).collect()
}

/// Valeur de `key`, s'il y en a une.
pub fn get(text: &str, key: &str) -> Option<String> {
    text.lines().filter_map(entry).find(|(name, _)| *name == key).map(|(_, value)| value.to_owned())
}

/// `text` avec les valeurs de `changes`, remplacées à leur ligne ou ajoutées à la fin.
pub fn update(text: &str, changes: &[(String, String)]) -> String {
    let mut pending: Vec<&(String, String)> = changes.iter().collect();
    let mut out = String::with_capacity(text.len());
    for line in text.lines() {
        let found = entry(line).and_then(|(key, _)| pending.iter().position(|(name, _)| name == key));
        match found {
            Some(index) => {
                let (key, value) = pending.remove(index);
                out.push_str(&format!("{key}={value}\n"));
            }
            None => {
                out.push_str(line);
                out.push('\n');
            }
        }
    }
    for (key, value) in pending {
        out.push_str(&format!("{key}={value}\n"));
    }
    out
}

/// Refuse ce qui casserait le fichier : clé vide ou avec `=`, retour à la ligne.
pub fn validate(changes: &[(String, String)]) -> Result<(), String> {
    for (key, value) in changes {
        let key_ok = !key.trim().is_empty() && key.len() <= 100 && !key.contains(['=', ':', '#', '!']) && !key.chars().any(char::is_whitespace);
        // Un `\` final ferait lire la ligne suivante comme la suite de la valeur.
        let continues = value.chars().rev().take_while(|c| *c == '\\').count() % 2 == 1;
        if !key_ok || continues || value.len() > 4096 || value.chars().any(|c| c == '\n' || c == '\r') {
            return Err(format!("Propriété invalide : « {key} »."));
        }
    }
    Ok(())
}

/// Valeur écrite par le launcher (le MOTD tiré du nom du serveur) : hors ASCII en `\uXXXX`, comme
/// le serveur l'attend.
pub fn escape(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for c in value.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            ' '..='~' => out.push(c),
            _ => c.encode_utf16(&mut [0; 2]).iter().for_each(|unit| out.push_str(&format!("\\u{unit:04X}"))),
        }
    }
    out
}

fn entry(line: &str) -> Option<(&str, &str)> {
    let trimmed = line.trim_start();
    if trimmed.starts_with('#') || trimmed.starts_with('!') {
        return None;
    }
    let (key, value) = trimmed.split_once('=')?;
    Some((key.trim(), value))
}

#[cfg(test)]
mod tests {
    use super::*;

    const FILE: &str = "#Minecraft server properties\n#Tue Dec 08 2026\nmotd=A Minecraft Server\nserver-port=25565\npvp=true\n";

    #[test]
    fn reads_values_and_skips_comments() {
        assert_eq!(parse(FILE), [("motd".into(), "A Minecraft Server".into()), ("server-port".into(), "25565".into()), ("pvp".into(), "true".into())]);
        assert_eq!(get(FILE, "server-port").as_deref(), Some("25565"));
        assert_eq!(get(FILE, "difficulty"), None);
    }

    #[test]
    fn updates_in_place_and_appends_new_keys() {
        let updated = update(FILE, &[("pvp".into(), "false".into()), ("difficulty".into(), "hard".into())]);
        assert_eq!(updated, "#Minecraft server properties\n#Tue Dec 08 2026\nmotd=A Minecraft Server\nserver-port=25565\npvp=false\ndifficulty=hard\n");
    }

    #[test]
    fn refuses_values_that_would_break_the_file() {
        assert!(validate(&[("motd".into(), "Salut".into())]).is_ok());
        assert!(validate(&[("motd".into(), "a\nop=moi".into())]).is_err());
        assert!(validate(&[("a=b".into(), "c".into())]).is_err());
        assert!(validate(&[(" ".into(), "c".into())]).is_err());
        assert!(validate(&[("motd".into(), "fin\\".into())]).is_err());
        assert!(validate(&[("motd".into(), "fin\\\\".into())]).is_ok());
    }

    #[test]
    fn escapes_non_ascii_like_java() {
        assert_eq!(escape("Serveur de Léa 🍀"), "Serveur de L\\u00E9a \\uD83C\\uDF40");
    }
}
