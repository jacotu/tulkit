#!/usr/bin/env node
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { transform } from 'esbuild';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const TS_EXTENSIONS = new Set(['.ts', '.tsx']);
const EXPLICIT_ANY_REGEX = /\bany\b/;
const issues = [];

const toPosix = (value) => value.split(path.sep).join('/');

async function walk(dir, matcher, files = []) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
      await walk(fullPath, matcher, files);
      continue;
    }
    if (!entry.isFile()) continue;
    if (!matcher(fullPath)) continue;
    files.push(fullPath);
  }
  return files;
}

function report(file, reason) {
  issues.push(`- ${toPosix(path.relative(ROOT, file))}: ${reason}`);
}

async function run() {
  try {
    await fs.access(path.join(ROOT, 'tsconfig.json'));
  } catch {
    report(path.join(ROOT, 'tsconfig.json'), 'missing tsconfig.json');
  }

  const tsFiles = await walk(SRC_DIR, (filePath) => TS_EXTENSIONS.has(path.extname(filePath).toLowerCase()));
  for (const file of tsFiles) {
    const source = await fs.readFile(file, 'utf8');
    const loader = path.extname(file).toLowerCase() === '.tsx' ? 'tsx' : 'ts';

    try {
      await transform(source, {
        loader,
        format: 'esm',
        jsx: 'automatic',
        legalComments: 'none',
      });
    } catch (error) {
      const details = error?.errors?.[0]?.text || error?.message || 'syntax error';
      report(file, `cannot parse (${details})`);
      continue;
    }

    if (EXPLICIT_ANY_REGEX.test(source)) {
      report(file, 'explicit "any" found');
    }
  }

  const requiredDeclarationFiles = [
    path.join(SRC_DIR, 'app', 'lib', 'preset-storage.d.ts'),
    path.join(SRC_DIR, 'app', 'lib', 'archive-content.d.ts'),
  ];
  for (const declarationPath of requiredDeclarationFiles) {
    try {
      await fs.access(declarationPath);
    } catch {
      report(declarationPath, 'missing declaration file for JS utility module');
    }
  }

  if (issues.length > 0) {
    console.error('Typecheck failed:\n');
    for (const issue of issues) console.error(issue);
    process.exit(1);
  }

  console.log(`Typecheck passed (${tsFiles.length} TS/TSX files scanned).`);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
