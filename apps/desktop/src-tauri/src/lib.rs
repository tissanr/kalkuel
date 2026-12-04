//! Kalkül desktop: a Tauri window around the `apps/web` build.

use tauri::menu::{Menu, MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::{AppHandle, Manager, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogResult};

/// The file given on the command line (`kalkuel-desktop file.md`).
#[tauri::command]
fn launch_file() -> Option<String> {
    std::env::args().nth(1)
}

#[tauri::command]
fn read_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| format!("{path}: {e}"))
}

#[tauri::command]
fn write_file(path: String, text: String) -> Result<(), String> {
    std::fs::write(&path, text).map_err(|e| format!("{path}: {e}"))
}

/// Native "Open…" dialog; returns the chosen path.
#[tauri::command]
async fn pick_open(app: AppHandle) -> Option<String> {
    app.dialog()
        .file()
        .add_filter("Markdown", &["md", "markdown", "txt"])
        .blocking_pick_file()
        .map(|p| p.to_string())
}

/// Native "Save as…" dialog; returns the chosen path.
#[tauri::command]
async fn pick_save(app: AppHandle, suggested_name: String) -> Option<String> {
    app.dialog()
        .file()
        .add_filter("Markdown", &["md", "markdown", "txt"])
        .set_file_name(suggested_name)
        .blocking_save_file()
        .map(|p| p.to_string())
}

/// Native "unsaved changes" dialog; returns "save", "discard" or "cancel".
#[tauri::command]
async fn ask_unsaved(app: AppHandle, name: String) -> &'static str {
    let answer = app
        .dialog()
        .message(format!("Do you want to save the changes to {name}?"))
        .title("Kalkül")
        .buttons(MessageDialogButtons::YesNoCancelCustom(
            "Save".into(),
            "Don't Save".into(),
            "Cancel".into(),
        ))
        .blocking_show_with_result();
    match answer {
        MessageDialogResult::Custom(l) if l == "Save" => "save",
        MessageDialogResult::Custom(l) if l == "Don't Save" => "discard",
        _ => "cancel",
    }
}

/// The page keeps the window title up to date (`name.md – Kalkül`, `•` for unsaved changes).
#[tauri::command]
fn set_title(window: tauri::WebviewWindow, title: String) {
    let _ = window.set_title(&title);
}

/// File / Edit / View. File and View items are handled by the page (same functions as the toolbar).
fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let item = |id: &str, text: &str, accel: Option<&str>| {
        let mut b = MenuItemBuilder::with_id(id, text);
        if let Some(a) = accel {
            b = b.accelerator(a);
        }
        b.build(app)
    };
    // Save / Open / Save as are not given accelerators: the page already handles ⌘/Ctrl+S, +O, +⇧S
    let file = SubmenuBuilder::new(app, "File")
        .item(&item("new", "New", None)?)
        .item(&item("open", "Open…", None)?)
        .item(&item("save", "Save", None)?)
        .item(&item("save_as", "Save as…", None)?)
        .separator()
        .item(&item("quit", "Quit", None)?)
        .build()?;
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
        .item(&item("theme", "Theme", None)?)
        .build()?;
    MenuBuilder::new(app).items(&[&file, &edit, &view]).build()
}

#[tauri::command]
fn exit_app(app: AppHandle) {
    app.exit(0);
}

/// Ask the page to open `path` (it checks for unsaved changes first) and bring the window forward.
fn open_in_window(app: &AppHandle, path: &str) {
    if let Some(w) = app.get_webview_window("main") {
        let path = serde_json::to_string(path).unwrap_or_default();
        let _ = w.eval(format!(
            "window.__kalkuelOpen && window.__kalkuelOpen({path})"
        ));
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// The file in a second start's arguments, relative to that start's working directory.
fn file_arg(args: &[String], cwd: &str) -> Option<String> {
    let arg = args.get(1)?;
    Some(
        std::path::Path::new(cwd)
            .join(arg)
            .to_string_lossy()
            .into_owned(),
    )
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
        .invoke_handler(tauri::generate_handler![
            launch_file,
            read_file,
            write_file,
            pick_open,
            pick_save,
            ask_unsaved,
            set_title,
            exit_app
        ])
        .menu(build_menu)
        .on_menu_event(|app, event| {
            let id = event.id().0.as_str();
            if let Some(w) = app.get_webview_window("main") {
                let js = if id == "quit" {
                    // same path as closing the window: the page asks about unsaved changes
                    "window.__kalkuelClose ? window.__kalkuelClose() : window.__TAURI_INTERNALS__.invoke('exit_app')".to_string()
                } else {
                    format!("window.__kalkuelMenu && window.__kalkuelMenu('{id}')")
                };
                let _ = w.eval(js);
            }
        })
        .on_window_event(|window, event| {
            // the page decides (it may ask about unsaved changes) and then calls `exit_app`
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
                        open_in_window(_app, &p.to_string_lossy());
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
