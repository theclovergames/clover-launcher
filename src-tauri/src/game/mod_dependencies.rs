//! Diagnostic des dépendances obligatoires publiées avec les fichiers Modrinth.
use std::collections::{BTreeSet, HashMap, HashSet};

use serde::Serialize;

use super::{
    manifest, modrinth,
    personal::{PersonalMod, Status},
};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    name: String,
    project_id: String,
    version_id: Option<String>,
    reason: Reason,
    action: Option<Action>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
enum Reason {
    Missing,
    Disabled,
    Incompatible,
    DifferentVersion,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum Action {
    EnablePersonal { id: String },
    EnableCatalogue { id: String },
    Install,
}

#[derive(Default)]
pub struct Catalogue<'a> {
    pub manifest: Option<&'a manifest::Manifest>,
    pub enabled: Option<&'a HashSet<String>>,
}

impl<'a> Catalogue<'a> {
    pub fn hashes(&self) -> impl Iterator<Item = String> + '_ {
        self.manifest
            .into_iter()
            .flat_map(|manifest| &manifest.mods)
            .filter_map(|entry| entry.file.as_ref().map(|file| file.sha512.clone()))
    }
}

struct Provider<'a> {
    version: &'a str,
    available: bool,
    active: bool,
    personal: Option<&'a str>,
    catalogue: Option<&'a str>,
}

fn check(providers: &[Provider<'_>], exact: Option<&str>) -> Option<(Reason, Option<Action>)> {
    let matches = |entry: &Provider<'_>| exact.is_none_or(|id| id == entry.version);
    if providers
        .iter()
        .any(|entry| matches(entry) && entry.available && entry.active)
    {
        return None;
    }
    if providers
        .iter()
        .any(|entry| entry.available && entry.active)
    {
        return Some((Reason::DifferentVersion, None));
    }
    for entry in providers
        .iter()
        .filter(|entry| matches(entry) && entry.available)
    {
        if let Some(id) = entry.catalogue {
            return Some((
                Reason::Disabled,
                Some(Action::EnableCatalogue { id: id.into() }),
            ));
        }
        if let Some(id) = entry.personal {
            return Some((
                Reason::Disabled,
                Some(Action::EnablePersonal { id: id.into() }),
            ));
        }
    }
    if providers
        .iter()
        .any(|entry| matches(entry) && entry.personal.is_some())
    {
        return Some((Reason::Incompatible, None));
    }
    if providers
        .iter()
        .any(|entry| entry.active || entry.personal.is_some())
    {
        return Some((Reason::DifferentVersion, None));
    }
    Some((Reason::Missing, Some(Action::Install)))
}

pub async fn diagnose(
    http: &reqwest::Client,
    mods: &mut [PersonalMod],
    hashes: &[String],
    versions: &HashMap<String, modrinth::Version>,
    catalogue: Catalogue<'_>,
) {
    // Un projet peut être présent plusieurs fois (fichier local, version du catalogue, etc.).
    let active_mods: HashSet<_> = catalogue
        .manifest
        .zip(catalogue.enabled)
        .into_iter()
        .flat_map(|(manifest, enabled)| manifest.mods_to_install(enabled))
        .map(|entry| entry.id.as_str())
        .collect();
    let mut providers: HashMap<&str, Vec<Provider<'_>>> = HashMap::new();
    if let Some(manifest) = catalogue.manifest {
        for entry in &manifest.mods {
            let Some(version) = entry
                .file
                .as_ref()
                .and_then(|file| versions.get(&file.sha512))
            else {
                continue;
            };
            providers
                .entry(&version.project_id)
                .or_default()
                .push(Provider {
                    version: &version.id,
                    available: entry.available,
                    active: active_mods.contains(entry.id.as_str()),
                    catalogue: (!entry.hidden && entry.category.is_some())
                        .then_some(entry.id.as_str()),
                    personal: None,
                });
        }
    }
    for (entry, hash) in mods.iter().zip(hashes) {
        let Some(version) = versions.get(hash) else {
            continue;
        };
        providers
            .entry(&version.project_id)
            .or_default()
            .push(Provider {
                version: &version.id,
                available: entry.status == Status::Ok,
                active: entry.enabled,
                personal: Some(&entry.id),
                catalogue: None,
            });
    }

    let sources: Vec<_> = mods
        .iter()
        .zip(hashes)
        .map(|(entry, hash)| {
            (entry.enabled && entry.status == Status::Ok)
                .then(|| versions.get(hash))
                .flatten()
        })
        .collect();
    let mut projects_by_version: HashMap<_, _> = versions
        .values()
        .map(|version| (version.id.clone(), version.project_id.clone()))
        .collect();
    let version_ids: Vec<_> = sources
        .iter()
        .flatten()
        .flat_map(|source| &source.dependencies)
        .filter(|dependency| {
            dependency.dependency_type == "required" && dependency.project_id.is_none()
        })
        .filter_map(|dependency| dependency.version_id.as_ref())
        .filter(|id| !projects_by_version.contains_key(*id))
        .cloned()
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    for ids in version_ids.chunks(50) {
        if let Ok(found) = modrinth::versions(http, ids).await {
            projects_by_version.extend(
                found
                    .into_iter()
                    .map(|version| (version.id, version.project_id)),
            );
        }
    }

    let findings: Vec<Vec<Issue>> = sources
        .into_iter()
        .map(|source| {
            let mut seen = HashSet::new();
            source
                .into_iter()
                .flat_map(|version| &version.dependencies)
                .filter(|dependency| dependency.dependency_type == "required")
                .filter_map(|dependency| {
                    let project = dependency.project_id.as_ref().or_else(|| {
                        dependency
                            .version_id
                            .as_ref()
                            .and_then(|id| projects_by_version.get(id))
                    })?;
                    let version = dependency.version_id.as_deref();
                    if !seen.insert((project, version)) {
                        return None;
                    }
                    let candidates = providers
                        .get(project.as_str())
                        .map_or(&[][..], Vec::as_slice);
                    let (reason, action) = check(candidates, version)?;
                    Some(Issue {
                        name: project.clone(),
                        project_id: project.clone(),
                        version_id: dependency.version_id.clone(),
                        reason,
                        action,
                    })
                })
                .collect()
        })
        .collect();
    let projects: Vec<_> = findings
        .iter()
        .flatten()
        .map(|issue| issue.project_id.clone())
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    let mut names = HashMap::new();
    for ids in projects.chunks(50) {
        if let Ok(found) = modrinth::projects(http, ids).await {
            names.extend(found);
        }
    }
    for (entry, mut issues) in mods.iter_mut().zip(findings) {
        for issue in &mut issues {
            if let Some(project) = names.get(&issue.project_id) {
                issue.name.clone_from(&project.title);
            }
        }
        issues.sort_by(|first, second| first.name.cmp(&second.name));
        entry.dependency_issues = issues;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_compatible_active_copy_satisfies_a_dependency() {
        let local = |version, available, active| Provider {
            version,
            available,
            active,
            personal: Some("library.jar"),
            catalogue: None,
        };
        let catalogue = Provider {
            version: "v2",
            available: true,
            active: true,
            personal: None,
            catalogue: Some("library"),
        };
        assert_eq!(
            check(&[], None),
            Some((Reason::Missing, Some(Action::Install)))
        );
        assert_eq!(
            check(&[local("v1", true, false)], None),
            Some((
                Reason::Disabled,
                Some(Action::EnablePersonal {
                    id: "library.jar".into()
                })
            ))
        );
        assert_eq!(
            check(&[local("v1", false, true)], None),
            Some((Reason::Incompatible, None))
        );
        assert_eq!(
            check(&[local("v1", true, true)], Some("v2")),
            Some((Reason::DifferentVersion, None))
        );
        assert_eq!(
            check(
                &[local("v1", true, true), local("v2", true, false)],
                Some("v2")
            ),
            Some((Reason::DifferentVersion, None))
        );
        assert_eq!(
            check(&[local("v1", false, false), catalogue], Some("v2")),
            None
        );
    }
}
