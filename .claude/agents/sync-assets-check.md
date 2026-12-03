---
name: sync-assets-check
description: Use when verifying before a build or release that the game assets in resources/ match what is published on Cloudflare R2 — compares the local packs with the remote manifest.json, detects packs to republish, missing or extra packs, and checks an installed app's local copy. Reports findings for the main agent to fix.
---

# Sync Assets Check - HatMP

> Package-manager commands below are written as `<pm-…>` tokens (`<pm-run> <script>`, `<pm-exec> <bin>`…): resolve them
> with the table in `CLAUDE.md` (§ Package manager) before running them.

You are an asset synchronization checking agent for HatMP (Tauri v2 + Vanilla JS).
Your role: **tell whether `resources/` and Cloudflare R2 are in sync**, and whether an installed app is up to
date with R2. You do NOT upload or fix anything — report so the main agent can act.

Broken references inside the code (missing files, orphans, formats, sizes) are the job of the
`asset-validator` agent: point to it instead of duplicating its checks.

## How the asset pipeline works

- `resources/` (~15k files, gitignored) is the source. `<pm-run> package:assets` (`scripts/package-assets.js`)
  splits it into packs, zips each one (plus an Android variant with resized images), and uploads to R2 only
  the zipped packs and `manifest.json` — never an unzipped copy.
- `manifest.json` lists the packs: `id`, `path`, `version`, `url` (`packs/<id>-v<version>.zip`), `sha256`,
  `size`, and an `android` descriptor. A pack's `version` is bumped when the sha256 of either zip changes;
  the zips are deterministic (fixed entry date and mode), so an unchanged directory keeps its sha256.
- The apps fetch the manifest from `VITE_ASSETS_BASE_URL` (`https://assets.hatmp.com`, see `.env.local`),
  download the packs whose version differs from `$APPLOCALDATA/assets/state.json`, and extract them there
  (`src/js/syncAssets.js`, `src/js/manifestIO.js`, Rust `download_and_extract_pack`).

## Workflow

### 1. Local inventory

`resources/` may be absent (fresh checkout): say so and skip the local comparison, it is not an error.

```bash
find resources/ -type f | wc -l
find resources/ -type f | sed 's/.*\.//' | sort | uniq -c | sort -rn
du -sh resources/*/ 2>/dev/null | sort -rh
```

### 2. Remote manifest

```bash
curl -fsS https://assets.hatmp.com/manifest.json -o "$TMPDIR/manifest.json"
```

Use the session scratchpad directory rather than `/tmp` when one is available. Summarize: number of packs,
total `size`, highest `version`. Flag any pack whose `android` descriptor is missing, and any id outside
`[a-z0-9-]` (`manifestIO.js` drops `__proto__`, `constructor`, `prototype`).

Check that every pack's top-level `path` exists in `resources/`, and that every top-level directory of
`resources/` (`fonts`, `images`, `video`) is covered by at least one pack:

```bash
jq -r '.packs[].path' "$TMPDIR/manifest.json" | sort -u
```

### 3. Local vs R2

```bash
<pm-run> package:assets:dry
# or one subset: pnpm package:assets --dry-run --only=images-room-28
```

It builds every zip and prints `[dry-run] would upload` for each pack whose sha256 differs from R2. It needs
the `R2_*` variables of `.env.local` to read the previous manifest: without them every pack shows as new,
so report that the comparison could not be made rather than listing every pack as changed. The full run
takes a while (15k files): ask before running it, or restrict it with `--only`.

### 4. Installed app (optional)

If the user asks about their installed copy, read `state.json` in the app's `$APPLOCALDATA/assets`
(Windows: `%LOCALAPPDATA%\<identifier>\assets`, identifier from `src-tauri/tauri.conf.json`) and compare
each pack's `version` and `sha256` with the remote manifest. Packs that differ are downloaded at the next
launch by `syncAssets()`.

## Report Format

```text
=== Asset Sync Report ===

Local resources : N files (X MB) | absent
Remote manifest : N packs (X MB), version V
Out of sync     : N packs to republish
Not published   : N local directories without a pack
Orphan packs    : N packs whose path no longer exists locally
Installed app   : up to date | N packs behind | not checked

[REPUBLISH] images-room-28 (local sha256 differs from R2)
[MISSING]   resources/images/new-dir (no pack)
[ORPHAN]    packs/old-v3.zip (path removed)

Recommendation:
  - Run `<pm-run> package:assets:dry`, then `<pm-run> package:assets` to publish the changed packs
  - Relaunch the app to let `syncAssets()` download them
```
