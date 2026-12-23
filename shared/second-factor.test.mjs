import test from 'node:test';
import assert from 'node:assert/strict';
import * as factor from './second-factor.ts';

test('Solo se reinicia el acceso si la API marca el segundo paso como finalizado', () => {
  for (const status of [401,429]) {
    assert.equal(factor.mustRestartLogin({status,error:{restartLogin:true}}),true);
    assert.equal(factor.mustRestartLogin({status,error:{restartLogin:'false'}}),false);
    assert.equal(factor.mustRestartLogin({status}),false);
  }
  for (const status of [0,403,500]) {
    assert.equal(factor.mustRestartLogin({status,error:{restartLogin:true}}),false);
  }
});

function setup(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  const data = new Map();
  const storage = {
    getItem:key => data.get(key) ?? null,
    setItem:(key,value) => data.set(key,value),
    removeItem:key => data.delete(key)
  };
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:storage});
  factor.endSecondFactor();
  t.after(() => {
    factor.endSecondFactor();
    if (previous) Object.defineProperty(globalThis,'sessionStorage',previous);
    else delete globalThis.sessionStorage;
  });
  return data;
}

test('2FA elimina datos antiguos y la recarga conserva el plazo y los intentos', async t => {
  const data = setup(t);
  let now = 1000;
  t.mock.method(Date,'now',() => now);
  for (const k of ['temp_email','temp_password','loginTemporal']) data.set(k,'privado');
  factor.beginSecondFactor();
  assert.equal(factor.recordFailedCode(),1);
  assert.deepEqual([...data], [['mindfest:2fa','{"expires":301000,"attempts":1}']]);
  now += 240000;
  const reload = await import('./second-factor.ts?reload');
  assert.deepEqual(reload.pendingSecondFactor(),{expires:301000,attempts:1});
  now += 60000;
  assert.equal(reload.pendingSecondFactor(),null);
  assert.equal(data.size,0);
});

test('2FA limpia el estado al agotar los intentos y al terminar', t => {
  const data = setup(t);
  factor.beginSecondFactor();
  for (let i=1;i<=5;i++) assert.equal(factor.recordFailedCode(),i);
  assert.equal(factor.pendingSecondFactor(),null);
  assert.equal(data.size,0);
  factor.beginSecondFactor();
  factor.endSecondFactor();
  assert.equal(factor.pendingSecondFactor(),null);
});

test('2FA descarta estados dañados, vencidos o con plazos fuera de rango', t => {
  const data = setup(t);
  for (const value of ['{','{}',JSON.stringify({expires:Date.now()+500000,attempts:0}),
      JSON.stringify({expires:Date.now()+10000,attempts:-1})]) {
    data.set('mindfest:2fa',value);
    assert.equal(factor.pendingSecondFactor(),null);
    assert.equal(data.size,0);
  }
});

test('2FA funciona en memoria si el navegador bloquea el almacenamiento', t => {
  setup(t);
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,get(){throw Error('bloqueado');}});
  factor.beginSecondFactor();
  assert.equal(factor.recordFailedCode(),1);
  assert.equal(factor.pendingSecondFactor().attempts,1);
  factor.endSecondFactor();
  assert.equal(factor.pendingSecondFactor(),null);
});
