import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Ejecutar desde admin después del build de producción.
const source = 'node_modules/tinymce';
const output = join(process.argv[2] ?? 'dist/admin/browser', 'assets/tinymce');
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const version = json('package.json').dependencies.tinymce;
const locked = json('package-lock.json').packages[source];
assert.equal(locked.version, version);
assert.match(locked.integrity, /^sha512-/);
assert.equal(json(join(source, 'package.json')).version, version);

const files = dir => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name).slice(dir.length + 1)).sort();
const expected = files(source).filter(file => /\.min\.(js|css)$/.test(file) ||
  file === 'license.md' || file === 'notices.txt');
assert.ok(expected.includes('tinymce.min.js'));
assert.deepEqual(files(output), expected);
for (const file of expected) {
  assert.ok(readFileSync(join(source, file)).equals(readFileSync(join(output, file))), file);
}
console.log(`TinyMCE ${version} · ${expected.length} archivos verificados`);
