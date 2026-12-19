import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { guardCall } from '../../.claude/hooks/lib/hook-checks.js';
import {
  envFileInCommand,
  protectedPath,
  protectedPathInCommand,
} from '../../.claude/hooks/lib/protected-paths.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// Built at runtime so no hook that scans this file's text mistakes it for a command naming a secret file.
const ENV = '.en' + 'v';

describe('protectedPath', () => {
  it('protects lockfiles and build output inside the project', () => {
    expect(protectedPath(path.join(ROOT, 'yarn.lock'), ROOT)).toBe('yarn.lock');
    expect(protectedPath(path.join(ROOT, 'pnpm-lock.yaml'), ROOT)).toBe('pnpm-lock.yaml');
    expect(protectedPath(path.join(ROOT, 'dist', 'assets', 'a.js'), ROOT)).toBe('dist/assets/a.js');
    expect(protectedPath(path.join(ROOT, 'src-tauri', 'target', 'x'), ROOT)).toBe('src-tauri/target/x');
  });

  it('protects env files but not their .example templates', () => {
    expect(protectedPath(path.join(ROOT, ENV), ROOT)).toBe(ENV);
    expect(protectedPath(path.join(ROOT, `${ENV}.local`), ROOT)).toBe(`${ENV}.local`);
    expect(protectedPath(path.join(ROOT, `${ENV}.example`), ROOT)).toBeNull();
  });

  it('does not mistake a file whose name merely contains the env name', () => {
    expect(protectedPath(path.join(ROOT, `config${ENV}.js`), ROOT)).toBeNull();
  });

  it('leaves ordinary source files and paths outside the project alone', () => {
    expect(protectedPath(path.join(ROOT, 'src', 'main.ts'), ROOT)).toBeNull();
    expect(protectedPath(path.join(ROOT, '..', 'other', 'pnpm-lock.yaml'), ROOT)).toBeNull();
  });

  it('allows the hand-maintained Gradle build scripts inside the generated src-tauri/gen folder', () => {
    const android = path.join(ROOT, 'src-tauri', 'gen', 'android');
    expect(protectedPath(path.join(android, 'build.gradle.kts'), ROOT)).toBeNull();
    expect(protectedPath(path.join(android, 'app', 'build.gradle.kts'), ROOT)).toBeNull();
    expect(protectedPath(path.join(android, 'buildSrc', 'build.gradle.kts'), ROOT)).toBeNull();
  });

  it('keeps the rest of src-tauri/gen protected', () => {
    const android = path.join(ROOT, 'src-tauri', 'gen', 'android');
    expect(protectedPath(path.join(android, 'gradle.properties'), ROOT)).toBe('src-tauri/gen/android/gradle.properties');
    expect(protectedPath(path.join(android, 'app', 'gradle.lockfile'), ROOT)).toBe('src-tauri/gen/android/app/gradle.lockfile');
    expect(protectedPath(path.join(android, 'app', 'build.gradle.kts.bak'), ROOT)).toBe('src-tauri/gen/android/app/build.gradle.kts.bak');
  });

  it('protects node_modules wherever it sits', () => {
    expect(protectedPath(path.join(ROOT, 'node_modules', 'x', 'i.js'), ROOT)).toBe('node_modules/x/i.js');
  });
});

describe('protectedPathInCommand', () => {
  it('blocks write verbs and redirections on protected paths', () => {
    expect(protectedPathInCommand('rm pnpm-lock.yaml', ROOT, ROOT)).toBe('pnpm-lock.yaml');
    expect(protectedPathInCommand('echo x > dist/a.js', ROOT, ROOT)).toBe('dist/a.js');
    expect(protectedPathInCommand('sed -i s/a/b/ dist/a.js', ROOT, ROOT)).toBe('dist/a.js');
    expect(protectedPathInCommand('git checkout pnpm-lock.yaml', ROOT, ROOT)).toBe('pnpm-lock.yaml');
  });

  it('still allows reading a protected file', () => {
    expect(protectedPathInCommand('cat pnpm-lock.yaml', ROOT, ROOT)).toBeNull();
  });

  it('ignores non-string commands', () => {
    expect(protectedPathInCommand(/** @type {any} */ (undefined), ROOT, ROOT)).toBeNull();
  });
});

describe('envFileInCommand', () => {
  it.each([
    [`cat ${ENV}`],
    [`cat ./${ENV}.local`],
    [`head -n 3 ${ENV}.sentry-build-plugin`],
    [`grep KEY ${ENV}`],
    [`cp ${ENV} /tmp/x`],
    [`Get-Content -Path ${ENV}`],
    [`cat "${ENV}"`],
    [`cat ${ENV} | head`],
    [`cat \\${ENV}`],
    [`type .\\${ENV}.production`],
  ])('blocks %s', (command) => {
    expect(envFileInCommand(command, ROOT, ROOT)).not.toBeNull();
  });

  it('blocks an absolute path inside the project', () => {
    expect(envFileInCommand(`type ${path.join(ROOT, `${ENV}.production`)}`, ROOT, ROOT)).toBe(
      `${ENV}.production`,
    );
  });

  it('resolves relative paths from the command directory', () => {
    const sub = path.join(ROOT, 'src');
    expect(envFileInCommand(`cat ../${ENV}`, sub, ROOT)).toBe(ENV);
  });

  it.each([
    [`cat ${ENV}.example`],
    [`cat ./${ENV}.example`],
    [`git check-ignore -v ${ENV}.example`],
    [`cat config${ENV}.js`],
    [`ls -a | grep -E '^\\${ENV}'`],
    ['pnpm run lint'],
    ['cat src/main.ts'],
  ])('allows %s', (command) => {
    expect(envFileInCommand(command, ROOT, ROOT)).toBeNull();
  });

  it('allows an env file outside the project', () => {
    const outside = path.join(ROOT, '..', 'other', ENV);
    expect(envFileInCommand(`cat ${outside}`, ROOT, ROOT)).toBeNull();
  });

  it('ignores non-string commands', () => {
    expect(envFileInCommand(/** @type {any} */ (undefined), ROOT, ROOT)).toBeNull();
  });
});

describe('guardCall (shared by the Claude Code, Codex and Vibe hooks)', () => {
  it('refuses a shell command that reads an env file, with a reason naming the file', () => {
    const reason = guardCall(ROOT, { tool_name: 'Bash', tool_input: { command: `cat ${ENV}` } }, ROOT);
    expect(reason).toContain(ENV);
    expect(reason).toContain('secrets');
  });

  it('accepts the lowercase tool names of the other agents', () => {
    expect(guardCall(ROOT, { tool_name: 'bash', tool_input: { command: `cat ${ENV}` } }, ROOT)).not.toBeNull();
  });

  it('refuses a shell command that writes a protected path', () => {
    const reason = guardCall(ROOT, { tool_name: 'Bash', tool_input: { command: 'rm pnpm-lock.yaml' } }, ROOT);
    expect(reason).toBe('BLOCKED: pnpm-lock.yaml should not be modified directly');
  });

  it('refuses a file edit on an env file but allows one on a source file', () => {
    const edit = (/** @type {string} */ file) => guardCall(ROOT, { tool_name: 'Write', tool_input: { file_path: file } }, ROOT);
    expect(edit(path.join(ROOT, `${ENV}.local`))).not.toBeNull();
    expect(edit(path.join(ROOT, 'src', 'main.ts'))).toBeNull();
  });

  it('allows harmless commands and env templates', () => {
    expect(guardCall(ROOT, { tool_name: 'Bash', tool_input: { command: 'pnpm run lint' } }, ROOT)).toBeNull();
    expect(guardCall(ROOT, { tool_name: 'Bash', tool_input: { command: `cat ${ENV}.example` } }, ROOT)).toBeNull();
  });
});
