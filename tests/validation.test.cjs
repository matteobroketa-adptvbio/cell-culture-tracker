const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Shared with the Rust contract test in src-tauri/src/commands.rs.
const { cases } = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'command-validation.json'), 'utf8'),
);

// Load the real browser API (and its relative imports) without a desktop runtime.
function load(entry) {
  const values = new Map();
  const localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
  const cache = new Map();
  function require_(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} };
    cache.set(filename, module);
    const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
      fileName: filename,
    }).outputText;
    vm.runInNewContext(source, {
      module, exports: module.exports, window: {}, localStorage, TextEncoder,
      setTimeout, console, crypto: { randomUUID: () => 'id' },
      require: specifier => require_(path.resolve(path.dirname(filename), specifier + '.ts')),
    }, { filename });
    return module.exports;
  }
  return require_(path.resolve(__dirname, '..', 'src', 'lib', entry));
}

const { validateCommandArgs, validatedCommands } = load('validation.ts');
const { createMockInvoke } = load('api.ts');

test('every validated command has an accepted and a rejected case', () => {
  for (const command of validatedCommands) {
    assert.ok(cases.some(c => c.command === command && c.error === null), `no valid case for ${command}`);
    assert.ok(cases.some(c => c.command === command && c.error !== null), `no invalid case for ${command}`);
  }
});

for (const { command, args, error } of cases) {
  const label = `${command} ${JSON.stringify(args).slice(0, 80)}`;
  if (error === null) {
    test(`accepts ${label}`, () => {
      validateCommandArgs(command, args);
    });
  } else {
    test(`browser mode rejects ${label}`, async () => {
      // Through the real mock invoke, so this also proves the mock validates.
      const invoke = createMockInvoke();
      await assert.rejects(invoke(command, args), err => {
        assert.equal(err.message, error);
        return true;
      });
    });
  }
}
