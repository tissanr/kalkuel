# Build and install Kalkül on Linux: `make && sudo make install`.
# Thin wrapper around the npm/cargo scripts; see README.md, "Install (Linux)".
#
#   make                 build the CLI and the desktop app
#   make cli             build only the `kalkuel` command (needs Node)
#   make desktop         build only the desktop app (needs Rust + WebKitGTK 4.1)
#   make appimage        build a portable AppImage of the desktop app (not installed)
#   make install         install what was built (does not build)
#   make install-cli     install only the CLI
#   make uninstall
#
# Variables: PREFIX (default /usr/local), DESTDIR (staging root for packages).

PREFIX  ?= /usr/local
DESTDIR ?=
BINDIR  ?= $(PREFIX)/bin
DATADIR ?= $(PREFIX)/share

INSTALL ?= install
NPM     ?= npm

CLI_BIN     := apps/cli/dist/kalkuel.mjs
DESKTOP_BIN := apps/desktop/src-tauri/target/release/kalkuel-desktop
ICONS_DIR   := apps/desktop/src-tauri/icons
DESKTOP_FILE := packaging/linux/kalkuel.desktop

# icon file in $(ICONS_DIR) : size in the hicolor theme
ICONS := 32x32.png:32x32 64x64.png:64x64 128x128.png:128x128 128x128@2x.png:256x256 icon.png:512x512

.PHONY: all cli desktop appimage install install-cli install-desktop uninstall clean

all: cli desktop

node_modules: package-lock.json
	$(NPM) ci
	@touch $@

cli: node_modules
	$(NPM) run build -w @kalkuel/cli

desktop: node_modules
	$(NPM) run desktop:build -- --no-bundle

appimage: node_modules
	$(NPM) run desktop:build -- --bundles appimage
	@ls -1 apps/desktop/src-tauri/target/release/bundle/appimage/*.AppImage

install: install-cli install-desktop

install-cli:
	@test -f $(CLI_BIN) || { echo "$(CLI_BIN) missing: run 'make cli' first" >&2; exit 1; }
	$(INSTALL) -Dm755 $(CLI_BIN) $(DESTDIR)$(BINDIR)/kalkuel

install-desktop:
	@test -f $(DESKTOP_BIN) || { echo "$(DESKTOP_BIN) missing: run 'make desktop' first" >&2; exit 1; }
	$(INSTALL) -Dm755 $(DESKTOP_BIN) $(DESTDIR)$(BINDIR)/kalkuel-desktop
	$(INSTALL) -Dm644 $(DESKTOP_FILE) $(DESTDIR)$(DATADIR)/applications/kalkuel.desktop
	@set -e; for pair in $(ICONS); do \
		file=$${pair%%:*}; size=$${pair##*:}; \
		echo "$(INSTALL) -Dm644 $(ICONS_DIR)/$$file $(DESTDIR)$(DATADIR)/icons/hicolor/$$size/apps/kalkuel.png"; \
		$(INSTALL) -Dm644 "$(ICONS_DIR)/$$file" "$(DESTDIR)$(DATADIR)/icons/hicolor/$$size/apps/kalkuel.png"; \
	done
	@if [ -z "$(DESTDIR)" ]; then \
		update-desktop-database -q $(DATADIR)/applications 2>/dev/null || true; \
		gtk-update-icon-cache -q -t $(DATADIR)/icons/hicolor 2>/dev/null || true; \
	fi

uninstall:
	rm -f $(DESTDIR)$(BINDIR)/kalkuel $(DESTDIR)$(BINDIR)/kalkuel-desktop
	rm -f $(DESTDIR)$(DATADIR)/applications/kalkuel.desktop
	@for pair in $(ICONS); do \
		rm -f "$(DESTDIR)$(DATADIR)/icons/hicolor/$${pair##*:}/apps/kalkuel.png"; \
	done

clean:
	rm -rf apps/cli/dist apps/web/dist
	cd apps/desktop/src-tauri && cargo clean
