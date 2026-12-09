//! Kalkül desktop: a Tauri window around the `apps/web` build.

mod docs;
mod omarchy;

use docs::{Doc, Docs, Moved, ThemeFile, Written};
use std::path::{Path, PathBuf};
use tauri::menu::{Menu, MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::{AppHandle, Manager, State, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogResult};

/// The file given on the command line (`kalkuel-desktop file.md`), as a document.
#[tauri::command]
fn launch_file(docs: State<Docs>) -> Option<Doc> {
    let arg = std::env::args().nth(1)?;
    let cwd = std::env::current_dir().ok()?;
    docs.allow(&cwd.join(arg)).ok()
}

#[tauri::command]
fn docs_list(docs: State<Docs>) -> Result<Vec<Doc>, String> {
    docs.list()
}

#[tauri::command]
fn docs_create(docs: State<Docs>, text: String) -> Result<Doc, String> {
    docs.create(&text)
}

#[tauri::command]
fn docs_read(docs: State<Docs>, id: String) -> Result<String, String> {
    docs.read(&id)
}

#[tauri::command]
fn docs_write(
    docs: State<Docs>,
    id: String,
    text: String,
    base: Option<u64>,
) -> Result<Written, String> {
    docs.write_checked(&id, &text, base)
}

#[tauri::command]
fn docs_stat(docs: State<Docs>, id: String) -> Result<Doc, String> {
    docs.stat(&id)
}

#[tauri::command]
fn docs_discard(docs: State<Docs>, id: String) -> Result<(), String> {
    docs.discard(&id)
}

/// Opens a file from the recent list or the saved tabs again.
#[tauri::command]
fn docs_reopen(docs: State<Docs>, id: String) -> Result<Doc, String> {
    docs.reopen(&id)
}

/// The documents folder.
#[tauri::command]
fn docs_folder_path(docs: State<Docs>) -> String {
    docs.folder().to_string_lossy().into_owned()
}

/// Native folder dialog: a folder (null if cancelled). Nothing changes yet.
/// `KALKUEL_PICK_FOLDER` (tests only) is returned instead of opening the dialog.
#[tauri::command]
async fn pick_folder(app: AppHandle, docs: State<'_, Docs>) -> Result<Option<String>, String> {
    if let Some(p) = std::env::var_os("KALKUEL_PICK_FOLDER").filter(|p| !p.is_empty()) {
        return Ok(Some(p.to_string_lossy().into_owned()));
    }
    let picked = app
        .dialog()
        .file()
        .set_directory(docs.folder())
        .blocking_pick_folder()
        .and_then(|p| p.into_path().ok());
    Ok(picked.map(|p| p.to_string_lossy().into_owned()))
}

/// Asks whether to move the documents to `to`: `move`, `leave` or `cancel`. Fails (with the
/// reason) for a folder that can't be used. Nothing to move: `leave` without asking.
/// `KALKUEL_MOVE_ANSWER` (tests only) answers instead of the dialog.
#[tauri::command]
async fn ask_move(app: AppHandle, docs: State<'_, Docs>, to: String) -> Result<String, String> {
    let plan = docs.plan(Path::new(&to))?;
    if plan.documents == 0 && !plan.themes {
        return Ok("leave".into());
    }
    if let Ok(a) = std::env::var("KALKUEL_MOVE_ANSWER") {
        if ["move", "leave", "cancel"].contains(&a.as_str()) {
            return Ok(a);
        }
    }
    let name = Path::new(&plan.folder)
        .file_name()
        .map_or(plan.folder.clone(), |n| n.to_string_lossy().into_owned());
    let n = plan.documents;
    let yes = format!(
        "Move {n} document{} to “{name}”",
        if n == 1 { "" } else { "s" }
    );
    let no = "Leave them where they are".to_string();
    let mut text = format!("New documents will be saved in {}.", plan.folder);
    if plan.existing > 0 {
        text += &format!(
            "\n\nIt already has {} document{}; {} will show up as well.",
            plan.existing,
            if plan.existing == 1 { "" } else { "s" },
            if plan.existing == 1 { "it" } else { "they" }
        );
    }
    if plan.themes {
        text += "\n\nMoving also takes the Themes folder along.";
    }
    text += "\n\nNothing is overwritten: a name that is taken gets a number.";
    let answer = app
        .dialog()
        .message(text)
        .title("Change the documents folder")
        .buttons(MessageDialogButtons::YesNoCancelCustom(
            yes.clone(),
            no.clone(),
            "Cancel".into(),
        ))
        .blocking_show_with_result();
    Ok(match answer {
        MessageDialogResult::Yes => "move",
        MessageDialogResult::No => "leave",
        MessageDialogResult::Custom(s) if s == yes => "move",
        MessageDialogResult::Custom(s) if s == no => "leave",
        _ => "cancel",
    }
    .into())
}

/// Use `to` as the documents folder and move the documents there.
#[tauri::command]
fn docs_move_to(docs: State<Docs>, to: String) -> Result<Moved, String> {
    docs.move_to(Path::new(&to))
}

/// Use `to` as the documents folder; the documents stay where they are.
#[tauri::command]
fn docs_set_folder(docs: State<Docs>, to: String) -> Result<String, String> {
    Ok(docs
        .set_folder(Path::new(&to))?
        .to_string_lossy()
        .into_owned())
}

/// Opens the documents folder in the file manager.
#[tauri::command]
fn docs_reveal(docs: State<Docs>) -> Result<(), String> {
    reveal(&docs.folder())
}

/// Opens `dir` in the file manager (Finder, Explorer, …).
fn reveal(dir: &Path) -> Result<(), String> {
    let opener = if cfg!(target_os = "macos") {
        "open"
    } else if cfg!(target_os = "windows") {
        "explorer"
    } else {
        "xdg-open"
    };
    std::process::Command::new(opener)
        .arg(dir)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("{}: {e}", dir.display()))
}

/// The own theme files (`<documents folder>/Themes/*.json`).
#[tauri::command]
fn themes_list(docs: State<Docs>) -> Result<Vec<ThemeFile>, String> {
    docs.themes_list()
}

/// The Omarchy themes of this system and the active one (nothing off Linux or without Omarchy).
/// `KALKUEL_OMARCHY_DIR` replaces `~/.config/omarchy`, `KALKUEL_OMARCHY_STATE`
/// `~/.local/state/omarchy`, `KALKUEL_OMARCHY_SHARE` `/usr/share/omarchy`.
#[tauri::command]
fn omarchy_themes() -> omarchy::Omarchy {
    if !cfg!(target_os = "linux") {
        return omarchy::Omarchy::default();
    }
    omarchy::Paths::from_env()
        .map(|p| omarchy::read(&p))
        .unwrap_or_default()
}

/// Linux with Omarchy: the page reads the active theme again as soon as Omarchy switches it.
#[cfg(target_os = "linux")]
fn watch_omarchy(app: &AppHandle) {
    let Some(paths) = omarchy::Paths::from_env().filter(|p| p.config.is_dir()) else {
        return;
    };
    let app = app.clone();
    let result = omarchy::watch(&paths.current(), move || {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.eval("window.__kalkuelOmarchy && window.__kalkuelOmarchy()");
        }
    });
    // without the watcher the page still checks on focus and every 10 s
    if let Err(e) = result {
        eprintln!("Kalkül: not watching the Omarchy theme: {e}");
    }
}

/// Writes a theme file into the Themes folder; returns its file name.
#[tauri::command]
fn themes_save(docs: State<Docs>, name: String, text: String) -> Result<String, String> {
    docs.themes_save(&name, &text)
}

/// Opens the Themes folder (created if needed) in the file manager.
#[tauri::command]
fn themes_reveal(docs: State<Docs>) -> Result<(), String> {
    reveal(&docs.themes_reveal()?)
}

/// The page tells the names of the recent documents: File → Open Recent shows them.
#[tauri::command]
fn set_recent_menu(app: AppHandle, names: Vec<String>) -> Result<(), String> {
    let menu = build_menu(&app, &names).map_err(|e| e.to_string())?;
    app.set_menu(menu).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn docs_rename(docs: State<Docs>, id: String, name: String) -> Result<Doc, String> {
    docs.rename(&id, &name)
}

#[tauri::command]
fn docs_trash(docs: State<Docs>, id: String) -> Result<(), String> {
    docs.trash(&id)
}

#[tauri::command]
fn docs_state(docs: State<Docs>) -> serde_json::Value {
    docs.state()
}

#[tauri::command]
fn docs_save_state(docs: State<Docs>, state: serde_json::Value) -> Result<(), String> {
    docs.save_state(state)
}

/// Native "Open…" dialog, starting in the documents folder; the chosen file becomes a document.
#[tauri::command]
async fn pick_open(app: AppHandle, docs: State<'_, Docs>) -> Result<Option<Doc>, String> {
    let picked = app
        .dialog()
        .file()
        .add_filter("Markdown", &["md", "markdown", "txt"])
        .set_directory(docs.folder())
        .blocking_pick_file()
        .and_then(|p| p.into_path().ok());
    picked.map(|p| docs.allow(&p)).transpose()
}

/// Native "Save as…" dialog; writes a copy of `text` there. Returns the chosen path.
#[tauri::command]
async fn pick_save(
    app: AppHandle,
    suggested_name: String,
    text: String,
) -> Result<Option<String>, String> {
    let Some(p) = app
        .dialog()
        .file()
        .add_filter("Markdown", &["md", "markdown", "txt"])
        .set_file_name(suggested_name)
        .blocking_save_file()
        .and_then(|p| p.into_path().ok())
    else {
        return Ok(None);
    };
    docs::safe_write(&p, &text).map_err(|e| format!("{}: {e}", p.display()))?;
    Ok(Some(p.to_string_lossy().into_owned()))
}

/// The page keeps the window title up to date (`name.md – Kalkül`).
#[tauri::command]
fn set_title(window: tauri::WebviewWindow, title: String) {
    let _ = window.set_title(&title);
}

/// macOS: shows or hides the close / minimise / zoom buttons (they fade with the toolbar). Elsewhere: nothing.
#[tauri::command]
fn set_traffic_lights(window: tauri::WebviewWindow, visible: bool) {
    traffic_lights(&window, visible);
}

#[cfg(target_os = "macos")]
fn traffic_lights(window: &tauri::WebviewWindow, visible: bool) {
    use objc2_app_kit::{NSWindow, NSWindowButton};
    let Ok(ns) = window.ns_window() else { return };
    let ns = ns as usize;
    let _ = window.run_on_main_thread(move || {
        // SAFETY: `ns` is this window's NSWindow, and we are on the main thread
        let ns = unsafe { &*(ns as *const NSWindow) };
        for b in [
            NSWindowButton::CloseButton,
            NSWindowButton::MiniaturizeButton,
            NSWindowButton::ZoomButton,
        ] {
            if let Some(button) = ns.standardWindowButton(b) {
                button.setHidden(!visible);
            }
        }
    });
}

#[cfg(not(target_os = "macos"))]
fn traffic_lights(_window: &tauri::WebviewWindow, _visible: bool) {}

/// File / Edit / View. File and View items are handled by the page (same functions as the toolbar).
fn build_menu(app: &AppHandle, recent: &[String]) -> tauri::Result<Menu<tauri::Wry>> {
    let item = |id: &str, text: &str, accel: Option<&str>| {
        let mut b = MenuItemBuilder::with_id(id, text);
        if let Some(a) = accel {
            b = b.accelerator(a);
        }
        b.build(app)
    };
    // No accelerators: the page already handles ⌘/Ctrl+S, +O, +⇧S, +T, +W, +⇧T
    let mut open_recent = SubmenuBuilder::new(app, "Open Recent");
    for (i, name) in recent.iter().enumerate() {
        open_recent = open_recent.item(&item(&format!("recent:{i}"), name, None)?);
    }
    let open_recent = open_recent.build()?;
    open_recent.set_enabled(!recent.is_empty())?;
    // The page handles ⌘/Ctrl+, itself. macOS: in the app menu; elsewhere: in File.
    let settings = item("settings", "Settings…", None)?;
    let file = SubmenuBuilder::new(app, "File")
        .item(&item("new", "New Tab", None)?)
        .item(&item("close_tab", "Close Tab", None)?)
        .item(&item("reopen_tab", "Reopen Closed Tab", None)?)
        .separator()
        .item(&item("open", "Open…", None)?)
        .item(&open_recent)
        .item(&item("save", "Save", None)?)
        .item(&item("save_as", "Save as…", None)?)
        .separator()
        .item(&item("choose_folder", "Choose Documents Folder…", None)?);
    // ⌘Q / Ctrl+Q goes through the page like closing the window (it saves first, then exits).
    // On macOS it sits in the app menu (Kalkül), with About, Hide etc.; elsewhere at the end of File.
    let quit = item("quit", QUIT_LABEL, Some(QUIT_ACCELERATOR))?;
    #[cfg(not(target_os = "macos"))]
    let file = file.item(&settings).separator().item(&quit);
    let file = file.build()?;
    let edit = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;
    let view = SubmenuBuilder::new(app, "View")
        .item(&item("preview", "Preview", None)?)
        .item(&item("results", "Results", None)?)
        .item(&item("minimap", "Minimap", None)?)
        .separator()
        .item(
            &SubmenuBuilder::new(app, "Toolbar")
                .item(&item("toolbar_always", "Always", None)?)
                .item(&item("toolbar_reveal", "Reveal", None)?)
                .item(&item("toolbar_off", "Off", None)?)
                .build()?,
        )
        // the page handles ⌘/Ctrl+⇧B itself
        .item(&item("show_toolbar", "Show Toolbar", None)?)
        .separator()
        // the page handles ⌘/Ctrl+K itself
        .item(&item("palette", "Command Palette…", None)?)
        .item(&item("appearance", "Appearance…", None)?)
        .item(
            &SubmenuBuilder::new(app, "Mode")
                .item(&item("mode_auto", "Auto", None)?)
                .item(&item("mode_light", "Light", None)?)
                .item(&item("mode_dark", "Dark", None)?)
                .build()?,
        )
        .item(&item("next_theme", "Next Theme", None)?)
        .separator()
        .item(&item("zoom_in", "Bigger", None)?)
        .item(&item("zoom_out", "Smaller", None)?)
        .item(&item("zoom_reset", "Actual Size", None)?)
        .build()?;
    #[cfg(target_os = "macos")]
    {
        let app_menu = SubmenuBuilder::new(app, "Kalkül")
            .about(None)
            .separator()
            .item(&settings)
            .separator()
            .services()
            .separator()
            .hide()
            .hide_others()
            .show_all()
            .separator()
            .item(&quit)
            .build()?;
        MenuBuilder::new(app)
            .items(&[&app_menu, &file, &edit, &view])
            .build()
    }
    #[cfg(not(target_os = "macos"))]
    MenuBuilder::new(app).items(&[&file, &edit, &view]).build()
}

const QUIT_ACCELERATOR: &str = "CmdOrCtrl+Q";
#[cfg(target_os = "macos")]
const QUIT_LABEL: &str = "Quit Kalkül";
#[cfg(not(target_os = "macos"))]
const QUIT_LABEL: &str = "Quit";

#[tauri::command]
fn exit_app(app: AppHandle) {
    app.exit(0);
}

/// Ask the page to show the file at `path` (it saves the current document first) and bring the
/// window forward.
fn open_in_window(app: &AppHandle, path: &Path) {
    let Ok(doc) = app.state::<Docs>().allow(path) else {
        return;
    };
    if let Some(w) = app.get_webview_window("main") {
        let doc = serde_json::to_string(&doc).unwrap_or_default();
        let _ = w.eval(format!(
            "window.__kalkuelOpen && window.__kalkuelOpen({doc})"
        ));
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// The file in a second start's arguments, relative to that start's working directory.
fn file_arg(args: &[String], cwd: &str) -> Option<PathBuf> {
    Some(Path::new(cwd).join(args.get(1)?))
}

/// The documents folder: `KALKUEL_DOCS_DIR`, else `Kalkül` in the user's documents folder.
fn docs_folder(app: &AppHandle) -> PathBuf {
    if let Some(dir) = std::env::var_os("KALKUEL_DOCS_DIR").filter(|d| !d.is_empty()) {
        return PathBuf::from(dir);
    }
    let documents = app
        .path()
        .document_dir()
        .or_else(|_| app.path().home_dir().map(|h| h.join("Documents")))
        .unwrap_or_else(|_| PathBuf::from("Documents"));
    documents.join("Kalkül")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // must be the first plugin: a second start hands its file to the running window and exits
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            if let Some(path) = file_arg(&args, &cwd) {
                open_in_window(app, &path);
            } else if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let handle = app.handle();
            let state_file = handle.path().app_data_dir()?.join("workspace.json");
            let forced = std::env::var_os("KALKUEL_DOCS_DIR").is_some_and(|d| !d.is_empty());
            app.manage(Docs::open(&docs_folder(handle), state_file, forced)?);
            #[cfg(target_os = "linux")]
            watch_omarchy(handle);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            launch_file,
            docs_list,
            docs_create,
            docs_read,
            docs_write,
            docs_rename,
            docs_trash,
            docs_stat,
            docs_discard,
            docs_reopen,
            docs_folder_path,
            pick_folder,
            ask_move,
            docs_move_to,
            docs_set_folder,
            docs_reveal,
            set_recent_menu,
            docs_state,
            docs_save_state,
            pick_open,
            pick_save,
            set_title,
            set_traffic_lights,
            themes_list,
            omarchy_themes,
            themes_save,
            themes_reveal,
            exit_app
        ])
        .menu(|app| build_menu(app, &[]))
        .on_menu_event(|app, event| {
            let id = event.id().0.as_str();
            if let Some(w) = app.get_webview_window("main") {
                let js = if id == "quit" {
                    // same path as closing the window: the page saves first
                    "window.__kalkuelClose ? window.__kalkuelClose() : window.__TAURI_INTERNALS__.invoke('exit_app')".to_string()
                } else {
                    format!("window.__kalkuelMenu && window.__kalkuelMenu('{id}')")
                };
                let _ = w.eval(js);
            }
        })
        .on_window_event(|window, event| {
            // the page saves the document and then calls `exit_app`
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                if let Some(w) = window.app_handle().get_webview_window(window.label()) {
                    let _ = w.eval(
                        "window.__kalkuelClose ? window.__kalkuelClose() : window.__TAURI_INTERNALS__.invoke('exit_app')",
                    );
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Kalkül")
        .run(|_app, _event| {
            // macOS "Open with" / double-click on an associated file
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                for url in urls {
                    if let Ok(p) = url.to_file_path() {
                        open_in_window(_app, &p);
                    }
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use serde_json::Value;

    fn config() -> Value {
        serde_json::from_str(include_str!("../tauri.conf.json")).expect("valid tauri.conf.json")
    }

    #[test]
    fn window_and_identity() {
        let c = config();
        assert_eq!(c["productName"], "Kalkül");
        assert_eq!(c["mainBinaryName"], "kalkuel-desktop");
        assert_eq!(c["identifier"], "io.kalkuel.app");
        let w = &c["app"]["windows"][0];
        assert_eq!(w["title"], "Kalkül");
        assert_eq!(w["width"], 1100);
        assert_eq!(w["height"], 800);
    }

    #[test]
    fn traffic_lights_command_exists_and_is_a_no_op_off_macos() {
        let _: fn(tauri::WebviewWindow, bool) = super::set_traffic_lights;
        // off macOS the helper has an empty body: it only takes the arguments
        #[cfg(not(target_os = "macos"))]
        let _: fn(&tauri::WebviewWindow, bool) = super::traffic_lights;
    }

    #[test]
    fn frontend_is_the_web_build() {
        let c = config();
        assert_eq!(c["build"]["frontendDist"], "../../web/dist");
    }

    #[test]
    fn csp_allows_exchange_rates() {
        let c = config();
        let csp = c["app"]["security"]["csp"].as_str().expect("csp string");
        assert!(csp.contains("https://api.frankfurter.dev"));
    }
}
