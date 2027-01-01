---
name: save-compat-check
description: "Use when a change may break loading older game saves."
license: Apache-2.0
---

<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

# Save Compatibility Check

**When to use**: Use when a change touches what HatMP writes to or reads from a save (character, inventory, rooms, progress), to check that older saves still load. Triggers on "compatibilité des sauvegardes", "ancienne sauvegarde", "la sauvegarde ne charge plus", or before a release that changes the game state.

Checks that a save made with an older version still loads after a change, with the same content. A player who loses a
save cannot get it back: when in doubt, report a risk instead of concluding that all is well.

## Rules

- Work on **copies** of saves. Never open, move or overwrite the user's real saves.
- Never write a converter, or change the save format, without the user's agreement.
- A save may hold personal choices of the player: never send it to an online service, and do not commit a real one
  without asking.

## Workflow

### 1. Find how the game saves

Do not assume the format, read it:

- search `save()`, `load()`, `localStorage` and `JSON.parse` in `src/legacy/` (`saves.js`, `char.js`...), `src/js/` and
  `src/ts/`
- note where a save is stored, its format, its version field if there is one, and every module that adds data to it
- note what `load()` does with a missing, unknown or invalid field

### 2. Compare the shape before and after

"Before" is the last released version: its git tag, or the copy in `.legacy-reference/` for a script of `src/legacy/`
(git-ignored, so git has no history of it). Without a reference, say so and ask for a save made with the old version.

| Change | Risk | What to check |
| --- | --- | --- |
| Field added | MEDIUM | `load()` gives a default value when it is absent |
| Field removed | LOW | An old save that still has it loads without error |
| Field renamed or moved | HIGH | The old name is still read |
| Type or unit changed | HIGH | The old value is converted |
| Identifier changed (room, item, character) | HIGH | Old identifiers are mapped to the new ones |
| Order or length of an array changed | HIGH | Entries saved by index still point at the right thing |
| Storage key or location changed | HIGH | The old place is still read |

### 3. Prove it with a test

1. Take a save made by the **old** version, never one written by the new code. Ask the user for a copy, or produce it
   with the old scripts as the fixture generators of `__tests__/helpers/` do.
2. Store it as `__tests__/src/js/fixtures/<name>.save-v<version>.json`, without personal data.
3. Test, following `gen-test`: it loads without error, each important value is kept, new fields get their default, and
   saving then loading again gives the same state.
4. Add an incomplete save and an invalid one: the game must report the problem and not erase the original.

Run the new test, then `pnpm run test`.

### 4. Check in the game

Ask the user to load a copy of an old save, play one room, save and load again. The tests do not cover the whole legacy
engine.

## Report format

```text
SAVE COMPATIBILITY   from <old version> to <new version>
RESULT: COMPATIBLE (tested) / AT RISK / BROKEN / NOT VERIFIED

[HIGH/MEDIUM/LOW] <field>
  Change  : what differs
  Effect  : what the player would see
  Place   : src/path/file.js:42
  Fix     : suggestion

Tested with : <saves used>
Not tested  : <the rest>
```

Write `COMPATIBLE` only when a real save of the old version was loaded by the new code.

## Scope and Cross-References

- Migration of a legacy script → `legacy-to-esm`
- Tests → `gen-test`; debugging a load that fails → `test-debug`
- Error messages when a load fails → `error-handler`
