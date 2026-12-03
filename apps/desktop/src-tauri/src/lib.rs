//! Kalkül desktop: a Tauri window around the `apps/web` build.

/// The file given on the command line (`kalkuel-desktop file.md`) as (path, text).
#[tauri::command]
fn launch_file() -> Result<Option<(String, String)>, String> {
    let Some(path) = std::env::args().nth(1) else {
        return Ok(None);
    };
    let text = std::fs::read_to_string(&path).map_err(|e| format!("{path}: {e}"))?;
    Ok(Some((path, text)))
}

#[tauri::command]
fn write_file(path: String, text: String) -> Result<(), String> {
    std::fs::write(&path, text).map_err(|e| format!("{path}: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![launch_file, write_file])
        .run(tauri::generate_context!())
        .expect("error while running Kalkül");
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
