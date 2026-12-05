//! The document store on disk: one `.md` file per document in the documents folder, plus files
//! the user opened from elsewhere. Rust owns the file system: the page only names documents by
//! the ids (paths) it got from here, and every path is checked before it is read or written.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

/// A document as the page sees it. `id` is the absolute path.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Doc {
    pub id: String,
    pub name: String,
    pub external: bool,
    pub modified: u64,
}

/// `workspace.json`: names set by hand (never renamed automatically) and the page's own state.
#[derive(Serialize, Deserialize, Default)]
struct Workspace {
    #[serde(default)]
    pinned: Vec<String>,
    #[serde(default)]
    ui: serde_json::Value,
    /// The documents folder chosen by the user (File → Choose Documents Folder…).
    #[serde(default)]
    folder: Option<String>,
}

/// The result of a write: the document, and whether the file had been changed by someone else
/// (then the text went to a new `<name> (Kalkül).md` next to it, and `doc` is that file).
#[derive(Serialize, Debug)]
pub struct Written {
    #[serde(flatten)]
    pub doc: Doc,
    pub conflict: bool,
}

/// A theme file as the page gets it: its name and its text (the page checks the content).
#[derive(Serialize, Debug, PartialEq)]
pub struct ThemeFile {
    pub file: String,
    pub text: String,
}

const MAX_THEME_BYTES: u64 = 64 * 1024;

pub struct Docs {
    /// The documents folder (canonical).
    folder: Mutex<PathBuf>,
    /// `workspace.json` in the app data dir.
    state_file: PathBuf,
    /// Files the user opened from elsewhere (dialog, launch argument, second start, "Open with").
    opened: Mutex<HashSet<PathBuf>>,
    workspace: Mutex<Workspace>,
}

const MAX_NAME: usize = 60;
const FORBIDDEN: &[char] = &['/', '\\', ':', '*', '?', '"', '<', '>', '|'];

/// The file name (without `.md`) for a document: its first heading, else its first non-empty line,
/// without Markdown markup and characters file systems don't allow; at most 60 characters.
pub fn derive_name(text: &str) -> String {
    let mut lines: Vec<&str> = text.lines().collect();
    // frontmatter is not part of the name
    if lines.first().map(|l| l.trim()) == Some("---") {
        if let Some(end) = lines.iter().skip(1).position(|l| l.trim() == "---") {
            lines.drain(..end + 2);
        }
    }
    let mut heading = None;
    let mut first = None;
    let mut fenced = false;
    for line in lines {
        let t = line.trim();
        if t.starts_with("```") || t.starts_with("~~~") {
            fenced = !fenced;
            continue;
        }
        if t.is_empty() {
            continue;
        }
        if first.is_none() {
            first = Some(t);
        }
        if !fenced && is_heading(t) {
            heading = Some(t);
            break;
        }
    }
    // closing hashes of a heading (`# Title #`)
    let heading = heading.map(|h| match h.rfind(" #") {
        Some(i) if h[i + 1..].chars().all(|c| c == '#') => &h[..i],
        _ => h,
    });
    clean_name(heading.or(first).unwrap_or(""))
}

fn is_heading(t: &str) -> bool {
    let rest = t.trim_start_matches('#');
    t.starts_with('#') && t.len() - rest.len() <= 6 && (rest.is_empty() || rest.starts_with(' '))
}

/// A line (or a name typed by hand) turned into a safe file name without extension.
pub fn clean_name(line: &str) -> String {
    let mut s = line.trim().trim_start_matches('#').trim_start();
    // block quote, list and task markers
    loop {
        let before = s;
        s = s.trim_start_matches('>').trim_start();
        for m in ["- ", "* ", "+ ", "[ ] ", "[x] ", "[X] "] {
            s = s.strip_prefix(m).unwrap_or(s);
        }
        let digits = s.len() - s.trim_start_matches(|c: char| c.is_ascii_digit()).len();
        if digits > 0 && s[digits..].starts_with(". ") {
            s = &s[digits + 2..];
        }
        if s == before {
            break;
        }
    }
    // links: [text](url) → text; emphasis and code marks
    let mut out = String::new();
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        if c == ']' && chars.peek() == Some(&'(') {
            for c in chars.by_ref() {
                if c == ')' {
                    break;
                }
            }
            continue;
        }
        if "*_`~[]".contains(c) || FORBIDDEN.contains(&c) || c.is_control() {
            continue;
        }
        out.push(c);
    }
    let out = out.split_whitespace().collect::<Vec<_>>().join(" ");
    let out: String = out.trim_start_matches('.').chars().take(MAX_NAME).collect();
    let out = out.trim().to_string();
    if out.is_empty() {
        "Untitled".into()
    } else {
        out
    }
}

/// `dir/name.md`, or `dir/name 2.md`, `dir/name 3.md` … if taken. `current` (the file being
/// renamed) does not count as taken.
pub fn unique_path(dir: &Path, name: &str, current: Option<&Path>) -> PathBuf {
    let current = current
        .and_then(|c| c.file_name())
        .map(|f| f.to_string_lossy().to_lowercase());
    for n in 1.. {
        let file = if n == 1 {
            format!("{name}.md")
        } else {
            format!("{name} {n}.md")
        };
        if current.as_deref() == Some(file.to_lowercase().as_str()) {
            return dir.join(file);
        }
        let p = dir.join(&file);
        if !p.exists() && p.symlink_metadata().is_err() {
            return p;
        }
    }
    unreachable!()
}

/// Write `text` to a temporary file next to `path`, then rename it over `path`: a failed write
/// never leaves a half-written document.
pub fn safe_write(path: &Path, text: &str) -> io::Result<()> {
    let dir = path.parent().ok_or_else(|| io::Error::other("no folder"))?;
    let name = path
        .file_name()
        .ok_or_else(|| io::Error::other("no file name"))?;
    let tmp = dir.join(format!(".{}.kalkuel-tmp", name.to_string_lossy()));
    let result = (|| {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(text.as_bytes())?;
        f.sync_all()?;
        fs::rename(&tmp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

/// `dir/<stem> (Kalkül).md` (numbered if taken): where Kalkül's text goes when a file was changed
/// on disk and in Kalkül at the same time.
pub fn conflict_path(p: &Path) -> PathBuf {
    let dir = p.parent().unwrap_or(Path::new("."));
    let stem = p
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default();
    unique_path(dir, &format!("{stem} (Kalkül)"), None)
}

/// An absolute path with its folder resolved (the file itself may not exist yet).
fn normalize(p: &Path) -> Option<PathBuf> {
    if !p.is_absolute() {
        return None;
    }
    if let Ok(c) = p.canonicalize() {
        return Some(c);
    }
    Some(p.parent()?.canonicalize().ok()?.join(p.file_name()?))
}

fn modified(p: &Path) -> u64 {
    fs::metadata(p)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis() as u64)
}

fn err(p: &Path, e: impl std::fmt::Display) -> String {
    format!("{}: {e}", p.display())
}

impl Docs {
    /// Opens the store; creates the documents folder if needed.
    #[cfg(test)]
    pub fn new(folder: &Path, state_file: PathBuf) -> io::Result<Docs> {
        Docs::open(folder, state_file, false)
    }

    /// Like `new`; the folder chosen by the user (in the workspace state) wins over `folder`
    /// unless `forced` (`KALKUEL_DOCS_DIR`).
    pub fn open(folder: &Path, state_file: PathBuf, forced: bool) -> io::Result<Docs> {
        let workspace: Workspace = fs::read_to_string(&state_file)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        let chosen = workspace
            .folder
            .as_deref()
            .map(PathBuf::from)
            .filter(|c| !forced && c.is_dir());
        let folder = chosen.as_deref().unwrap_or(folder);
        fs::create_dir_all(folder)?;
        Ok(Docs {
            folder: Mutex::new(folder.canonicalize()?),
            state_file,
            opened: Mutex::new(HashSet::new()),
            workspace: Mutex::new(workspace),
        })
    }

    pub fn folder(&self) -> PathBuf {
        self.folder.lock().unwrap().clone()
    }

    /// Use another documents folder. Documents of the old one stay usable (open tabs).
    pub fn set_folder(&self, new: &Path) -> Result<PathBuf, String> {
        let new = new.canonicalize().map_err(|e| err(new, e))?;
        if !new.is_dir() {
            return Err(err(&new, "not a folder"));
        }
        for d in self.list()? {
            self.opened.lock().unwrap().insert(PathBuf::from(d.id));
        }
        *self.folder.lock().unwrap() = new.clone();
        self.workspace.lock().unwrap().folder = Some(new.to_string_lossy().into_owned());
        self.save_workspace()?;
        Ok(new)
    }

    /// A document directly inside the documents folder.
    fn in_folder(&self, p: &Path) -> bool {
        p.parent() == Some(self.folder().as_path())
            && p.extension().is_some_and(|e| e == "md")
            && !p
                .file_name()
                .is_some_and(|f| f.to_string_lossy().starts_with('.'))
    }

    /// Remember a file the user opened, so it may be read and written. Returns its document.
    pub fn allow(&self, path: &Path) -> Result<Doc, String> {
        let p = normalize(path).ok_or_else(|| err(path, "not a file path"))?;
        self.opened.lock().unwrap().insert(p.clone());
        Ok(self.doc(&p))
    }

    /// The path for `id` if the page may use it: inside the documents folder or opened by the user.
    pub fn check(&self, id: &str) -> Result<PathBuf, String> {
        let raw = Path::new(id);
        let p = normalize(raw).ok_or_else(|| err(raw, "not a file path"))?;
        if self.in_folder(&p) || self.opened.lock().unwrap().contains(&p) {
            Ok(p)
        } else {
            Err(err(raw, "not in the documents folder and not opened"))
        }
    }

    fn doc(&self, p: &Path) -> Doc {
        Doc {
            id: p.to_string_lossy().into_owned(),
            name: p
                .file_name()
                .map(|f| f.to_string_lossy().into_owned())
                .unwrap_or_default(),
            external: !self.in_folder(p),
            modified: modified(p),
        }
    }

    fn pinned(&self, p: &Path) -> bool {
        let id = p.to_string_lossy();
        self.workspace
            .lock()
            .unwrap()
            .pinned
            .iter()
            .any(|x| *x == id)
    }

    pub fn list(&self) -> Result<Vec<Doc>, String> {
        let folder = self.folder();
        let entries = fs::read_dir(&folder).map_err(|e| err(&folder, e))?;
        let mut docs: Vec<Doc> = entries
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| self.in_folder(p) && p.is_file())
            .map(|p| self.doc(&p))
            .collect();
        docs.sort_by_key(|d| std::cmp::Reverse(d.modified));
        Ok(docs)
    }

    pub fn create(&self, text: &str) -> Result<Doc, String> {
        let p = unique_path(&self.folder(), &derive_name(text), None);
        safe_write(&p, text).map_err(|e| err(&p, e))?;
        Ok(self.doc(&p))
    }

    pub fn read(&self, id: &str) -> Result<String, String> {
        let p = self.check(id)?;
        fs::read_to_string(&p).map_err(|e| err(&p, e))
    }

    /// Saves `text`. A document in the folder is then renamed after its heading, unless its name
    /// was set by hand. Returns the document (with its new id if it was renamed).
    pub fn write(&self, id: &str, text: &str) -> Result<Doc, String> {
        let p = self.check(id)?;
        safe_write(&p, text).map_err(|e| err(&p, e))?;
        if !self.in_folder(&p) || self.pinned(&p) {
            return Ok(self.doc(&p));
        }
        let target = unique_path(&self.folder(), &derive_name(text), Some(&p));
        if target != p {
            fs::rename(&p, &target).map_err(|e| err(&p, e))?;
            return Ok(self.doc(&target));
        }
        Ok(self.doc(&p))
    }

    /// Renames by hand; the name is kept from then on.
    pub fn rename(&self, id: &str, name: &str) -> Result<Doc, String> {
        let p = self.check(id)?;
        let dir = p.parent().ok_or_else(|| err(&p, "no folder"))?;
        let name = clean_name(name.strip_suffix(".md").unwrap_or(name));
        let target = unique_path(dir, &name, Some(&p));
        fs::rename(&p, &target).map_err(|e| err(&p, e))?;
        let target = normalize(&target).unwrap_or(target);
        if self.in_folder(&target) {
            let mut w = self.workspace.lock().unwrap();
            let old = p.to_string_lossy();
            w.pinned.retain(|x| *x != old);
            w.pinned.push(target.to_string_lossy().into_owned());
            drop(w);
            self.save_workspace()?;
        } else {
            let mut opened = self.opened.lock().unwrap();
            opened.remove(&p);
            opened.insert(target.clone());
        }
        Ok(self.doc(&target))
    }

    /// Deletes an empty document of the documents folder for good (its tab was closed unused).
    pub fn discard(&self, id: &str) -> Result<(), String> {
        let p = self.check(id)?;
        let empty = fs::metadata(&p).is_ok_and(|m| m.len() == 0);
        if !self.in_folder(&p) || !empty {
            return Err(err(
                &p,
                "only an empty document of the folder can be discarded",
            ));
        }
        fs::remove_file(&p).map_err(|e| err(&p, e))
    }

    /// Moves a document (also one from elsewhere) to the system trash.
    pub fn trash(&self, id: &str) -> Result<(), String> {
        let p = self.check(id)?;
        trash::delete(&p).map_err(|e| err(&p, e))?;
        self.workspace
            .lock()
            .unwrap()
            .pinned
            .retain(|x| *x != p.to_string_lossy());
        self.opened.lock().unwrap().remove(&p);
        Ok(())
    }

    /// The document's current state on disk (name, modification time).
    pub fn stat(&self, id: &str) -> Result<Doc, String> {
        let p = self.check(id)?;
        fs::metadata(&p).map_err(|e| err(&p, e))?;
        Ok(self.doc(&p))
    }

    /// Like `write`. `base` is the modification time Kalkül last saw: if the file has another one,
    /// someone else changed it; Kalkül's text is then kept in `<name> (Kalkül).md` next to it.
    pub fn write_checked(
        &self,
        id: &str,
        text: &str,
        base: Option<u64>,
    ) -> Result<Written, String> {
        let p = self.check(id)?;
        let theirs = fs::metadata(&p).is_ok() && base.is_some_and(|b| b != modified(&p));
        if !theirs {
            return Ok(Written {
                doc: self.write(id, text)?,
                conflict: false,
            });
        }
        let c = conflict_path(&p);
        safe_write(&c, text).map_err(|e| err(&c, e))?;
        let doc = self.allow(&c)?;
        Ok(Written {
            doc,
            conflict: true,
        })
    }

    /// A file from the recent list or the open tabs (the page's saved state), opened again.
    pub fn reopen(&self, id: &str) -> Result<Doc, String> {
        let known = {
            let ws = self.workspace.lock().unwrap();
            ["recent", "tabs"].iter().any(|k| {
                ws.ui[k]
                    .as_array()
                    .is_some_and(|a| a.iter().any(|x| x == id))
            })
        };
        if !known && self.check(id).is_err() {
            return Err(err(Path::new(id), "not a recent file"));
        }
        let doc = self.allow(Path::new(id))?;
        if !Path::new(&doc.id).is_file() {
            return Err(err(Path::new(id), "missing"));
        }
        Ok(doc)
    }

    pub fn state(&self) -> serde_json::Value {
        self.workspace.lock().unwrap().ui.clone()
    }

    pub fn save_state(&self, ui: serde_json::Value) -> Result<(), String> {
        self.workspace.lock().unwrap().ui = ui;
        self.save_workspace()
    }

    /// `<documents folder>/Themes`.
    pub fn themes_dir(&self) -> PathBuf {
        self.folder().join("Themes")
    }

    /// The `*.json` and `*.toml` files directly in the Themes folder, with their text, and Omarchy
    /// theme folders `<name>/colors.toml` (listed as `<name>.toml`; a `light.mode` next to it adds
    /// `mode = "light"`). Files over 64 KB or not readable as text are skipped. No folder → empty.
    pub fn themes_list(&self) -> Result<Vec<ThemeFile>, String> {
        let dir = self.themes_dir();
        let Ok(entries) = fs::read_dir(&dir) else {
            return Ok(vec![]);
        };
        let small =
            |p: &Path| fs::metadata(p).is_ok_and(|m| m.is_file() && m.len() <= MAX_THEME_BYTES);
        let mut out: Vec<ThemeFile> = vec![];
        for p in entries.filter_map(|e| e.ok()).map(|e| e.path()) {
            let Some(file) = p.file_name().map(|f| f.to_string_lossy().into_owned()) else {
                continue;
            };
            if file.starts_with('.') {
                continue;
            }
            if p.is_dir() {
                // an Omarchy theme folder: only colors.toml and light.mode are read
                let colors = p.join("colors.toml");
                if !small(&colors) {
                    continue;
                }
                let Ok(mut text) = fs::read_to_string(&colors) else {
                    continue;
                };
                if p.join("light.mode").is_file() {
                    text.push_str("\nmode = \"light\"\n");
                }
                out.push(ThemeFile {
                    file: format!("{file}.toml"),
                    text,
                });
            } else if p.extension().is_some_and(|e| e == "json" || e == "toml") && small(&p) {
                if let Ok(text) = fs::read_to_string(&p) {
                    out.push(ThemeFile { file, text });
                }
            }
        }
        out.sort_by(|a, b| a.file.cmp(&b.file));
        Ok(out)
    }

    /// Writes `text` as `<name>.json` into the Themes folder (a number is added if taken).
    /// Returns the file name. The name must be a plain name, not a path.
    pub fn themes_save(&self, name: &str, text: &str) -> Result<String, String> {
        let name = name.trim().trim_end_matches(".json");
        if name.is_empty()
            || name.starts_with('.')
            || name
                .chars()
                .any(|c| FORBIDDEN.contains(&c) || c.is_control())
        {
            return Err(err(Path::new(name), "not a plain theme name"));
        }
        if text.len() as u64 > MAX_THEME_BYTES {
            return Err("theme file too large".into());
        }
        let dir = self.themes_dir();
        fs::create_dir_all(&dir).map_err(|e| err(&dir, e))?;
        let mut file = format!("{name}.json");
        for n in 2.. {
            if !dir.join(&file).exists() {
                break;
            }
            file = format!("{name} {n}.json");
        }
        let path = dir.join(&file);
        safe_write(&path, text).map_err(|e| err(&path, e))?;
        Ok(file)
    }

    /// The Themes folder, created if needed.
    pub fn themes_reveal(&self) -> Result<PathBuf, String> {
        let dir = self.themes_dir();
        fs::create_dir_all(&dir).map_err(|e| err(&dir, e))?;
        Ok(dir)
    }

    fn save_workspace(&self) -> Result<(), String> {
        let json = serde_json::to_string_pretty(&*self.workspace.lock().unwrap())
            .map_err(|e| e.to_string())?;
        if let Some(dir) = self.state_file.parent() {
            fs::create_dir_all(dir).map_err(|e| err(dir, e))?;
        }
        safe_write(&self.state_file, &json).map_err(|e| err(&self.state_file, e))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp() -> PathBuf {
        let d = std::env::temp_dir().join(format!(
            "kalkuel-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&d).unwrap();
        d.canonicalize().unwrap()
    }

    fn store() -> (Docs, PathBuf) {
        let root = temp();
        let docs = Docs::new(&root.join("Kalkül"), root.join("data/workspace.json")).unwrap();
        (docs, root)
    }

    #[test]
    fn name_from_heading() {
        assert_eq!(derive_name("rent = 1250 €\n\n## Einkauf\nmore"), "Einkauf");
        assert_eq!(derive_name("# Budget 2027 #\n"), "Budget 2027");
        assert_eq!(derive_name("# C#"), "C#");
    }

    #[test]
    fn name_from_first_line() {
        assert_eq!(derive_name("\n\n  rent = 1250 €\n2 + 2"), "rent = 1250 €");
        assert_eq!(derive_name("---\nlocale: de\n---\n\nHello"), "Hello");
        // a heading counts only outside code blocks
        assert_eq!(
            derive_name("```calc\n# comment\n1 + 1\n```\n## Real"),
            "Real"
        );
        assert_eq!(derive_name("```calc\n1 + 1\n```\n"), "1 + 1");
    }

    #[test]
    fn name_without_markup() {
        assert_eq!(
            derive_name("# **Bold** and _it_ `code`"),
            "Bold and it code"
        );
        assert_eq!(
            derive_name("- [x] [Link](https://x.org/a) ~~old~~"),
            "Link old"
        );
        assert_eq!(derive_name("> 1. quoted"), "quoted");
    }

    #[test]
    fn name_without_forbidden_characters() {
        assert_eq!(derive_name("# a/b\\c:d*e?f\"g<h>i|j"), "abcdefghij");
        assert_eq!(derive_name("# ../../etc"), "etc");
    }

    #[test]
    fn name_length_and_empty() {
        let long = "x".repeat(80);
        assert_eq!(derive_name(&format!("# {long}")).chars().count(), 60);
        assert_eq!(
            derive_name(&format!("# {}", "ä".repeat(80))),
            "ä".repeat(60)
        );
        assert_eq!(derive_name(""), "Untitled");
        assert_eq!(derive_name("# **  **\n"), "Untitled");
    }

    #[test]
    fn unique_names_get_a_number() {
        let (docs, root) = store();
        let a = docs.create("# Einkauf").unwrap();
        let b = docs.create("# Einkauf").unwrap();
        let c = docs.create("# Einkauf").unwrap();
        assert_eq!(
            (a.name.as_str(), b.name.as_str(), c.name.as_str()),
            ("Einkauf.md", "Einkauf 2.md", "Einkauf 3.md")
        );
        // saving "Einkauf 2" again keeps its name
        assert_eq!(
            docs.write(&b.id, "# Einkauf\nx").unwrap().name,
            "Einkauf 2.md"
        );
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn write_renames_after_the_heading() {
        let (docs, root) = store();
        let d = docs.create("").unwrap();
        assert_eq!(d.name, "Untitled.md");
        let d2 = docs.write(&d.id, "# Reise\n100 €").unwrap();
        assert_eq!(d2.name, "Reise.md");
        assert!(!Path::new(&d.id).exists());
        assert_eq!(fs::read_to_string(&d2.id).unwrap(), "# Reise\n100 €");
        assert_eq!(docs.list().unwrap().len(), 1);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_name_set_by_hand_is_kept() {
        let (docs, root) = store();
        let d = docs.create("# A").unwrap();
        let d = docs.rename(&d.id, "Mine").unwrap();
        assert_eq!(d.name, "Mine.md");
        assert_eq!(docs.write(&d.id, "# B").unwrap().name, "Mine.md");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn paths_outside_the_folder_are_refused() {
        let (docs, root) = store();
        let outside = root.join("outside.md");
        fs::write(&outside, "secret").unwrap();
        let id = outside.to_string_lossy();
        assert!(docs.read(&id).is_err());
        assert!(docs.write(&id, "x").is_err());
        assert!(docs.trash(&id).is_err());
        assert_eq!(fs::read_to_string(&outside).unwrap(), "secret");
        // escaping the folder with .. does not help
        let sneaky = docs.folder().join("../outside.md");
        assert!(docs.read(&sneaky.to_string_lossy()).is_err());
        assert!(docs.read("relative.md").is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn an_opened_file_may_be_written_and_is_not_renamed() {
        let (docs, root) = store();
        let outside = root.join("notes.md");
        fs::write(&outside, "1 + 1").unwrap();
        let d = docs.allow(&outside).unwrap();
        assert!(d.external);
        assert_eq!(docs.read(&d.id).unwrap(), "1 + 1");
        let d2 = docs.write(&d.id, "# Other\n2 + 2").unwrap();
        assert_eq!(d2.id, d.id);
        assert_eq!(fs::read_to_string(&outside).unwrap(), "# Other\n2 + 2");
        assert!(docs.discard(&d.id).is_err()); // never deleted: not in the folder
        assert!(outside.exists());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn trash_refuses_paths_that_were_not_opened() {
        let (docs, root) = store();
        let outside = root.join("keep.md");
        fs::write(&outside, "x").unwrap();
        assert!(docs.trash(&outside.to_string_lossy()).is_err());
        assert!(docs.trash("relative.md").is_err());
        assert!(outside.exists());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn only_empty_documents_are_discarded() {
        let (docs, root) = store();
        let empty = docs.create("").unwrap();
        let full = docs.create("# Keep").unwrap();
        assert!(docs.discard(&full.id).is_err());
        docs.discard(&empty.id).unwrap();
        assert!(!Path::new(&empty.id).exists() && Path::new(&full.id).exists());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn conflict_names_are_numbered() {
        let dir = temp();
        let p = dir.join("Plan.md");
        fs::write(&p, "a").unwrap();
        assert_eq!(conflict_path(&p), dir.join("Plan (Kalkül).md"));
        fs::write(dir.join("Plan (Kalkül).md"), "b").unwrap();
        assert_eq!(conflict_path(&p), dir.join("Plan (Kalkül) 2.md"));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_file_changed_on_disk_keeps_both_texts() {
        let (docs, root) = store();
        let d = docs.create("# Plan").unwrap();
        let w = docs
            .write_checked(&d.id, "# Plan\nmine", Some(d.modified))
            .unwrap();
        assert!(!w.conflict);
        fs::write(&d.id, "theirs").unwrap(); // someone else changes the file
        let w = docs
            .write_checked(&d.id, "# Plan\nmine 2", Some(0))
            .unwrap();
        assert!(w.conflict);
        assert_eq!(w.doc.name, "Plan (Kalkül).md");
        assert_eq!(fs::read_to_string(&d.id).unwrap(), "theirs");
        assert_eq!(fs::read_to_string(&w.doc.id).unwrap(), "# Plan\nmine 2");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn the_chosen_folder_is_kept_and_old_documents_stay_usable() {
        let (docs, root) = store();
        let old = docs.create("# Old").unwrap();
        let other = root.join("Other");
        fs::create_dir_all(&other).unwrap();
        docs.set_folder(&other).unwrap();
        assert!(docs.list().unwrap().is_empty());
        assert_eq!(docs.read(&old.id).unwrap(), "# Old");
        let new = docs.create("# New").unwrap();
        assert!(Path::new(&new.id).starts_with(other.canonicalize().unwrap()));
        let state = root.join("data/workspace.json");
        let again = Docs::new(&root.join("Kalkül"), state.clone()).unwrap();
        assert_eq!(again.folder(), other.canonicalize().unwrap());
        let forced = Docs::open(&root.join("Kalkül"), state, true).unwrap();
        assert_eq!(forced.folder(), root.join("Kalkül").canonicalize().unwrap());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn safe_write_replaces_and_leaves_no_temp_file() {
        let dir = temp();
        let p = dir.join("a.md");
        safe_write(&p, "one").unwrap();
        safe_write(&p, "two").unwrap();
        assert_eq!(fs::read_to_string(&p).unwrap(), "two");
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_failed_write_keeps_what_was_there() {
        let dir = temp();
        // the target is a folder: the rename fails, the folder and its content stay
        let p = dir.join("b.md");
        fs::create_dir(&p).unwrap();
        fs::write(p.join("inner"), "keep").unwrap();
        assert!(safe_write(&p, "new").is_err());
        assert_eq!(fs::read_to_string(p.join("inner")).unwrap(), "keep");
        assert_eq!(
            fs::read_dir(&dir).unwrap().count(),
            1,
            "temporary file left behind"
        );
        // a missing folder is an error, nothing is created
        assert!(safe_write(&dir.join("missing/c.md"), "x").is_err());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn state_is_kept_in_workspace_json() {
        let (docs, root) = store();
        docs.save_state(serde_json::json!({ "active": "x" }))
            .unwrap();
        let again = Docs::new(&root.join("Kalkül"), root.join("data/workspace.json")).unwrap();
        assert_eq!(again.state()["active"], "x");
        fs::remove_dir_all(root).unwrap();
    }

    fn theme_names(docs: &Docs) -> Vec<String> {
        docs.themes_list()
            .unwrap()
            .into_iter()
            .map(|t| t.file)
            .collect()
    }

    #[test]
    fn only_json_directly_in_themes_is_listed() {
        let (docs, root) = store();
        assert!(theme_names(&docs).is_empty()); // no folder yet
        let dir = docs.themes_reveal().unwrap();
        assert_eq!(dir, docs.folder().join("Themes"));
        fs::write(dir.join("a.json"), "{}").unwrap();
        fs::write(dir.join("b.txt"), "{}").unwrap();
        fs::write(dir.join(".hidden.json"), "{}").unwrap();
        fs::create_dir_all(dir.join("sub")).unwrap();
        fs::write(dir.join("sub/c.json"), "{}").unwrap();
        fs::write(docs.folder().join("d.json"), "{}").unwrap();
        assert_eq!(theme_names(&docs), vec!["a.json"]);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn omarchy_colors_toml_is_listed_from_files_and_folders() {
        let (docs, root) = store();
        let dir = docs.themes_reveal().unwrap();
        fs::write(dir.join("x.toml"), "background = \"#000000\"").unwrap();
        fs::create_dir_all(dir.join("lite")).unwrap();
        fs::write(dir.join("lite/colors.toml"), "background = \"#ffffff\"").unwrap();
        fs::write(dir.join("lite/light.mode"), "").unwrap();
        fs::write(dir.join("lite/other.toml"), "x").unwrap();
        fs::create_dir_all(dir.join("empty")).unwrap();
        assert_eq!(theme_names(&docs), vec!["lite.toml", "x.toml"]);
        let lite = docs.themes_list().unwrap().remove(0);
        assert!(lite.text.contains("mode = \"light\""));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn theme_files_over_64_kb_are_skipped() {
        let (docs, root) = store();
        let dir = docs.themes_reveal().unwrap();
        fs::write(dir.join("big.json"), " ".repeat(64 * 1024 + 1)).unwrap();
        fs::write(dir.join("ok.json"), " ".repeat(64 * 1024)).unwrap();
        assert_eq!(theme_names(&docs), vec!["ok.json"]);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn saving_a_theme_refuses_paths_and_numbers_duplicates() {
        let (docs, root) = store();
        for bad in ["../x", "a/b", "..", "", ".hidden", "a\\b"] {
            assert!(docs.themes_save(bad, "{}").is_err(), "{bad}");
        }
        assert_eq!(docs.themes_save("Mine", "{}").unwrap(), "Mine.json");
        assert_eq!(docs.themes_save("Mine", "{}").unwrap(), "Mine 2.json");
        assert_eq!(theme_names(&docs).len(), 2);
        fs::remove_dir_all(root).unwrap();
    }
}
