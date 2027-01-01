---
name: build-release
description: "Use when building web, exe, deb, rpm, AppImage or apk."
license: Apache-2.0
---

<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

# Build Release

**When to use**: Build release artifacts — the web build (Vite or the project's bundler) and, for Tauri projects, Windows (.exe), Linux (.deb, .rpm, .AppImage) and Android (.apk). Check prerequisites for each target, bump the version if requested, generate artifacts and prepare them for the release (asset names, updater manifest).

## Project context

Read `package.json` scripts (the project may have per-target scripts such as
`tauri:build:linux`), `src-tauri/tauri.conf.json` (`bundle.targets`, `plugins.updater`,
`bundle.createUpdaterArtifacts`) and `README.md`: **release asset names, required env vars and
publishing steps are project-specific** — follow them when they exist, otherwise ask.

## Workflow

1. Ask which target to build for:

   - Web: the static bundle (`dist/` or the bundler's `outDir`) — always available when there is a build script
   - Tauri only (Tauri is used): Windows, Linux, Android — limit to what the project ships and
     what the host can build (Linux bundles need a Linux host)
   - all: every target available on this host

2. Optional: ask if the user wants to bump the version before building (patch, minor, major)
3. Check prerequisites for the selected target
4. Start the build
5. Display the generated artifacts and their location
6. If they are meant for a release, prepare them for publishing (see "Publishing a release")

## Prerequisites by target

### All targets

- pnpm installed (the only package manager used here, version pinned by `packageManager`): check `pnpm --version`; if missing, give the
  official install command and let the user run it
- Dependencies installed: `pnpm install` (Tauri: installs `@tauri-apps/cli` as a devDependency)

### Web

- No Rust, no Tauri CLI, no OS-level deps
- Every build-time env var the app needs (`VITE_*`, `.env*`) is set — a missing required value often builds
  fine and breaks at runtime: check `README.md` and `.env.example`

### Tauri desktop (Windows / Linux)

- Rust installed (`rustc --version`)
- Windows: Visual Studio Build Tools (C++ workload), WebView2
- Linux (Linux host only): [Tauri v2 Linux prerequisites](https://v2.tauri.app/start/prerequisites/#linux)
  (WebKitGTK 4.1, GTK 3, librsvg, libayatana-appindicator, build-essential...) and `rpm` for .rpm
- If `createUpdaterArtifacts` is enabled: `TAURI_SIGNING_PRIVATE_KEY` (and
  `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` if set) — the build fails without it

### Android

- Android Studio with SDK, build tools and NDK (`ANDROID_HOME`, `NDK_HOME`/`ANDROID_NDK_HOME`)
- JDK required by the Gradle project + `JAVA_HOME`
- The Rust targets for the ABIs built: `rustup target add aarch64-linux-android` (and
  `armv7-linux-androideabi`, `i686-linux-android`, `x86_64-linux-android` for a universal build)
- A release keystore (usually described by a git-ignored `keystore.properties`)

## Build commands

Prefer the project's own scripts when they exist (`pnpm run tauri:build`, `pnpm run build`...). Otherwise:

| Target | Command | Artifacts |
| --- | --- | --- |
| Web | `pnpm run build` then `pnpm run preview` to sanity-check | `dist/` (or `build.outDir`) |
| Windows | `pnpm exec tauri build --bundles nsis` | `src-tauri/target/release/bundle/nsis/*.exe` (+ `.sig` with updater artifacts) |
| Linux | `pnpm exec tauri build --bundles deb,rpm,appimage` | `src-tauri/target/release/bundle/{deb,rpm,appimage}/` |
| Android | `pnpm exec tauri android build --apk [--target aarch64]` | `src-tauri/gen/android/app/build/outputs/apk/...` |

Check which `--target`/`--bundles` the project's scripts pass — don't assume a universal APK or every bundle.

If a production build uploads anything (source maps to Sentry, a deploy), tell the user before building.

## Version bump

If a bump is requested:

1. Update `version` in `package.json` (patch, minor, major as requested).
2. Tauri: update `src-tauri/tauri.conf.json` `version` (unless it references `../package.json`) and
   `[package] version` in `src-tauri/Cargo.toml`.
3. Any other manifest the project keeps in sync.
4. Verify all versions match.

## Publishing a release

1. Use the asset names documented by the project (website download links, README, updater). If none are
   documented, propose `<name>-<os>-<arch>.<ext>` and ask before renaming.
2. Tauri updater: rename each signed installer **and its `.sig`** to its final name first, then build the
   updater manifest (`latest.json`) — with the project's script if it has one — since the download URL is
   built from the file name. See the `tauri-updater` skill.
3. Creating the release and uploading assets are outward-facing: confirm with the user first.

## Post-build validation

- Verify that the artifacts exist
- Display the size of the generated files
- List the artifacts with their full paths
