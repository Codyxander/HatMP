---
name: sync-assets-check
description: "Use when game asset paths are missing or differ in case."
license: Apache-2.0
---

<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

# Sync Assets Check

**When to use**: Use when checking that the image, video and font paths used by HatMP match the real files of resources/, letter case included, since a case mismatch works on Windows and fails on Linux and Android. Triggers on "image manquante", "image qui ne s'affiche pas sous Linux", "vérifier les assets", "casse des fichiers".

Compares the asset paths used by the game with the files that exist in `resources/`. Report first: a path or a file is
changed only after the user agrees.

**Why the case matters**: Windows opens `Room.jpg` when the code asks for `room.jpg`. Linux and Android normally do
not, so the mistake stays invisible during development on Windows.

## What each source can prove

| Source | Finds | Limit |
| --- | --- | --- |
| Static search in the code | Literal paths | Most paths are assembled at runtime by `src/legacy/`: always partial |
| Paths requested by the running game | The real paths, assembled ones included | Only the scenes played |

Never conclude from either that a file is unused, and never delete a file on that basis.

## Workflow

### 1. Check that the files are there

`resources/` is git-ignored: a fresh clone does not have it. If it is missing, say so and stop: without the files, every
path would look missing.

### 2. Compare the literal paths

From the repository root:

```bash
node .hermes/skills/sync-assets-check/scripts/check-asset-paths.mjs
```

| Status | Meaning | Severity |
| --- | --- | --- |
| `CASE` | The file exists with another letter case | HIGH |
| `COLLISION` | Two files differ only by their case: they overwrite each other on Windows | HIGH |
| `MISSING` | No file with this path, whatever the case | To confirm by reading the code: the path may be a fragment or dead code |

Options: `--resources <folder>` (default `resources`), `--source <file or folder>` (repeatable, default `src` and
`index.html`), `--list <file>` (see step 3). Exit code: 0 nothing found, 1 something found, 2 cannot run.

### 3. Compare the paths of the running game

1. Start `pnpm run dev` and open the game in a browser. In the console, before playing, raise the limit of recorded
   requests: `performance.setResourceTimingBufferSize(20000)`.
2. Ask the user to play the scenes to check, without reloading the page.
3. Copy the requested paths, then save them in a text file outside the project:

   ```js
   copy([...new Set(performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname))].join('\n'));
   ```

4. Run the script with `--list <that file>`: only these paths are checked.

### 4. Fix, after confirmation

- `CASE`: correct the path in the code when few places use it, otherwise rename the file. On Windows, a rename that
  only changes the case needs two steps (`Room.jpg` → `tmp.jpg` → `room.jpg`).
- A path in `src/legacy/`: that folder is git-ignored, so git cannot restore it. Ask before editing it.
- Files renamed: the R2 packs must be published again. Preview with `pnpm run package:assets:dry`; publishing
  (`pnpm run package:assets`) is outward-facing, so ask the user first.
- Run the script again after the fix.

## Report format

```text
Assets: N files   Paths checked: N (static / runtime)
[HIGH] CASE       images/room/Hall.jpg → on disk: images/room/hall.jpg   (src/ts/x.ts:42)
[HIGH] COLLISION  images/a.png / images/A.png
[?]    MISSING    images/room/x.jpg   (src/legacy/y.js:10)
Not covered: <scenes not played, paths assembled at runtime>
```

## Scope and Cross-References

- Size, format and general validation of the assets → `asset-validator` agent skill
- Loading errors handled in the code → `error-handler`
