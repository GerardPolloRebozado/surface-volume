import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function webCatalog(name) {
  const source = readFileSync(path.join(ROOT, `packages/web/src/i18n/${name}.ts`), 'utf8');
  return new Map(
    [...source.matchAll(/^  '([^']+)': (['"])(.*)\2,?$/gm)].map((match) => [
      match[1],
      match[3].replace(/\\'/g, "'"),
    ]),
  );
}

function mobileCatalog(name) {
  const file = path.join(
    ROOT,
    `packages/frontend-kmp/shared/src/commonMain/kotlin/org/surfacevolume/surface/i18n/${name}Strings.kt`,
  );
  return new Map(
    [...readFileSync(file, 'utf8').matchAll(/^    S\.([A-Za-z0-9_]+) to "(.*)",$/gm)].map(
      (match) => [match[1], match[2]],
    ),
  );
}

const placeholders = (text) =>
  [...new Set([...text.matchAll(/\{\{[^}]+\}\}|\{[a-zA-Z0-9_]+\}|\{\d+\}/g)].map((m) => m[0]))].sort().join('|');

function check(label, catalogs, referenceKey) {
  const reference = catalogs.get(referenceKey);
  const errors = [];
  for (const [locale, catalog] of catalogs) {
    const refKeys = [...reference.keys()].sort();
    const keys = [...catalog.keys()].sort();
    if (refKeys.join('\n') !== keys.join('\n')) {
      errors.push(`${label} ${locale}: key set differs from en`);
    }
    for (const [key, value] of catalog) {
      if (!value.trim()) errors.push(`${label} ${locale}.${key}: empty`);
      const expected = placeholders(reference.get(key) ?? '');
      const actual = placeholders(value);
      if (expected !== actual) {
        errors.push(`${label} ${locale}.${key}: placeholders ${actual} != ${expected}`);
      }
    }
  }
  return { label, count: reference.size, locales: [...catalogs.keys()], errors };
}

const results = [
  check('web', new Map(['en', 'fr', 'ca', 'es'].map((code) => [code, webCatalog(code)])), 'en'),
  check('mobile', new Map(['En', 'Fr', 'Ca', 'Es'].map((code) => [code, mobileCatalog(code)])), 'En'),
];

let failed = false;
for (const result of results) {
  console.log(`${result.label}: ${result.count} keys × ${result.locales.join(', ')}`);
  if (result.errors.length) {
    failed = true;
    for (const error of result.errors.slice(0, 30)) console.error('  ' + error);
    if (result.errors.length > 30) console.error(`  ... ${result.errors.length - 30} more`);
  }
}
if (failed) process.exit(1);
console.log('all catalogs complete and placeholder-safe');
