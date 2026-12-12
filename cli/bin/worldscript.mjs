#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distEntry = path.resolve(__dirname, '..', 'dist', 'index.js');

if (!fs.existsSync(distEntry)) {
  console.error('WorldScript CLI is not built yet. Run `npm run build` at the repository root first.');
  process.exit(1);
}

await import(pathToFileURL(distEntry).href);
