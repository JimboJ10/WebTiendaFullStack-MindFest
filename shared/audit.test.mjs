import test from 'node:test';
import assert from 'node:assert/strict';
import { introduced, summarize } from './audit.mjs';

test('Distingue avisos nuevos, agravados y existentes aunque el total no cambie', () => {
  const before = new Map([['a', 'high'], ['b', 'critical'], ['c', 'high']]);
  const after = new Map([['a', 'critical'], ['b', 'critical'], ['d', 'high']]);
  assert.deepEqual(introduced(after, before), [['a', 'critical'], ['d', 'high']]);
  assert.deepEqual(introduced(before, before), []);
});

test('No duplica avisos indirectos ni confunde fallos de npm con cero alertas', () => {
  const via = { name: 'lib', severity: 'high', source: 123 };
  const report = {
    auditReportVersion: 2,
    metadata: { vulnerabilities: { total: 2, high: 2, critical: 0 } },
    vulnerabilities: { lib: { via: [via, via] }, app: { via: ['lib'] } }
  };
  assert.deepEqual([...summarize(report).alerts], [['lib 123', 'high']]);
  assert.throws(() => summarize({ error: {} }));
  assert.throws(() => summarize({ ...report, vulnerabilities: {} }));
});
