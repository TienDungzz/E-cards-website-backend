import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderRuntimeInventory } from './lib/runtime-inventory.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = new URL('../docs/backend/runtime-inventory.md', import.meta.url);
try {
  if (process.argv.slice(2).some(arg => arg !== '--check')) throw new Error('Only --check is supported.');
  const expected = renderRuntimeInventory(root);
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== expected) throw new Error('Runtime inventory is stale; run npm run docs:runtime.');
    console.log('Verified runtime routes, migrations, npm scripts and canonical API coverage.');
  } else {
    fs.writeFileSync(target, expected);
    console.log('Generated docs/backend/runtime-inventory.md from this checkout.');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Runtime inventory failed.');
  process.exitCode = 1;
}
