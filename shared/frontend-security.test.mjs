import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { escapeHtml, protectToasts } from './frontend-security.ts';

test('Codifica texto y comillas sin perder acentos ni valores numéricos', () => {
  assert.equal(escapeHtml(`"Á & <b>'`), '&quot;Á &amp; &lt;b&gt;&#39;');
  assert.equal(escapeHtml(0), '0');
  assert.equal(escapeHtml(null), '');
});

test('Los avisos conservan los controles y codifican título y mensaje una vez', () => {
  const toast = { show(options) { return options; } };
  protectToasts(toast);
  const options = { title: 'A & B', message: '<b>Texto</b>', buttons: [] };
  const result = toast.show(options);
  assert.equal(result.title, 'A &amp; B');
  assert.equal(result.message, '&lt;b&gt;Texto&lt;/b&gt;');
  assert.equal(result.buttons, options.buttons);
  assert.equal(options.message, '<b>Texto</b>');
});

for (const app of ['admin', 'tienda']) {
  test(`Los controles de ${app} utilizan los atributos de Bootstrap 5`, () => {
    const root = new URL(`../${app}/src/app/`, import.meta.url);
    for (const file of readdirSync(root, { recursive: true }).filter(name => name.endsWith('.html'))) {
      const html = readFileSync(new URL(file.replaceAll('\\', '/'), root), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
      assert.doesNotMatch(html, /\bdata-(toggle|target|dismiss|parent|placement)\]?=/, file);
      for (const [tag] of html.matchAll(/<[^>]*data-bs-toggle="collapse"[^>]*>/g)) {
        assert.match(tag, /data-bs-target\]?=/, file);
      }
    }
  });

  test(`Están presentes los scripts y estilos locales de ${app}`, () => {
    const index = new URL(`../${app}/src/index.html`, import.meta.url);
    const html = readFileSync(index, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const assets = [...html.matchAll(/(?:src|href)=["'](assets\/[^"']+\.(?:js|css))["']/g)];
    assert.ok(assets.length);
    for (const [, path] of assets) {
      if (path === 'assets/bootstrap/bootstrap.bundle.min.js') {
        const options = JSON.parse(readFileSync(new URL('../angular.json', index))).projects[app].architect.build.options;
        assert.ok(options.assets.some(asset => asset.input === 'node_modules/bootstrap/dist/js' &&
          asset.output === 'assets/bootstrap' && asset.glob === 'bootstrap.bundle.min.js'));
        continue;
      }
      assert.ok(readFileSync(new URL(path, index)).length, path);
    }
  });

  test(`Cabeceras de desarrollo y producción de ${app}`, () => {
    const read = name => readFileSync(new URL(`../${app}/${name}`, import.meta.url), 'utf8');
    const { headers } = JSON.parse(read('angular.json')).projects[app].architect.serve.options;
    const nginx = read('security.nginx.conf');
    assert.equal(headers['X-Frame-Options'], 'DENY');
    assert.equal(headers['X-Content-Type-Options'], 'nosniff');
    for (const policy of [headers['Content-Security-Policy'], nginx]) {
      assert.match(policy, /frame-ancestors 'none'/);
      assert.match(policy, /object-src 'none'/);
      assert.match(policy, /script-src-attr 'none'/);
      const scripts = policy.match(/script-src ([^;]+)/)[1];
      assert.doesNotMatch(scripts, /unsafe-inline|unsafe-eval/);
      assert.equal(scripts.includes('paypal.com'), app === 'tienda');
    }
  });
}
