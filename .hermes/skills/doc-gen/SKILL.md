---
name: doc-gen
description: "Use when writing JSDoc or TSDoc comments."
license: Apache-2.0
---

<!--
 Copyright 2026 Codyxander.
 SPDX-License-Identifier: Apache-2.0
-->

# Doc Generator (JSDoc / TSDoc)

**When to use**: Use when generating or improving JSDoc or TSDoc documentation for JS/TS functions, classes, or modules. Triggers on "documenter ce fichier", "ajouter la JSDoc", "compléter la TSDoc".

Writes or improves the documentation comments of JS/TS code. It changes **comments only**: never the behaviour, the
signatures or the names.

## Project context

- Read `README.md`, `tsconfig.json`/`jsconfig.json` and the ESLint config first: the project's documentation rules win
  over the ones below.
- Look at one or two documented files next to the target and copy their style (language, tone, level of detail).
- `.js` files: **JSDoc with types**. When `checkJs` is on, these types are type-checked: a wrong one is an error.
- `.ts` files: **TSDoc without types**, since the signature already gives them.
- Never edit `src/legacy/`, generated files or dependencies.

## Workflow

1. Take the scope from the request: a function, a file or a folder. Ask if none is given. For a folder, list the files
   first and work file by file.
2. Read the whole file, and the callers when the use of a parameter is not obvious.
3. List what is missing, wrong or outdated: exported functions, classes, public methods, types, module header.
4. Write or fix the comments, exported items first.
5. Validate (see below) and report.

## What to write

| Element | Content |
| --- | --- |
| Module header | What the module is for, and its side effects at import, if any |
| Function | One sentence on what it does, then what the signature does not say: units, limits, side effects |
| `@param` | Role of the parameter, accepted values, default |
| `@returns` | Meaning of the value, including `null`, `undefined` or an empty result. Omit it when nothing is returned |
| `@throws` | Only errors the code really throws, with the condition |
| `@example` | Only when the call is not obvious; the example must be valid code |
| `@deprecated` | Only when the code or the user says so, with the replacement |

### JavaScript (JSDoc)

```js
/**
 * Limits a value to a range.
 * @param {number} value
 * @param {number} min lower bound, included
 * @param {number} [max=100] upper bound, included
 * @returns {number} `value`, or the nearest bound when it is outside the range
 */
export function clamp(value, min, max = 100) {
    return Math.min(Math.max(value, min), max);
}
```

Shared shapes go in a `@typedef`, optional parameters in brackets, imported types in `import('./file.js').TypeName`.

### TypeScript (TSDoc)

```ts
/**
 * Limits a value to a range.
 *
 * @param value - Value to limit
 * @param min - Lower bound, included
 * @param max - Upper bound, included
 * @returns `value`, or the nearest bound when it is outside the range
 */
export function clamp(value: number, min: number, max = 100): number {
    return Math.min(Math.max(value, min), max);
}
```

## Rules

- Never guess. If the code does not show why something is done, leave it out and list the question in the report.
- Do not paraphrase the name (`getUser`: "Gets the user"): say something useful or keep it to one short line.
- Keep existing comments that explain a reason, a workaround or a license, and tool directives (`eslint-disable`,
  `@ts-expect-error`, `@vitest-environment`).
- Avoid `any`, `Object` and `Function` as JSDoc types when a precise type can be read from the code.
- A bug found while documenting is reported, not fixed.

## Validation

Run the scripts that exist in `package.json`, and say which ones were not run:

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:ts
```

Then read the diff: it must contain comment lines only.

## Report

Files changed, number of items documented or fixed, result of each command, and the questions left open.

## Scope and Cross-References

- For the release notes → `changelog-gen`
- For a review of the code itself → `code-reviewer` agent skill
- For unit tests → `gen-test`
