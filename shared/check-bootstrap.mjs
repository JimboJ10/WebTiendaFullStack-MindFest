import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Desde admin o tienda, después de compilar Angular.
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const output = process.argv[2] ?? join('dist', pkg.name, 'browser');
const dependency = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages['node_modules/bootstrap'];
assert.equal(dependency.version, pkg.dependencies.bootstrap);
assert.match(dependency.version, /^5\.\d+\.\d+$/);
assert.match(dependency.integrity, /^sha512-/);
const bundle = 'assets/bootstrap/bootstrap.bundle.min.js';
const html = readFileSync(join(output, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]*bootstrap[^"]*)"/g)];
assert.deepEqual(scripts.map(match => match[1]), [bundle]);
assert.ok(html.indexOf(bundle) < html.indexOf('assets/js/theme.min.js'));
assert.ok(!existsSync(join(output, 'assets/vendor/bootstrap/dist/js/bootstrap.bundle.min.js')));
const built = readFileSync(join(output, bundle));
assert.ok(built.equals(readFileSync('node_modules/bootstrap/dist/js/bootstrap.bundle.min.js')));
assert.ok(built.includes('Bootstrap v' + dependency.version));
console.log(pkg.name, 'Bootstrap', dependency.version, 'verificado');
