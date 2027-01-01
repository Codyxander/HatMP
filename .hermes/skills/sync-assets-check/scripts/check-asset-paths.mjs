// Copyright 2026 Codyxander.
// SPDX-License-Identifier: Apache-2.0

/**
 * Compares the asset paths found in the code (or listed in a file) with the files of resources/,
 * letter case included. Read-only.
 *
 * Usage: node check-asset-paths.mjs [--resources <folder>] [--source <file|folder>]... [--list <file>]
 * Run it from the repository root. Exit code: 0 nothing found, 1 something found, 2 cannot run.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

const ASSET_PATH =
    /(?<![\w-])((?:images|video|fonts)\/[^"'`()<>?#*$\\{}\r\n]+?\.(?:png|jpg|jpeg|gif|webp|avif|svg|bmp|mp4|webm|ogv|woff|woff2|ttf|otf))\b/gi;
const CODE_EXT = new Set(['.js', '.mjs', '.cjs', '.ts', '.mts', '.html', '.css', '.scss', '.json']);

/** @param {string} message @returns {never} */
function stop(message) {
    throw new Error(message);
}

/** Every file under `target` (a file or a folder). @param {string} target @returns {string[]} */
function walk(target) {
    if (!statSync(target).isDirectory()) return [target];
    return readdirSync(target, { withFileTypes: true }).flatMap((entry) => {
        if (entry.name === 'node_modules') return [];
        const full = path.join(target, entry.name);
        if (entry.isDirectory()) return walk(full);
        return entry.isFile() ? [full] : [];
    });
}

/** @param {string} text */
function decode(text) {
    try {
        return decodeURIComponent(text);
    } catch {
        return text; // a literal "%" in a file name
    }
}

/** @returns {{ resources: string, source?: string[], list?: string }} */
function readOptions() {
    try {
        return parseArgs({
            options: {
                resources: { type: 'string', default: 'resources' },
                source: { type: 'string', multiple: true },
                list: { type: 'string' },
            },
        }).values;
    } catch (error) {
        return stop(error instanceof Error ? error.message : String(error));
    }
}

const options = readOptions();
if (!existsSync(options.resources)) stop(`Folder not found: ${options.resources}. The assets are not on this machine.`);

const files = walk(options.resources).map((f) => path.relative(options.resources, f).replaceAll('\\', '/'));
if (files.length === 0) stop(`${options.resources} is empty: nothing to compare with.`);

/** @type {Map<string, string[]>} */
const byLowerCase = new Map();
for (const file of files) {
    const key = file.toLowerCase();
    byLowerCase.set(key, [...(byLowerCase.get(key) ?? []), file]);
}

/** Asset path → first place that uses it. @type {Map<string, string>} */
const used = new Map();
const sources = options.list ? [options.list] : (options.source ?? ['src', 'index.html']).filter((s) => existsSync(s));
if (sources.length === 0 || !sources.every((s) => existsSync(s))) stop('No source to read: run from the repository root.');

for (const file of sources.flatMap(walk)) {
    if (!options.list && !CODE_EXT.has(path.extname(file).toLowerCase())) continue;
    readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
        for (const match of line.matchAll(ASSET_PATH)) {
            const asset = path.posix.normalize(decode(match[1] ?? ''));
            if (!used.has(asset)) used.set(asset, `${file.replaceAll('\\', '/')}:${index + 1}`);
        }
    });
}

const results = { CASE: 0, COLLISION: 0, MISSING: 0 };
for (const same of byLowerCase.values()) {
    if (same.length < 2) continue;
    results.COLLISION++;
    console.log(`COLLISION  ${same.join(' / ')}`);
}
for (const [asset, where] of used) {
    const found = byLowerCase.get(asset.toLowerCase());
    if (found?.includes(asset)) continue;
    results[found ? 'CASE' : 'MISSING']++;
    console.log(found ? `CASE       ${asset} → on disk: ${found.join(' / ')}   (${where})` : `MISSING    ${asset}   (${where})`);
}

console.log(
    `\nAssets: ${files.length}   Paths checked: ${used.size} (${options.list ? 'runtime list' : 'static, partial'})   ` +
    `CASE: ${results.CASE}   COLLISION: ${results.COLLISION}   MISSING: ${results.MISSING}`
);
process.exitCode = results.CASE + results.COLLISION + results.MISSING > 0 ? 1 : 0;
