// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander (avuillet93TheFrenchy)

use std::fs;
use std::io::{BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

use sha2::{Digest, Sha256};

const MAX_EXPECTED_PACK_BYTES: u64 = 2 * 1024 * 1024 * 1024;
const MAX_UNCOMPRESSED_PACK_BYTES: u64 = 4 * 1024 * 1024 * 1024;
const MAX_ZIP_ENTRIES: usize = 10_000;

/// Hashes `path` incrementally (streaming through a `BufReader`) rather than
/// buffering the whole file into memory — packs can be 100+MB, and reading
/// them whole here would defeat the point of streaming the download itself.
fn verify_sha256(path: &Path, expected: &str) -> Result<bool, String> {
    let file = fs::File::open(path).map_err(|e| e.to_string())?;
    let mut reader = BufReader::new(file);
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 8192];
    loop {
        let n = reader.read(&mut buffer).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        hasher.update(&buffer[..n]);
    }
    let actual = hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
    Ok(actual == expected)
}

fn validate_expected_size(expected_size: u64) -> Result<(), String> {
    if expected_size == 0 || expected_size > MAX_EXPECTED_PACK_BYTES {
        return Err("download_and_extract_pack: invalid expected pack size".to_string());
    }
    Ok(())
}

fn validate_download_size(downloaded: u64, expected_size: u64) -> Result<(), String> {
    if downloaded != expected_size {
        return Err(format!(
            "download_and_extract_pack: downloaded {downloaded} bytes, expected {expected_size}"
        ));
    }
    Ok(())
}

fn validate_zip_limits(zip_path: &Path) -> Result<(), String> {
    let zip_file = fs::File::open(zip_path).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipArchive::new(zip_file).map_err(|e| e.to_string())?;
    if archive.len() > MAX_ZIP_ENTRIES {
        return Err("download_and_extract_pack: ZIP has too many entries".to_string());
    }

    let mut uncompressed_bytes = 0u64;
    for index in 0..archive.len() {
        let entry = archive.by_index(index).map_err(|e| e.to_string())?;
        uncompressed_bytes = uncompressed_bytes
            .checked_add(entry.size())
            .ok_or_else(|| "download_and_extract_pack: ZIP size overflow".to_string())?;
        if uncompressed_bytes > MAX_UNCOMPRESSED_PACK_BYTES {
            return Err(
                "download_and_extract_pack: ZIP expands beyond the allowed size".to_string(),
            );
        }
    }
    Ok(())
}

/// Moves the contents of `src` into `dst`, creating `dst` when needed. A file
/// already there is overwritten; a directory is merged, never replaced.
fn merge_dir(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| e.to_string())?;
    for entry in fs::read_dir(src).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let target = dst.join(entry.file_name());
        if entry.file_type().map_err(|e| e.to_string())?.is_dir() {
            merge_dir(&entry.path(), &target)?;
        } else {
            fs::rename(entry.path(), &target).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// Extracts `zip_path` into `dest_dir`.
///
/// By default the pack owns `dest_dir` and replaces it as a whole. A `merge`
/// pack (the "loose files" pack of a directory that also holds the
/// directories of other packs) only drops its files into `dest_dir`: replacing
/// the directory would delete the sibling packs installed inside it.
fn extract_zip(zip_path: &Path, dest_dir: &Path, merge: bool) -> Result<(), String> {
    validate_zip_limits(zip_path)?;
    let parent = dest_dir.parent().ok_or_else(|| {
        "download_and_extract_pack: destination has no parent directory".to_string()
    })?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let staging = tempfile::Builder::new()
        .prefix("hatmp-extract-")
        .tempdir_in(parent)
        .map_err(|e| e.to_string())?;
    let staged_assets = staging.path().join("contents");

    let zip_file = fs::File::open(zip_path).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipArchive::new(zip_file).map_err(|e| e.to_string())?;
    archive.extract(&staged_assets).map_err(|e| e.to_string())?;

    if merge {
        return merge_dir(&staged_assets, dest_dir);
    }

    // Keep the previous pack until the fully extracted staging directory can
    // replace it. This provides rollback if the second rename fails (for
    // example due to an antivirus scanner holding a file open on Windows).
    let backup_dir = if dest_dir.exists() {
        let backup_dir = tempfile::Builder::new()
            .prefix("hatmp-previous-")
            .tempdir_in(parent)
            .map_err(|e| e.to_string())?
            .keep();
        fs::remove_dir(&backup_dir).map_err(|e| e.to_string())?;
        fs::rename(dest_dir, &backup_dir).map_err(|e| e.to_string())?;
        Some(backup_dir)
    } else {
        None
    };

    if let Err(error) = fs::rename(&staged_assets, dest_dir) {
        if let Some(backup_dir) = backup_dir.as_ref() {
            fs::rename(backup_dir, dest_dir).map_err(|rollback_error| {
                format!(
                    "download_and_extract_pack: install failed ({error}); rollback failed ({rollback_error})"
                )
            })?;
        }
        return Err(error.to_string());
    }
    if let Some(backup_dir) = backup_dir {
        fs::remove_dir_all(backup_dir).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Confirms `dest_dir` resolves inside `base` (expected to be
/// `$APPLOCALDATA/assets`) before any pack data is written there, closing off
/// arbitrary-file-write via a JS caller passing an unrelated absolute path.
///
/// Pure (no `AppHandle`) so it's unit-testable without a running Tauri app —
/// the command below only supplies `base` from `app.path().app_local_data_dir()`.
///
/// Three gates are applied, in order, and nothing touches the filesystem
/// until all of them pass:
/// 1. A raw (non-canonicalized) prefix check against `base`.
/// 2. A lexical scan rejecting any `..` (`Component::ParentDir`) anywhere in
///    the requested path. This is required in addition to (1): `..` is not
///    resolved by `Path::components()` / `Path::starts_with` — it's treated
///    as a literal path segment — so `<base>\..\..\evil` trivially satisfies
///    a raw `starts_with(base)` check (it's literally `base` joined with
///    more segments) while actually resolving outside `base` once the
///    filesystem interprets `..`. Rejecting here, before any directory is
///    created, is what stops `fs::create_dir_all` from ever materializing
///    that escaped directory in the first place — a purely-after-the-fact
///    canonicalize-and-compare check (gate 3) is too late, because
///    `fs::create_dir_all(requested)` would already have created the
///    escaped directory on disk by the time canonicalization runs.
/// 3. After creating `dest_dir` (needed for `canonicalize` to succeed, since
///    it may not exist yet on first download) — now safe, since gates 1-2
///    already proved it can't resolve outside `base` — both sides are
///    canonicalized and compared again, so a symlink planted under `base`
///    that points outside of it is still caught. (Comparing canonicalized
///    `base` against a *raw* `dest_dir` earlier would be wrong on Windows:
///    `fs::canonicalize` returns `\\?\`-prefixed verbatim paths, which never
///    match a non-canonical string even for a legitimate call.)
fn validate_dest_within_base(base: &Path, dest_dir: &str) -> Result<PathBuf, String> {
    let requested = Path::new(dest_dir);

    if !requested.starts_with(base) {
        return Err(
            "download_and_extract_pack: dest_dir must be inside the app's assets directory"
                .to_string(),
        );
    }

    if requested
        .components()
        .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err(
            "download_and_extract_pack: dest_dir must not contain '..' components".to_string(),
        );
    }

    fs::create_dir_all(base).map_err(|e| e.to_string())?;
    fs::create_dir_all(requested).map_err(|e| e.to_string())?;

    let base_canon = fs::canonicalize(base).map_err(|e| e.to_string())?;
    let dest_canon = fs::canonicalize(requested).map_err(|e| e.to_string())?;
    if !dest_canon.starts_with(&base_canon) {
        return Err(
            "download_and_extract_pack: dest_dir must be inside the app's assets directory"
                .to_string(),
        );
    }

    Ok(dest_canon)
}

/// Confirms `url` targets the app's configured R2 public base URL before any
/// network request is made, so a JS caller can't redirect this command's
/// (unscoped, unlike the JS-side `httpFetch` wrapper) HTTP client at an
/// arbitrary internal/cloud-metadata URL.
///
/// `configured_base` is expected to be `option_env!("R2_PUBLIC_BASE_URL")`
/// (baked in at compile time by build.rs, mirroring the existing
/// `SENTRY_DSN` forwarding). Fails closed: if it's unset, every URL is
/// rejected rather than the check being skipped.
///
/// Both URLs are parsed (via `reqwest::Url`, a re-export of the `url` crate
/// that `reqwest` already depends on, so no new Cargo.toml entry is needed)
/// and compared by exact `origin()` — scheme, host, and port together — with
/// an explicit `https` requirement on top. A plain string `starts_with`
/// check, used previously, is not safe here: `"https://pub-xxxxx.r2.dev"` is
/// a literal string prefix of the attacker-controlled
/// `"https://pub-xxxxx.r2.dev.attacker.tld/x"`, even though the latter
/// resolves to a completely different host. Parsing and comparing the host
/// component directly closes that off. Either URL failing to parse is
/// treated as a rejection.
fn validate_url_against_base(url: &str, configured_base: Option<&str>) -> Result<(), String> {
    const REJECTION: &str = "download_and_extract_pack: url is not an allowed R2 host";

    let base = match configured_base {
        Some(base) if !base.is_empty() => base,
        _ => return Err(REJECTION.to_string()),
    };

    let parsed_url = reqwest::Url::parse(url).map_err(|_| REJECTION.to_string())?;
    let parsed_base = reqwest::Url::parse(base).map_err(|_| REJECTION.to_string())?;

    if parsed_url.scheme() != "https" {
        return Err(REJECTION.to_string());
    }

    if parsed_url.origin() != parsed_base.origin() {
        return Err(REJECTION.to_string());
    }

    Ok(())
}

fn asset_client() -> Result<reqwest::Client, String> {
    crate::tls::with_tls_roots(reqwest::Client::builder())?
        .timeout(Duration::from_secs(300))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| e.to_string())
}

/// Free space on the volume that holds `path`. On a first launch the assets
/// directory does not exist yet (it is only created once a pack is installed)
/// and statvfs / GetDiskFreeSpaceEx fail on a missing path, so the nearest
/// existing ancestor is measured instead: it lives on the same volume.
#[tauri::command]
pub fn available_disk_space(path: String) -> Result<u64, String> {
    let target = Path::new(&path)
        .ancestors()
        .find(|ancestor| !ancestor.as_os_str().is_empty() && ancestor.exists())
        .ok_or_else(|| format!("no existing directory found for \"{path}\""))?;
    fs4::available_space(target).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn download_and_extract_pack(
    app: tauri::AppHandle,
    url: String,
    dest_dir: String,
    expected_sha256: String,
    expected_size: u64,
    loose: Option<bool>,
) -> Result<(), String> {
    use futures_util::StreamExt;
    use tauri::{Emitter, Manager};

    // Both checks happen before any file I/O or network request.
    validate_url_against_base(&url, option_env!("R2_PUBLIC_BASE_URL"))?;
    validate_expected_size(expected_size)?;
    let assets_base = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("assets");
    let dest_canon = validate_dest_within_base(&assets_base, &dest_dir)?;

    let client = asset_client()?;

    let response = client.get(&url).send().await.map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!(
            "download_and_extract_pack: HTTP {}",
            response.status()
        ));
    }
    if let Some(content_length) = response.content_length() {
        validate_download_size(content_length, expected_size)?;
    }

    // The zip is staged in the app's own cache directory rather than the OS
    // temp directory: on Android `std::env::temp_dir()` returns `/tmp`, which
    // does not exist and is not writable by an app process, so every download
    // would fail on the APK. `app_cache_dir()` resolves to a real per-app,
    // app-writable location on every platform Tauri supports (on Android, the
    // app's internal `cacheDir`).
    let cache_dir = app.path().app_cache_dir().map_err(|e| e.to_string())?;
    {
        let cache_dir = cache_dir.clone();
        tauri::async_runtime::spawn_blocking(move || fs::create_dir_all(&cache_dir))
            .await
            .map_err(|e| format!("download_and_extract_pack: blocking task failed: {e}"))?
            .map_err(|e| e.to_string())?;
    }

    // Created via `tempfile` rather than a `cache_dir.join(predictable name)`
    // path: creation is atomic (fails instead of racing/overwriting if the
    // name is ever reused) and the name itself is unpredictable, closing off
    // the local temp-file race/symlink-attack vector. `NamedTempFile` (and,
    // after conversion below, `TempPath`) also delete the underlying file on
    // `Drop` — so the temp file is cleaned up on *every* exit path from this
    // function (early `?` returns, the hash-mismatch branch, a failed
    // extraction, or normal success) without any manual bookkeeping.
    let mut named_temp = tempfile::Builder::new()
        .prefix("hatmp-pack-")
        .suffix(".zip")
        .tempfile_in(&cache_dir)
        .map_err(|e| e.to_string())?;

    let mut downloaded: u64 = 0;
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| e.to_string())?;
        downloaded = downloaded
            .checked_add(chunk.len() as u64)
            .ok_or_else(|| "download_and_extract_pack: downloaded size overflow".to_string())?;
        if downloaded > expected_size {
            return Err(format!(
                "download_and_extract_pack: downloaded {downloaded} bytes, exceeding the expected size of {expected_size} bytes"
            ));
        }
        named_temp.write_all(&chunk).map_err(|e| e.to_string())?;
        let _ = app.emit(
            "asset-sync://pack-progress",
            serde_json::json!({ "bytesDownloaded": downloaded }),
        );
    }

    // Closes the file handle but keeps the file on disk under its `TempPath`
    // guard, which still deletes it on drop — including on every early
    // return below.
    let temp_zip_path = named_temp.into_temp_path();
    validate_download_size(downloaded, expected_size)?;

    tauri::async_runtime::spawn_blocking(move || {
        let hash_ok = verify_sha256(&temp_zip_path, &expected_sha256)?;
        if !hash_ok {
            return Err("download_and_extract_pack: SHA-256 mismatch".to_string());
        }
        extract_zip(&temp_zip_path, &dest_canon, loose.unwrap_or(false))
    })
    .await
    .map_err(|e| format!("download_and_extract_pack: blocking task failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn returns_a_positive_value_for_an_existing_directory() {
        let dir = tempfile::tempdir().unwrap();
        let space = available_disk_space(dir.path().to_string_lossy().to_string()).unwrap();
        assert!(space > 0);
    }

    #[test]
    fn measures_the_nearest_existing_ancestor_of_a_missing_directory() {
        let dir = tempfile::tempdir().unwrap();
        let missing = dir.path().join("assets").join("not").join("created");
        let space = available_disk_space(missing.to_string_lossy().to_string()).unwrap();
        assert!(space > 0);
    }

    #[test]
    fn returns_an_error_for_a_nonexistent_path() {
        let result = available_disk_space("Z:\\this\\path\\does\\not\\exist\\at\\all".to_string());
        assert!(result.is_err());
    }

    #[test]
    fn verify_sha256_matches_known_hash() {
        let dir = tempfile::tempdir().unwrap();
        let file_path = dir.path().join("data.bin");
        std::fs::write(&file_path, b"hello world").unwrap();
        // sha256("hello world")
        let expected = "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9";

        assert!(verify_sha256(&file_path, expected).unwrap());
    }

    #[test]
    fn verify_sha256_rejects_a_mismatch() {
        let dir = tempfile::tempdir().unwrap();
        let file_path = dir.path().join("data.bin");
        std::fs::write(&file_path, b"hello world").unwrap();

        // A plausible-but-wrong 64-hex-char digest (16 hex groups of "1234567890abcdef"),
        // not just a wrong-length string of zeros.
        assert!(
            !verify_sha256(
                &file_path,
                "1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef"
            )
            .unwrap()
        );
    }

    #[test]
    fn validate_download_size_requires_the_manifest_size_exactly() {
        assert!(validate_download_size(1_024, 1_024).is_ok());
        assert!(validate_download_size(1_023, 1_024).is_err());
        assert!(validate_download_size(1_025, 1_024).is_err());
    }

    #[test]
    fn validate_expected_size_rejects_zero_and_oversized_packs() {
        assert!(validate_expected_size(0).is_err());
        assert!(validate_expected_size(MAX_EXPECTED_PACK_BYTES).is_ok());
        assert!(validate_expected_size(MAX_EXPECTED_PACK_BYTES + 1).is_err());
    }

    #[test]
    fn asset_client_does_not_follow_redirects() {
        use std::io::Read as _;
        use std::io::Write as _;
        use std::net::TcpListener;
        use std::thread;

        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = [0u8; 1024];
            let _ = stream.read(&mut request).unwrap();
            stream
                .write_all(b"HTTP/1.1 302 Found\r\nLocation: https://example.invalid/\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                .unwrap();
        });

        let status = tauri::async_runtime::block_on(async {
            asset_client()
                .unwrap()
                .get(format!("http://{address}/pack.zip"))
                .send()
                .await
                .unwrap()
                .status()
        });

        server.join().unwrap();
        assert_eq!(status, reqwest::StatusCode::FOUND);
    }

    #[test]
    fn validate_zip_limits_rejects_an_archive_with_too_many_entries() {
        let dir = tempfile::tempdir().unwrap();
        let zip_path = dir.path().join("too-many-entries.zip");
        {
            let file = std::fs::File::create(&zip_path).unwrap();
            let mut writer = zip::ZipWriter::new(file);
            for index in 0..=MAX_ZIP_ENTRIES {
                writer
                    .start_file(
                        format!("file-{index}.txt"),
                        zip::write::FileOptions::<()>::default(),
                    )
                    .unwrap();
            }
            writer.finish().unwrap();
        }

        assert!(validate_zip_limits(&zip_path).is_err());
    }

    #[test]
    fn extract_zip_writes_files_into_dest_dir() {
        use std::io::Write as _;

        let src_dir = tempfile::tempdir().unwrap();
        let zip_path = src_dir.path().join("pack.zip");
        {
            let file = std::fs::File::create(&zip_path).unwrap();
            let mut writer = zip::ZipWriter::new(file);
            writer
                .start_file("foo.txt", zip::write::FileOptions::<()>::default())
                .unwrap();
            writer.write_all(b"pack contents").unwrap();
            writer.finish().unwrap();
        }

        let dest_dir = tempfile::tempdir().unwrap();
        extract_zip(&zip_path, dest_dir.path(), false).unwrap();

        let extracted = std::fs::read_to_string(dest_dir.path().join("foo.txt")).unwrap();
        assert_eq!(extracted, "pack contents");
    }

    #[test]
    fn extract_zip_replaces_an_existing_pack_only_after_staging() {
        use std::io::Write as _;

        let src_dir = tempfile::tempdir().unwrap();
        let zip_path = src_dir.path().join("pack.zip");
        {
            let file = std::fs::File::create(&zip_path).unwrap();
            let mut writer = zip::ZipWriter::new(file);
            writer
                .start_file("new.txt", zip::write::FileOptions::<()>::default())
                .unwrap();
            writer.write_all(b"new contents").unwrap();
            writer.finish().unwrap();
        }

        let parent = tempfile::tempdir().unwrap();
        let dest_dir = parent.path().join("pack");
        std::fs::create_dir(&dest_dir).unwrap();
        std::fs::write(dest_dir.join("old.txt"), b"old contents").unwrap();

        extract_zip(&zip_path, &dest_dir, false).unwrap();

        assert_eq!(
            std::fs::read_to_string(dest_dir.join("new.txt")).unwrap(),
            "new contents"
        );
        assert!(!dest_dir.join("old.txt").exists());
    }

    #[test]
    fn extract_zip_merge_keeps_the_sibling_pack_directories() {
        use std::io::Write as _;

        let src_dir = tempfile::tempdir().unwrap();
        let zip_path = src_dir.path().join("loose.zip");
        {
            let file = std::fs::File::create(&zip_path).unwrap();
            let mut writer = zip::ZipWriter::new(file);
            writer
                .start_file("loose.txt", zip::write::FileOptions::<()>::default())
                .unwrap();
            writer.write_all(b"new loose").unwrap();
            writer
                .start_file("stale.txt", zip::write::FileOptions::<()>::default())
                .unwrap();
            writer.write_all(b"fresh").unwrap();
            writer.finish().unwrap();
        }

        let parent = tempfile::tempdir().unwrap();
        let dest_dir = parent.path().join("room");
        std::fs::create_dir_all(dest_dir.join("1001_rand")).unwrap();
        std::fs::write(dest_dir.join("1001_rand").join("back_1.png"), b"sibling").unwrap();
        std::fs::write(dest_dir.join("stale.txt"), b"old").unwrap();

        extract_zip(&zip_path, &dest_dir, true).unwrap();

        assert_eq!(
            std::fs::read(dest_dir.join("1001_rand").join("back_1.png")).unwrap(),
            b"sibling"
        );
        assert_eq!(
            std::fs::read_to_string(dest_dir.join("loose.txt")).unwrap(),
            "new loose"
        );
        assert_eq!(
            std::fs::read_to_string(dest_dir.join("stale.txt")).unwrap(),
            "fresh"
        );
    }

    #[test]
    fn extract_zip_merge_creates_a_missing_destination() {
        use std::io::Write as _;

        let src_dir = tempfile::tempdir().unwrap();
        let zip_path = src_dir.path().join("loose.zip");
        {
            let file = std::fs::File::create(&zip_path).unwrap();
            let mut writer = zip::ZipWriter::new(file);
            writer
                .start_file("loose.txt", zip::write::FileOptions::<()>::default())
                .unwrap();
            writer.write_all(b"loose").unwrap();
            writer.finish().unwrap();
        }

        let parent = tempfile::tempdir().unwrap();
        let dest_dir = parent.path().join("room");

        extract_zip(&zip_path, &dest_dir, true).unwrap();

        assert_eq!(
            std::fs::read_to_string(dest_dir.join("loose.txt")).unwrap(),
            "loose"
        );
    }

    #[test]
    fn validate_dest_within_base_accepts_a_subdirectory_of_base() {
        let root = tempfile::tempdir().unwrap();
        let base = root.path().join("assets");
        let dest = base.join("images-room-1");

        let result = validate_dest_within_base(&base, dest.to_str().unwrap());

        assert!(result.is_ok());
        assert!(
            result
                .unwrap()
                .starts_with(fs::canonicalize(&base).unwrap())
        );
    }

    #[test]
    fn validate_dest_within_base_rejects_a_path_outside_base() {
        let root = tempfile::tempdir().unwrap();
        let base = root.path().join("assets");
        let outside = tempfile::tempdir().unwrap();

        let result = validate_dest_within_base(&base, outside.path().to_str().unwrap());

        assert!(result.is_err());
    }

    #[test]
    fn validate_dest_within_base_rejects_a_sibling_directory_with_a_shared_prefix() {
        // Regression guard: "assets-evil" starts with the same characters as
        // "assets" but is not a subdirectory of it, so a naive string
        // `starts_with` on the un-normalized strings must not be fooled by this.
        let root = tempfile::tempdir().unwrap();
        let base = root.path().join("assets");
        let sibling = root.path().join("assets-evil");

        let result = validate_dest_within_base(&base, sibling.to_str().unwrap());

        assert!(result.is_err());
    }

    #[test]
    fn validate_dest_within_base_rejects_parent_dir_traversal_without_touching_disk() {
        // Regression guard for the `..`-bypass: `<base>\..\..\evil` trivially
        // satisfies a raw (non-canonicalized) `starts_with(base)` check, since
        // `..` is treated as a literal path segment rather than being
        // resolved — so this must be caught by an explicit scan for
        // `Component::ParentDir`, before `fs::create_dir_all` ever runs.
        let root = tempfile::tempdir().unwrap();
        let base = root.path().join("assets");
        let escaping = base.join("..").join("..").join("evil");

        let result = validate_dest_within_base(&base, escaping.to_str().unwrap());

        assert!(result.is_err());
        // Nothing must have reached the filesystem before rejection: not the
        // directory the traversal resolves to...
        assert!(!escaping.exists());
        // ...and not even `base` itself, which an implementation that creates
        // directories before fully validating could materialize regardless.
        assert!(!base.exists());
    }

    #[test]
    fn validate_url_against_base_accepts_a_url_under_the_configured_base() {
        let result = validate_url_against_base(
            "https://pub-xxxxx.r2.dev/packs/foo.zip",
            Some("https://pub-xxxxx.r2.dev"),
        );
        assert!(result.is_ok());
    }

    #[test]
    fn validate_url_against_base_rejects_a_mismatched_host() {
        let result = validate_url_against_base(
            "https://evil.example.com/packs/foo.zip",
            Some("https://pub-xxxxx.r2.dev"),
        );
        assert!(result.is_err());
    }

    #[test]
    fn validate_url_against_base_fails_closed_when_unconfigured() {
        // No R2_PUBLIC_BASE_URL baked in (as in this dev/test build): every
        // URL must be rejected rather than the check being silently skipped.
        let result = validate_url_against_base("https://pub-xxxxx.r2.dev/packs/foo.zip", None);
        assert!(result.is_err());
    }

    #[test]
    fn validate_url_against_base_rejects_a_domain_suffix_attack() {
        // Regression guard: "https://pub-xxxxx.r2.dev" is a literal string
        // prefix of this attacker URL, so a `starts_with` check alone would
        // wrongly accept it even though it resolves to a different host.
        let result = validate_url_against_base(
            "https://pub-xxxxx.r2.dev.attacker.tld/packs/foo.zip",
            Some("https://pub-xxxxx.r2.dev"),
        );
        assert!(result.is_err());
    }

    #[test]
    fn validate_url_against_base_rejects_a_non_https_scheme() {
        let result = validate_url_against_base(
            "http://pub-xxxxx.r2.dev/packs/foo.zip",
            Some("https://pub-xxxxx.r2.dev"),
        );
        assert!(result.is_err());
    }

    #[test]
    fn validate_url_against_base_rejects_an_unparseable_url() {
        let result = validate_url_against_base("not a url", Some("https://pub-xxxxx.r2.dev"));
        assert!(result.is_err());
    }
}
