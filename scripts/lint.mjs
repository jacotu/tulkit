#!/usr/bin/env node
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { transform } from 'esbuild';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const TS_EXTENSIONS = new Set(['.ts', '.tsx']);
const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.css',
  '.scss',
  '.html',
  '.md',
  '.json',
  '.yml',
  '.yaml',
  '.txt',
  '.svg',
]);
const CYRILLIC_REGEX = /[\u0400-\u04FF\u0500-\u052F]/;
const EXPLICIT_ANY_REGEX = /\bany\b/;
const DIV_OR_SPAN_TAG_REGEX = /<(div|span)\b([\s\S]*?)>/g;
const ROLE_APPLICATION_REGEX = /\brole\s*=\s*["']application["']/;
const IMAGE_TAG_REGEX = /<img\b[\s\S]*?>/g;
const issues = [];
const LAZY_IMAGE_REQUIRED_FILES = new Set([
  path.join(SRC_DIR, 'app', 'App.tsx'),
  path.join(SRC_DIR, 'app', 'components', 'ArchivePage.tsx'),
  path.join(SRC_DIR, 'app', 'components', 'IdeasPage.tsx'),
]);

const toPosix = (value) => value.split(path.sep).join('/');

async function walk(dir, matcher, files = []) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        entry.name === 'node_modules' ||
        entry.name === 'dist' ||
        entry.name === '.git'
      ) {
        continue;
      }
      await walk(fullPath, matcher, files);
      continue;
    }

    if (!entry.isFile()) continue;
    if (!matcher(fullPath)) continue;
    files.push(fullPath);
  }

  return files;
}

function formatIssue({ file, reason }) {
  return `- ${toPosix(path.relative(ROOT, file))}: ${reason}`;
}

async function run() {
  try {
    await fs.access(path.join(ROOT, 'tsconfig.json'));
  } catch {
    issues.push({
      file: path.join(ROOT, 'tsconfig.json'),
      reason: 'missing tsconfig.json; keep a strict TypeScript project baseline',
    });
  }

  const tsFiles = await walk(SRC_DIR, (filePath) => {
    const extension = path.extname(filePath).toLowerCase();
    return TS_EXTENSIONS.has(extension);
  });
  const textFiles = await walk(SRC_DIR, (filePath) => {
    const extension = path.extname(filePath).toLowerCase();
    return TEXT_EXTENSIONS.has(extension);
  });

  for (const file of tsFiles) {
    const source = await fs.readFile(file, 'utf8');
    const extension = path.extname(file);
    const loader = extension === '.tsx' ? 'tsx' : 'ts';

    try {
      await transform(source, {
        loader,
        format: 'esm',
        jsx: 'automatic',
        legalComments: 'none',
      });
    } catch (error) {
      const details = error?.errors?.[0]?.text || error?.message || 'syntax error';
      issues.push({ file, reason: `cannot parse (${details})` });
      continue;
    }

    const isComponent = toPosix(file).includes('/src/app/components/');
    if (isComponent && /localStorage\.(getItem|setItem)\(/.test(source)) {
      issues.push({
        file,
        reason: 'direct localStorage usage in component; use /src/app/lib/preset-storage.js helper',
      });
    }

    if (EXPLICIT_ANY_REGEX.test(source)) {
      issues.push({
        file,
        reason: 'explicit "any" found; use specific types or Record<string, unknown>',
      });
    }

    if (ROLE_APPLICATION_REGEX.test(source)) {
      issues.push({
        file,
        reason: 'avoid role="application" unless absolutely necessary for assistive technology behavior',
      });
    }

    const interactiveDivSpanMatches = source.matchAll(DIV_OR_SPAN_TAG_REGEX);
    for (const match of interactiveDivSpanMatches) {
      const attributes = match[2] ?? '';
      if (!/\bonClick\s*=/.test(attributes)) continue;
      const hasKeyboardHandler = /\bonKeyDown\s*=/.test(attributes) || /\bonKeyUp\s*=/.test(attributes);
      const hasButtonRole = /\brole\s*=/.test(attributes) && /\bbutton\b/.test(attributes);
      const hasTabIndex = /\btabIndex\s*=/.test(attributes);
      if (!hasKeyboardHandler && !(hasButtonRole && hasTabIndex)) {
        issues.push({
          file,
          reason: 'div/span with onClick is missing keyboard support (onKeyDown or role="button"+tabIndex)',
        });
        break;
      }
    }

    if (LAZY_IMAGE_REQUIRED_FILES.has(file)) {
      const imgTags = source.match(IMAGE_TAG_REGEX) ?? [];
      for (const tag of imgTags) {
        if (!/\bloading\s*=/.test(tag)) {
          issues.push({
            file,
            reason: 'img in top-level content view is missing loading=... (use lazy/eager intentionally)',
          });
          break;
        }
      }
    }
  }

  const englishGuardFiles = new Set(textFiles);
  englishGuardFiles.add(path.join(ROOT, 'README.md'));
  englishGuardFiles.add(path.join(ROOT, 'index.html'));

  const publicDir = path.join(ROOT, 'public');
  try {
    const publicTextFiles = await walk(publicDir, (filePath) => {
      const extension = path.extname(filePath).toLowerCase();
      return TEXT_EXTENSIONS.has(extension);
    });
    for (const file of publicTextFiles) englishGuardFiles.add(file);
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      issues.push({
        file: publicDir,
        reason: `cannot read public directory for language check (${error?.message || 'unknown error'})`,
      });
    }
  }

  for (const file of englishGuardFiles) {
    try {
      const source = await fs.readFile(file, 'utf8');
      if (CYRILLIC_REGEX.test(source)) {
        issues.push({
          file,
          reason: 'contains Cyrillic text; keep code and UI copy English-only',
        });
      }
    } catch (error) {
      issues.push({
        file,
        reason: `cannot read for language check (${error?.message || 'unknown error'})`,
      });
    }
  }

  if (issues.length > 0) {
    console.error('Lint failed:\n');
    for (const issue of issues) {
      console.error(formatIssue(issue));
    }
    process.exit(1);
  }

  console.log(
    `Lint passed (${tsFiles.length} TS/TSX files checked, ${englishGuardFiles.size} text files language-checked).`,
  );
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
