import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inventory} from './static-assets.mjs';
const read = path => readFileSync(new URL(path,import.meta.url),'utf8');

test('Los recursos distribuidos coinciden con el inventario revisado', () => {
  assert.deepEqual(inventory(),JSON.parse(read('static-assets.json')));
});

for (const app of ['admin','tienda']) {
  test(app+' selecciona el mismo origen para HTTP y Socket.IO según la compilación', () => {
    const {build} = JSON.parse(read('../'+app+'/angular.json')).projects[app].architect;
    assert.ok(build.configurations.production.fileReplacements.some(r =>
      r.replace === '../shared/api-origin.ts' && r.with === '../shared/api-origin.production.ts'));
    const origin = read('api-origin.production.ts').match(/apiOrigin\s*=\s*'([^']+)'/)[1];
    assert.equal(new URL(origin).protocol,'https:');
    const policy = read('../'+app+'/security.nginx.conf').match(/connect-src ([^;]+)/)[1].split(/\s+/);
    assert.ok(policy.includes(origin) && policy.includes(origin.replace('https:', 'wss:')));
    assert.match(read('../'+app+'/src/app/services/GLOBAL.ts'),/shared\/api-origin/);
    const socket = app === 'admin' ? 'services/websocket.service' : 'components/nav/nav.component';
    assert.match(read('../'+app+'/src/app/'+socket+'.ts'),/io\(GLOBAL\.origin,/);
  });
}
