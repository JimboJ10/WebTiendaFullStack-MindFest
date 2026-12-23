import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { clearStoredProfile, notifySessionChange, watchSession } from './session-sync.ts';

const account = { usuarioid: 12, rol: 'Admin' };

test('Limpia el perfil anterior y solo retira indicadores de compra y reseña al salir', t => {
  fixture(t,async () => account);
  const storage = globalThis.localStorage;
  storage.removeItem = key => { delete storage[key]; };
  const keys = ['token','authToken','identity','usuarioid','nombres','email','rol','carrito'];
  for (const key of [...keys,'resenaEmitida_42','compraRealizada','preferencia']) storage[key] = '1';
  clearStoredProfile(false);
  for (const key of keys) assert.equal(storage[key],undefined);
  assert.equal(storage.resenaEmitida_42,'1');
  assert.equal(storage.compraRealizada,'1');
  clearStoredProfile(true);
  assert.equal(storage.resenaEmitida_42,undefined);
  assert.equal(storage.compraRealizada,undefined);
  assert.equal(storage.preferencia,'1');
});

test('La limpieza tolera un navegador que deniega acceso al almacenamiento local', t => {
  fixture(t,async () => account);
  globalThis.localStorage.removeItem = () => { throw Error('Acceso denegado'); };
  assert.doesNotThrow(() => clearStoredProfile(true));
});

function fixture(t, read) {
  let user = account;
  let exits = 0;
  const events = [];
  const tab = new EventTarget();
  const page = Object.assign(new EventTarget(), {visibilityState:'visible'});
  const storage = {
    setItem(key, newValue) { events.push({key,newValue}); },
    removeItem(key) { events.push({key,newValue:null}); }
  };
  for (const [key,value] of Object.entries({window:tab,document:page,localStorage:storage})) {
    const prior = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(() => {
      if (prior) Object.defineProperty(globalThis,key,prior);
      else delete globalThis[key];
    });
  }
  watchSession(() => user, read, () => exits++);
  return {
    events, page, exits:() => exits, change:value => { user = value; },
    show:persisted => tab.dispatchEvent(Object.assign(new Event('pageshow'),{persisted})),
    send:fields => tab.dispatchEvent(Object.assign(new Event('storage'),fields))
  };
}

test('El aviso entre pestañas no incluye datos del usuario y se confirma con la API', async t => {
  let calls = 0;
  const f = fixture(t,async () => { calls++; return null; });
  notifySessionChange();
  assert.deepEqual(f.events, [
    {key:'mindfest:session-change',newValue:'1'}, {key:'mindfest:session-change',newValue:null}
  ]);
  f.events.forEach(f.send);
  f.show(true);
  await wait(90);
  assert.equal(calls,1);
  assert.equal(f.exits(),1);
});

test('Conserva la sesión si coincide o falla la conexión y detecta cambios al volver', async t => {
  let active = account;
  const f = fixture(t, async () => {
    if (!active) throw Error('sin conexión');
    return active;
  });
  for (const [profile, expected] of [[account,0],[null,0],[{...account,rol:'Compras'},1],
    [{...account,usuarioid:15},2],[{...account,requiresEnrollment:true},3]]) {
    active = profile;
    f.page.dispatchEvent(new Event('visibilitychange'));
    await wait(90);
    assert.equal(f.exits(),expected);
  }
});

test('Ignora otros eventos, páginas públicas y respuestas de una cuenta anterior', async t => {
  let calls = 0;
  let resolve;
  const f = fixture(t, () => { calls++; return new Promise(done => { resolve = done; }); });
  f.send({key:'carrito',newValue:'1'});
  f.show(false);
  await wait(90);
  assert.equal(calls,0);
  f.show(true);
  await wait(90);
  f.change({...account,usuarioid:23});
  resolve(null);
  await wait(0);
  assert.equal(f.exits(),0);
  f.change(null);
  f.show(true);
  await wait(90);
  assert.equal(calls,1);
});
