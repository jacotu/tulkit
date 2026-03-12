import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { build } from 'esbuild';

/**
 * Loads a TypeScript module in Node tests by transpiling it to ESM via esbuild.
 * This is used only in tests where runtime has no TS loader.
 */
export async function loadTsModule(relativePathFromRepoRoot) {
  const absPath = path.resolve(process.cwd(), relativePathFromRepoRoot);
  await readFile(absPath, 'utf8');
  const result = await build({
    entryPoints: [absPath],
    bundle: true,
    write: false,
    format: 'esm',
    target: 'es2020',
    platform: 'browser',
    sourcemap: 'inline',
    logLevel: 'silent',
  });
  const code = result.outputFiles[0]?.text ?? '';

  // Add a sourceURL so stack traces point to the original module path.
  const moduleUrl = `data:text/javascript;charset=utf-8,${encodeURIComponent(`${code}\n//# sourceURL=${pathToFileURL(absPath).href}`)}`;
  return import(moduleUrl);
}
