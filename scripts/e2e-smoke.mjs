#!/usr/bin/env node
import path from 'node:path';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const ROOT = process.cwd();
const HOST = '127.0.0.1';
const PORT = Number(process.env.E2E_PORT || 4174);
const BASE_URL = `http://${HOST}:${PORT}`;

async function runCommand(command, args) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve(undefined);
      else reject(new Error(`${command} ${args.join(' ')} exited with code ${code}`));
    });
  });
}

async function waitForServer(url, timeoutMs = 20_000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // retry
    }
    await delay(250);
  }
  throw new Error(`Preview server did not start within ${timeoutMs}ms`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function runSmokeChecks() {
  const rootResponse = await fetch(`${BASE_URL}/`);
  assert(rootResponse.ok, `GET / failed (${rootResponse.status})`);
  const rootHtml = await rootResponse.text();
  assert(rootHtml.includes('id="root"'), 'Root container missing in / response');

  const archiveResponse = await fetch(`${BASE_URL}/archive`);
  assert(archiveResponse.ok, `GET /archive failed (${archiveResponse.status})`);

  const ideasResponse = await fetch(`${BASE_URL}/ideas`);
  assert(ideasResponse.ok, `GET /ideas failed (${ideasResponse.status})`);

  const assetMatches = [...rootHtml.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)];
  assert(assetMatches.length > 0, 'No bundled assets found in / HTML');
  for (const match of assetMatches.slice(0, 3)) {
    const assetPath = match[1];
    const assetResponse = await fetch(`${BASE_URL}${assetPath}`);
    assert(assetResponse.ok, `Asset request failed: ${assetPath} (${assetResponse.status})`);
  }
}

async function main() {
  if (!existsSync(path.join(ROOT, 'dist', 'index.html'))) {
    await runCommand('npm', ['run', 'build']);
  }

  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!existsSync(viteBin)) {
    throw new Error('vite binary not found in node_modules');
  }

  const preview = spawn('node', [viteBin, 'preview', '--host', HOST, '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    stdio: 'pipe',
  });

  let stderr = '';
  preview.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  try {
    await waitForServer(`${BASE_URL}/`);
    await runSmokeChecks();
    console.log('E2E smoke passed.');
  } finally {
    preview.kill('SIGTERM');
    await delay(300);
    if (!preview.killed) preview.kill('SIGKILL');
  }

  if (stderr.trim().length > 0) {
    const nonInfoLines = stderr
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .filter((line) => !line.includes('Network:') && !line.includes('Local:'));
    if (nonInfoLines.length > 0) {
      console.warn(nonInfoLines.join('\n'));
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
