use serde::{Deserialize, Serialize};

use super::modrinth::Hit;

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Modrinth,
    #[serde(rename = "modrinth-organization")]
    ModrinthOrganization,
    Curseforge,
}

#[derive(Debug, Serialize)]
#[serde(rename_all(serialize = "camelCase"))]
pub struct Member {
    pub id: Option<String>,
    pub name: String,
    pub avatar_url: Option<String>,
    pub role: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Mod,
    Modpack,
    Shader,
    Resourcepack,
    Datapack,
    World,
}

#[derive(Serialize)]
pub struct Project {
    pub kinds: Vec<Kind>,
    pub hit: Hit,
}
