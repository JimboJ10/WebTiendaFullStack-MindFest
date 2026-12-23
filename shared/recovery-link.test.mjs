import test from 'node:test';
import assert from 'node:assert/strict';
import { clearRecoveryLink, prepareRecoveryLink, recoveryToken } from './recovery-link.ts';

function browser(path) {
  const location = new URL(path,'https://example.test');
  const state = {navigationId:3};
  const history = {state, replaceState(previous, title, url) {
    assert.equal(previous,state);
    location.href = url;
  }};
  return {location,history};
}

test('La recuperación admite ambos formatos, permite recargar y limpia la dirección al terminar', () => {
  for (const suffix of ['?lang=es&token=ejemplo','#token=ejemplo']) {
    const page = browser('/restablecer-password'+suffix);
    prepareRecoveryLink(page);
    prepareRecoveryLink(page);
    assert.equal(page.location.searchParams.has('token'),false);
    assert.equal(recoveryToken(page.location.hash.slice(1)),'ejemplo');
    clearRecoveryLink(page);
    assert.equal(page.location.hash,'');
    assert.equal(page.location.href.includes('ejemplo'),false);
    if (suffix.includes('lang')) assert.equal(page.location.searchParams.get('lang'),'es');
  }
});

test('La recuperación rechaza enlaces ambiguos o sin código', () => {
  for (const suffix of ['?token=a&token=b','?token=a#token=b','#token=a&token=b','#token=','']) {
    const page = browser('/restablecer-password'+suffix);
    prepareRecoveryLink(page);
    assert.equal(recoveryToken(page.location.hash.slice(1)),'');
  }
});

test('El manejo del enlace de recuperación no modifica otras rutas', () => {
  const page = browser('/productos?token=otro#detalle');
  const before = page.location.href;
  prepareRecoveryLink(page);
  clearRecoveryLink(page);
  assert.equal(page.location.href,before);
});
