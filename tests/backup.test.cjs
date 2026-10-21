const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Run the actual browser API without a desktop runtime or a database fixture.
function harness() {
  const values = new Map();
  const localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
  const cache = new Map();
  function load(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} };
    cache.set(filename, module);
    const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
      fileName: filename,
    }).outputText;
    vm.runInNewContext(source, {
      module, exports: module.exports, window: {}, localStorage,
      setTimeout, console, crypto: { randomUUID: () => 'audit-event' },
      require: specifier => {
        assert.ok(specifier.startsWith('.'), 'Unexpected runtime dependency: ' + specifier);
        return load(path.resolve(path.dirname(filename), specifier + '.ts'));
      },
    }, { filename });
    return module.exports;
  }
  return { api: load(path.resolve(__dirname, '../src/lib/api.ts')), values, localStorage };
}

const collectionNames = ['incubators', 'cellLines', 'flasks', 'plates', 'measurements', 'passages', 'plateWells', 'auditEvents'];
function backup(overrides = {}) {
  return { version: '1', exportedAt: '2026-10-21T12:00:00Z',
    ...Object.fromEntries(collectionNames.map(key => [key, []])), ...overrides };
}

test('malformed backups never partially replace existing browser data', async () => {
  const { api, values, localStorage } = harness();
  localStorage.setItem('incubators', JSON.stringify([{ id: 'old', name: 'Existing incubator' }]));
  localStorage.setItem('cellLines', JSON.stringify([{ id: 'old-line', name: 'Existing line' }]));
  const before = JSON.stringify([...values]);
  for (const payload of [
    null, {}, [], backup({ version: '99' }), backup({ exportedAt: null }),
    backup({ flasks: {} }), backup({ auditEvents: [null] }),
    backup({ plateWells: [[]] }), backup({ plates: [{ name: 'No ID' }] }),
    backup({ plates: [{ id: 'plate', name: 42 }] }),
    backup({ auditEvents: [
      { id: 'bad', timestamp: { toString: null } },
      { id: 'good', timestamp: '2026-10-21T00:00:00Z' },
    ] }),
    backup({ auditEvents: [{ id: 'missing-timestamp' }] }),
    ...collectionNames.map(key => { const p = backup(); delete p[key]; return p; }),
  ]) {
    await assert.rejects(api.importBackup(payload));
    assert.equal(JSON.stringify([...values]), before);
  }
});

test('browser restore honors replaceExisting=false without deleting data', async () => {
  const { api, values, localStorage } = harness();
  localStorage.setItem('incubators', '[{"id":"old"}]');
  const before = JSON.stringify([...values]);
  await assert.rejects(api.importBackup(backup(), false), /Merge restore is not supported/);
  assert.equal(JSON.stringify([...values]), before);
});

test('exported backups restore valid collections and append an audit event', async () => {
  const source = harness();
  source.localStorage.setItem('incubators', '[{"id":"incubator","name":"Lab","temperature":37}]');
  source.localStorage.setItem('flasks', '[{"id":"flask","flaskName":"  Flask A  ","flaskType":"T25"}]');
  source.localStorage.setItem('plates', '[{"id":"plate","name":"Plate A","format":24}]');
  const payload = await source.api.exportBackup();
  const destination = harness();
  await destination.api.importBackup(payload);
  const restored = await destination.api.exportBackup();
  for (const key of collectionNames.filter(key => key !== 'auditEvents')) {
    assert.equal(JSON.stringify(restored[key]), JSON.stringify(payload[key]));
  }
  assert.equal(restored.auditEvents.length, 1);
  assert.equal(restored.auditEvents[0].action, 'import');
});

test('non-array saved collections do not crash browser startup', async () => {
  const { api, localStorage } = harness();
  for (const value of ['null', '{}', '"corrupt"', 'false', 'invalid json']) {
    for (const key of collectionNames) localStorage.setItem(key, value);
    const result = await api.exportBackup();
    for (const key of collectionNames) assert.equal(result[key].length, 0);
  }
});
