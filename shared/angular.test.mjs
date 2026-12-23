import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const app of ['admin', 'tienda']) {
  test(`${app} inicializa las traducciones que usa la paginación de ng-bootstrap`, () => {
    const file = new URL(`../${app}/angular.json`, import.meta.url);
    const { build } = JSON.parse(readFileSync(file, 'utf8')).projects[app].architect;
    assert.ok(build.options.polyfills.includes('@angular/localize/init'));
  });
}
