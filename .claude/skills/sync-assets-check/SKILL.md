---
name: sync-assets-check
description: Use when verifying game asset integrity before a build — checks that local assets in resources/ match expected state, detects missing or extra files, and validates the sync with Cloudflare R2.
disable-model-invocation: true
---

# Sync Assets Check

> Package-manager commands below are written as `<pm-…>` tokens (`<pm-run> <script>`, `<pm-exec> <bin>`…): resolve them
> with the table in `CLAUDE.md` (§ Package manager) before running them.

Verifies the integrity and completeness of game assets in `resources/` before a build or release.

## Workflow

1. Read the remote asset manifest (`manifest.json`, fetched via `src/js/manifestIO.js` — lists R2 packs, not
   individual files)
2. Scan `resources/` for current local assets (gitignored — only present if synced locally; a fresh checkout
   has none, which is expected, not a discrepancy)
3. Cross-reference with code references
4. Report discrepancies

## 1. Local Asset Inventory

List all assets currently in `resources/`:

```bash
find resources/ -type f | sort > /tmp/local-assets.txt
wc -l /tmp/local-assets.txt
```

Group by type:

```bash
find resources/ -type f | sed 's/.*\.//' | sort | uniq -c | sort -rn
```

## 2. Referenced Assets

`resources/` (~15k files) is gitignored and never copied into `dist/` (`public/` only holds the favicon).
Assets resolve at runtime: `src/js/resourceLoader.js`'s `resourceUrl()` (an `asset://` URL of the local
copy the apps extract from the R2 packs; there is no web build of the game), and, for the original engine's relative URLs
(`./images/room/x.png`), `src/js/legacyAssets.js`, which rewrites them the same way (on the dev server,
`scripts/legacyEnginePlugin.js` serves `/images`, `/video` and `/fonts` straight from `resources/`).

### Limits of a static search

Most asset paths are **built at runtime** by the original engine (`src/js/legacy/`, e.g. a room's
`image: "203_entrance/203_enter.jpg"` prefixed with `images/room/`), so a text search finds only a small
fraction of them, and nothing records what the running game really loads. Report the results of this check
as **partial**: never conclude from a static search alone that a file is missing or unused.

### Static references (partial)

Useful to check the start screen and the modern code, not the game itself:

```bash
# HTML references
grep -oh 'data-resource="[^"]*"' index.html | sed 's/data-resource="//;s/"$//' | sort -u

# JS references (resourceUrl / hydrateResourceCssVars path arguments, e.g. CURSOR_RESOURCES in src/main.js)
grep -rn 'resourceUrl(\|hydrateResourceCssVars(' src/main.js src/js/ --include="*.js"

# Literal paths in the original engine (a few only: most are assembled at runtime)
grep -rhoE "(images|video|fonts)/[A-Za-z0-9_./-]+" src/js/legacy | sort -u
```

## 3. Discrepancy Check

### Missing assets (referenced but not present)

For each referenced asset path, resolve it relative to `resources/` and check existence.
Flag each missing file:

```text
[MISSING] path/to/asset.png
  Referenced in: index.html:129
  Fix: Verify the filename (and its case) — if legit, it is downloaded automatically by `syncAssets()` (src/js/syncAssets.js) from R2 the next time the native app launches
```

### Unreferenced assets (present but not used)

Do not report them: the static search above would list nearly every file, since the engine assembles most
paths at runtime, and nothing records which files the game loads. Say that this check cannot be done
reliably, and never suggest deleting a file on that basis.

## 4. Size Summary

```bash
du -sh resources/
du -sh resources/*/ 2>/dev/null | sort -rh
```

Report total asset size and breakdown by subdirectory.

## Report Format

```text
=== Asset Sync Report ===

Local assets  : N files (X MB total)
Referenced    : N unique paths in source
Missing       : N files (need sync or fix)

[MISSING] details...

Recommendation:
  - Relaunch the app to let `syncAssets()` (src/js/syncAssets.js) fetch missing packs from R2 automatically — or run `<pm-run> package:assets` first if the packs were never published to R2 (`<pm-run> package:assets:dry` to preview)
  - Non-image files or videos left in resources/images: `<pm-run> clean:images` (dry run; `-- --apply` to act)
```
