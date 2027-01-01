---
name: legacy-to-esm
description: "Use when migrating a src/legacy script to an ES module."
license: Apache-2.0
---

<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

# Legacy script to ES module (HatMP)

**When to use**: Use when modernizing a HatMP script from src/legacy into an ES module in src/js with a characterization test. Triggers on "moderniser chat.js", "migrer un fichier legacy", "passer en ESM".

Turns one classic script of `src/legacy/` into a module of `src/js/` **without changing what the game does**.
The proof is a characterization test: the original and the module go through the same exercise and must give the
same results.

## Rules

- One script per run. Never modernize a second file "while at it".
- Record the fixture from the ORIGINAL script, before writing the module. Never regenerate it from the module.
- A bug found in the original is not fixed silently: see "Bugs of the original".
- `src/legacy/` is git-ignored: git cannot restore it. Copy the original to `.legacy-reference/` (also git-ignored)
  before anything else, and never delete a file of `src/legacy/` without asking.
- Never load both versions: the old script would replace the state of the module.

## 0. Choose and read

1. Without a file name from the user, propose the first entry of `CORE_ORDER` in `src/ts/legacy-loader.ts`, then ask.
2. Read the whole script, then one migrated example of similar size with its test, its `*Env.js` helper and its
   fixture generator. Good models: `src/js/nav.js` (writes to the page), `src/js/supportingChar.js` (state and
   links), `src/js/scChange.js` (small).
3. List and report:
   - the globals it defines (top-level `var`, functions, and undeclared assignments that leak)
   - the globals it reads, and whether each is already a module of `src/js/` or still legacy
   - who reads its globals: search `src/legacy/`, `src/js/`, `src/ts/` and `index.html`
   - whether its state goes into the saves (`save()`, `load()`, `saves.js`, `char.js`)

## 1. Record the original behaviour

Create, following the existing files:

| File | Role |
| --- | --- |
| `__tests__/helpers/<name>Env.js` | Fake collaborators that record their calls, and `exercise<Name>()`, which runs every public function |
| `__tests__/helpers/generate<Name>Fixture.mjs` | Evaluates the original in a jsdom window and writes the fixture |
| `__tests__/src/js/fixtures/<name>.legacy.json` | The recorded results |

- Make the exercise deterministic: fixed dates, fake timers, no real randomness.
- Cover the branches: day and night, unknown names, missing arguments, limits, save then load.
- Run `node __tests__/helpers/generate<Name>Fixture.mjs` and read the result: a fixture full of `null` or errors
  proves nothing.

## 2. Write the module

`src/js/<name>.js`, with large data tables in `src/js/<name>Data.js`.

- Header comment: what the module does, which globals it exposes and why, what it still reads from the legacy scripts.
- JavaScript with full JSDoc types: `tsconfig.json` has `checkJs` and `strict`. These modules stay `.js`, like the
  others of `src/js/`, although new code elsewhere is `.ts`.
- Import `$` from `jquery` and the migrated modules by relative path (`./global.js`).
- A collaborator still in `src/legacy/`: declare it with `/* global name */` and read it when a function runs, never
  when the module is imported (it does not exist yet).
- Import loop between two modules: hand the object over with a `bind<Name>()` function, like `bindSc` in `nav.js`.
- Keep the names, the order of the arguments and the return values: the rooms call them by position.
- No inline handler (`onclick=`, `onerror=`) in the markup: the CSP is `script-src 'self'`.
- Keep the media paths relative (`./images/...`): `src/ts/legacy-resource-urls.ts` rewrites them in the packaged app.
- End with the bridge:

```js
// Bridge for the legacy scripts, which read the bare global `name`. Remove it once none of them does.
Object.assign(globalThis, { name });
```

## 3. Test

`__tests__/src/js/<name>.test.js`, with `// @vitest-environment jsdom` on the first line when it touches the page
(the default environment is `node`). Check:

- the same steps and the same results as the fixture
- the global is exposed, and the variables the original leaked no longer are
- each deliberate difference, in a test of its own whose name says why

## 4. Switch over

1. `src/main.ts`: import the module before `loadLegacyScripts()`, after the modules it reads, with a comment
   explaining its position.
2. `src/ts/legacy-loader.ts`: remove the file from `CORE_ORDER` and update the comment above it.
3. `__tests__/src/ts/legacy-loader.test.ts`: it uses `chat.js` as its example of a required script. When that one is
   migrated, use another entry of `CORE_ORDER`.
4. `src/types/legacy-globals.d.ts`: remove the declaration if nothing typed reads the bare global any more.
5. Other modules of `src/js/` that read the bare global: import it, or use a `bind` function if that makes a loop.

## 5. Verify

```sh
pnpm exec vitest run __tests__/src/js/<name>.test.js
pnpm run test
pnpm run typecheck
pnpm run lint
pnpm run lint:ts
pnpm run build
```

Tell the user before `pnpm run build`: it uploads source maps to Sentry when a token exists. Then ask the user to
play a short path that uses the module (new game, one room, save, reload), since the E2E specs do not exercise the
legacy engine.

## Bugs of the original

Add a section for the script to `report-for-author.md` (local, git-ignored), with the existing headings:

- **Fixed**: only what cannot change the game (leaked variables, invalid markup) or what crashed.
- **Not fixed: please decide**: anything that changes balance, texts, saves or story. Typos shown to the player go here.
- **Removed**: dead code, with the proof that nothing calls it.

## Final report

Files created and changed, globals exposed, number of fixture steps compared, result of each command, deliberate
differences, questions for the author. Say plainly what was not run.

## Related skills

Review of the migration, read-only: `legacy-migration-reviewer` agent skill. State stored in the saves: `save-compat-check`.
Ordinary unit tests: `gen-test`. Commit: `commit-batches`.
