//! Omarchy (Linux) themes: `<share>/themes/*/` and `<config>/themes/*/`, and the active one.
//! Only `colors.toml` and `light.mode` are read; the page parses the colours.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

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

/// Where Omarchy keeps its things.
pub struct Paths {
    /// `~/.config/omarchy` (`KALKUEL_OMARCHY_DIR`): Omarchy is present if it exists; user themes.
    pub config: PathBuf,
    /// `~/.local/state/omarchy` (`KALKUEL_OMARCHY_STATE`, else `$XDG_STATE_HOME/omarchy`): the active theme.
    pub state: PathBuf,
    /// `/usr/share/omarchy` (`KALKUEL_OMARCHY_SHARE`): the themes Omarchy ships.
    pub share: PathBuf,
}

impl Paths {
    /// From the environment; None without a home folder.
    pub fn from_env() -> Option<Paths> {
        let var = |k: &str| {
            std::env::var_os(k)
                .filter(|v| !v.is_empty())
                .map(PathBuf::from)
        };
        let home = var("HOME");
        Some(Paths {
            config: var("KALKUEL_OMARCHY_DIR")
                .or_else(|| home.as_ref().map(|h| h.join(".config/omarchy")))?,
            state: var("KALKUEL_OMARCHY_STATE")
                .or_else(|| var("XDG_STATE_HOME").map(|s| s.join("omarchy")))
                .or_else(|| home.as_ref().map(|h| h.join(".local/state/omarchy")))?,
            share: var("KALKUEL_OMARCHY_SHARE")
                .unwrap_or_else(|| PathBuf::from("/usr/share/omarchy")),
        })
    }

    /// The folder with the active theme: `<state>/current` (Omarchy now), else `<config>/current`
    /// (older Omarchy).
    pub fn current(&self) -> PathBuf {
        let state = self.state.join("current");
        if state.is_dir() {
            state
        } else {
            self.config.join("current")
        }
    }
}

/// Omarchy is present if the config folder exists. The active theme is named in
/// `<current>/theme.name` (as `omarchy-theme-set` writes it); its colours come from
/// `<current>/theme` (the applied copy), else from the theme of that name. Without a name,
/// `<current>/theme` as a link names it.
pub fn read(paths: &Paths) -> Omarchy {
    let (config, share) = (&paths.config, &paths.share);
    if !config.is_dir() {
        return Omarchy::default();
    }
    let mut themes = vec![];
    list(&mut themes, &share.join("themes"));
    list(&mut themes, &config.join("themes"));
    themes.sort_by(|a, b| a.id.cmp(&b.id));
    let current = paths.current();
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
        read_theme(&n, &current.join("theme"))
            .or_else(|| themes.iter().find(|t| t.id == n).cloned())
    });
    Omarchy {
        present: true,
        themes,
        active,
    }
}

/// Calls `on_change` soon after the active theme changes: `theme.name` or `theme` in `dir` (the
/// `current` folder) is written, replaced or removed. Events within 150 ms count as one (a switch
/// writes several files). Watches until the app ends; an error if `dir` cannot be watched.
#[cfg(target_os = "linux")]
pub fn watch(dir: &Path, on_change: impl Fn() + Send + 'static) -> notify::Result<()> {
    use notify::{RecursiveMode, Watcher};
    use std::sync::mpsc;
    use std::time::Duration;

    let relevant = |e: &notify::Event| {
        !e.kind.is_access()
            && e.paths.iter().any(|p| {
                p.file_name()
                    .is_some_and(|f| f == "theme.name" || f == "theme")
            })
    };
    let (tx, rx) = mpsc::channel::<notify::Result<notify::Event>>();
    let mut watcher = notify::recommended_watcher(tx)?;
    watcher.watch(dir, RecursiveMode::NonRecursive)?;
    std::thread::spawn(move || {
        let _watcher = watcher; // lives as long as this thread
        while let Ok(event) = rx.recv() {
            if !event.is_ok_and(|e| relevant(&e)) {
                continue;
            }
            while rx.recv_timeout(Duration::from_millis(150)).is_ok() {}
            on_change();
        }
    });
    Ok(())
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

    fn paths(root: &Path) -> Paths {
        Paths {
            config: root.join("config"),
            state: root.join("state"),
            share: root.join("share"),
        }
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
        let o = read(&paths(&root));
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
        let o = read(&paths(&root));
        assert_eq!(o.themes.len(), 1);
        assert_eq!(o.themes[0].id, "a");
        assert!(o.active.is_none());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn missing_folders_give_an_empty_list() {
        let root = tree();
        let nothing = Paths {
            config: root.join("nope"),
            state: root.join("nope"),
            share: root.join("nada"),
        };
        assert_eq!(read(&nothing), Omarchy::default());
        let o = read(&Paths {
            config: root.clone(), // exists, nothing in it
            ..nothing
        });
        assert!(o.present && o.themes.is_empty() && o.active.is_none());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn the_state_folder_and_its_applied_copy_win() {
        let root = tree();
        let p = paths(&root);
        theme(&p.share, "night", "background = \"#000000\"", false);
        theme(&p.config, "mine", "background = \"#222222\"", false);
        // older Omarchy: <config>/current
        fs::create_dir_all(p.config.join("current")).unwrap();
        fs::write(p.config.join("current/theme.name"), "mine\n").unwrap();
        assert_eq!(read(&p).active.unwrap().id, "mine");
        // Omarchy now: <state>/current, with the applied copy of the theme (retinted colours)
        let applied = p.state.join("current/theme");
        fs::create_dir_all(&applied).unwrap();
        fs::write(p.state.join("current/theme.name"), "night\n").unwrap();
        fs::write(applied.join("colors.toml"), "background = \"#0a0a0a\"").unwrap();
        fs::write(applied.join("light.mode"), "").unwrap();
        let active = read(&p).active.unwrap();
        assert_eq!(active.id, "night");
        assert!(active.toml.contains("#0a0a0a"));
        assert_eq!(active.mode, "light");
        fs::remove_dir_all(root).unwrap();
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn a_theme_switch_is_reported_once() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::Arc;
        use std::time::{Duration, Instant};
        let root = tree();
        let current = root.join("current");
        fs::create_dir_all(&current).unwrap();
        let calls = Arc::new(AtomicUsize::new(0));
        let c = calls.clone();
        watch(&current, move || {
            c.fetch_add(1, Ordering::SeqCst);
        })
        .unwrap();
        fs::write(current.join("unrelated.txt"), "x").unwrap();
        // what omarchy-theme-set does: stage, replace the theme folder, write the name
        fs::create_dir_all(current.join("next-theme")).unwrap();
        fs::rename(current.join("next-theme"), current.join("theme")).unwrap();
        fs::write(current.join("theme.name"), "night\n").unwrap();
        let until = Instant::now() + Duration::from_secs(3);
        while calls.load(Ordering::SeqCst) == 0 && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(20));
        }
        std::thread::sleep(Duration::from_millis(400));
        assert_eq!(calls.load(Ordering::SeqCst), 1);
        fs::remove_dir_all(root).unwrap();
    }
}
