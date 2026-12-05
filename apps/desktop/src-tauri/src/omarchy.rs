//! Omarchy (Linux) themes: `<share>/themes/*/` and `<config>/themes/*/`, and the active one.
//! Only `colors.toml` and `light.mode` are read; the page parses the colours.

use serde::Serialize;
use std::fs;
use std::path::Path;

const MAX_BYTES: u64 = 64 * 1024;

#[derive(Serialize, Debug, PartialEq, Clone)]
pub struct Theme {
    pub id: String,
    /// "light" or "dark"
    pub mode: String,
    /// the text of `colors.toml`
    pub toml: String,
}

#[derive(Serialize, Debug, Default, PartialEq)]
pub struct Omarchy {
    pub present: bool,
    pub themes: Vec<Theme>,
    pub active: Option<Theme>,
}

fn read_theme(id: &str, dir: &Path) -> Option<Theme> {
    let file = dir.join("colors.toml");
    if !fs::metadata(&file).is_ok_and(|m| m.is_file() && m.len() <= MAX_BYTES) {
        return None;
    }
    let toml = fs::read_to_string(&file).ok()?;
    let light = dir.join("light.mode").is_file()
        || toml.lines().any(|l| {
            let l = l.replace(' ', "");
            l == "mode=\"light\"" || l == "mode='light'"
        });
    Some(Theme {
        id: id.to_string(),
        mode: if light { "light" } else { "dark" }.into(),
        toml,
    })
}

fn list(into: &mut Vec<Theme>, themes_dir: &Path) {
    let Ok(entries) = fs::read_dir(themes_dir) else {
        return;
    };
    for p in entries.filter_map(|e| e.ok()).map(|e| e.path()) {
        let Some(id) = p.file_name().map(|f| f.to_string_lossy().into_owned()) else {
            continue;
        };
        if !p.is_dir() || id.starts_with('.') {
            continue;
        }
        if let Some(t) = read_theme(&id, &p) {
            into.retain(|x| x.id != id); // the later folder (the user's) wins
            into.push(t);
        }
    }
}

/// Omarchy is present if the config folder exists. The active theme is named in
/// `<config>/current/theme.name` (as `omarchy-theme-set` writes it); `<config>/current/theme` is
/// the fallback, for its colours and, as a link, for the name.
pub fn read(config: &Path, share: &Path) -> Omarchy {
    if !config.is_dir() {
        return Omarchy::default();
    }
    let mut themes = vec![];
    list(&mut themes, &share.join("themes"));
    list(&mut themes, &config.join("themes"));
    themes.sort_by(|a, b| a.id.cmp(&b.id));
    let current = config.join("current");
    let name = fs::read_to_string(current.join("theme.name"))
        .ok()
        .map(|n| n.trim().to_lowercase().replace(' ', "-"))
        .filter(|n| !n.is_empty())
        .or_else(|| {
            fs::read_link(current.join("theme"))
                .ok()
                .and_then(|l| l.file_name().map(|f| f.to_string_lossy().into_owned()))
        });
    let active = name.and_then(|n| {
        themes
            .iter()
            .find(|t| t.id == n)
            .cloned()
            .or_else(|| read_theme(&n, &current.join("theme")))
    });
    Omarchy {
        present: true,
        themes,
        active,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tree() -> std::path::PathBuf {
        static N: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let n = N.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        let root = std::env::temp_dir().join(format!("kalkuel-omarchy-{}-{n}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        root
    }

    fn theme(base: &Path, id: &str, toml: &str, light_mode: bool) {
        let d = base.join("themes").join(id);
        fs::create_dir_all(&d).unwrap();
        fs::write(d.join("colors.toml"), toml).unwrap();
        if light_mode {
            fs::write(d.join("light.mode"), "").unwrap();
        }
    }

    #[test]
    fn user_theme_wins_and_modes_are_detected() {
        let root = tree();
        let (share, config) = (root.join("share"), root.join("config"));
        theme(&share, "night", "background = \"#000000\"", false);
        theme(&share, "day", "background = \"#ffffff\"", true);
        theme(
            &share,
            "latte",
            "mode = \"light\"\nbackground = \"#ffffff\"",
            false,
        );
        theme(&config, "night", "background = \"#111111\"", false);
        fs::create_dir_all(config.join("current")).unwrap();
        fs::write(config.join("current/theme.name"), "Night\n").unwrap();
        let o = read(&config, &share);
        assert!(o.present);
        let ids: Vec<_> = o
            .themes
            .iter()
            .map(|t| (t.id.as_str(), t.mode.as_str()))
            .collect();
        assert_eq!(
            ids,
            vec![("day", "light"), ("latte", "light"), ("night", "dark")]
        );
        assert!(o.themes[2].toml.contains("#111111"));
        assert_eq!(o.active.unwrap().id, "night");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn only_colors_toml_and_light_mode_are_read() {
        let root = tree();
        let (share, config) = (root.join("share"), root.join("config"));
        fs::create_dir_all(&config).unwrap();
        theme(&share, "a", "background = \"#000000\"", false);
        fs::write(share.join("themes/a/secret.txt"), "x").unwrap();
        fs::create_dir_all(share.join("themes/b")).unwrap(); // no colors.toml
        fs::write(share.join("themes/b/other.toml"), "x").unwrap();
        fs::write(share.join("themes/loose.toml"), "x").unwrap(); // a file, not a folder
        theme(&share, "huge", &" ".repeat(64 * 1024 + 1), false);
        let o = read(&config, &share);
        assert_eq!(o.themes.len(), 1);
        assert_eq!(o.themes[0].id, "a");
        assert!(o.active.is_none());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn missing_folders_give_an_empty_list() {
        let root = tree();
        assert_eq!(
            read(&root.join("nope"), &root.join("nada")),
            Omarchy::default()
        );
        let o = read(&root, &root.join("nada")); // config exists, nothing in it
        assert!(o.present && o.themes.is_empty() && o.active.is_none());
        fs::remove_dir_all(root).unwrap();
    }
}
