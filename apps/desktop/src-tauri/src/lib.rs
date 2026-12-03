//! Kalkül desktop: a Tauri window around the `apps/web` build.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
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
