const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
function storage(entries = {}) {
  const values = new Map(Object.entries(entries));
  return {
    values,
    get length() {
      return values.size;
    },
    key: (i) => [...values.keys()][i] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
}
function loadRuntime(store, native, denied = false) {
  const module = { exports: {} };
  const source = ts.transpileModule(
    fs.readFileSync(path.join(root, "src/lib/storage-runtime.ts"), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
      },
    },
  ).outputText;
  const context = {
    module,
    exports: module.exports,
    localStorage: store,
    window: native ? { __TAURI_INTERNALS__: { invoke: native } } : {},
    console,
  };
  vm.createContext(context);
  if (denied)
    vm.runInContext(
      'Object.defineProperty(globalThis, "localStorage", { get() { throw new Error("Storage access denied by fixture"); } });',
      context,
    );
  vm.runInContext(source, context);
  return module.exports;
}
const keys = [
  "incubators",
  "cellLines",
  "flasks",
  "plates",
  "measurements",
  "passages",
  "plateWells",
  "auditEvents",
];
const choiceKey = "cellCulture.desktopStorageChoice.v1";
const snapshotPrefix = "cellCulture.desktopRecovery.v1.";
function backup(records = {}) {
  return {
    version: "1",
    exportedAt: "2026-10-21",
    ...Object.fromEntries(keys.map((key) => [key, []])),
    ...records,
  };
}
const incubator = {
  id: "inc",
  name: "Lab",
  temperature: 37,
  createdAt: "2026-10-21",
};
function fixture(
  entries = {
    incubators: JSON.stringify([incubator]),
    themePreference: "dark",
  },
  existing = backup(),
) {
  const store = storage(entries),
    calls = [];
  let current = existing;
  const native = async (command, args) => {
    calls.push(command);
    if (command === "export_backup") return structuredClone(current);
    if (command === "migrate_legacy_backup") {
      if (keys.some((key) => current[key].length))
        throw Error("Desktop database contains records");
      current = structuredClone(args.payload);
      return;
    }
    if (command === "get_incubators") return current.incubators;
    throw Error("Unexpected command: " + command);
  };
  const runtime = loadRuntime(store, native);
  return {
    store,
    calls,
    native,
    runtime,
    coordinator: runtime.storageCoordinator,
    get current() {
      return current;
    },
    set current(value) {
      current = value;
    },
  };
}

test("Tauri 2 bridge never silently reads browser data before storage selection", async () => {
  const f = fixture();
  const invoke = f.runtime.invokeForStorage(async () => {
    throw Error("mock must not run");
  });
  await assert.rejects(invoke("get_incubators"), /Choose desktop storage/);
  const review = await f.coordinator.initialize();
  assert.equal(review.mode, "review");
  assert.equal(review.canMigrate, true);
  assert.deepEqual(f.calls, ["export_backup"]);
});

test("verified migration preserves every original localStorage byte and a recovery snapshot", async () => {
  const f = fixture({
    incubators: "  [ " + JSON.stringify(incubator) + " ]  ",
    customPreference: 'not JSON\n"raw"',
  });
  const before = [...f.store.values];
  await f.coordinator.initialize();
  assert.equal((await f.coordinator.migrate()).mode, "native");
  for (const [key, value] of before) assert.equal(f.store.getItem(key), value);
  const snapshots = [...f.store.values].filter(([key]) =>
    key.startsWith(snapshotPrefix),
  );
  assert.equal(snapshots.length, 1);
  assert.deepEqual(
    JSON.parse(snapshots[0][1]).entries,
    Object.fromEntries(before),
  );
  assert.equal(JSON.parse(f.store.getItem(choiceKey)).mode, "native");
  assert.deepEqual(
    await f.runtime.invokeForStorage(() => assert.fail("mock fallback"))(
      "get_incubators",
    ),
    [incubator],
  );
});

test("populated native database requires explicit choice and is never migrated over", async () => {
  const f = fixture(
    undefined,
    backup({ incubators: [{ ...incubator, id: "native" }] }),
  );
  const review = await f.coordinator.initialize();
  assert.equal(review.canMigrate, false);
  assert.equal(review.nativeCount, 1);
  await assert.rejects(f.coordinator.migrate(), /empty native database/);
  assert.ok(!f.calls.includes("migrate_legacy_backup"));
  assert.equal(f.coordinator.useNative().mode, "native");
  assert.equal(f.current.incubators[0].id, "native");
  assert.ok(f.store.getItem("incubators"));
});

test("existing native records with no legacy records open directly", async () => {
  const f = fixture({}, backup({ incubators: [incubator] }));
  assert.equal((await f.coordinator.initialize()).mode, "native");
  assert.ok(!f.calls.includes("migrate_legacy_backup"));
});

test("corrupt legacy collections are preserved for download and never migrated", async () => {
  for (const value of [
    "bad JSON",
    "null",
    "{}",
    "[null]",
    '[{"id":"duplicate"},{"id":"duplicate"}]',
  ]) {
    const f = fixture({ incubators: value });
    const review = await f.coordinator.initialize();
    assert.equal(review.mode, "review");
    assert.equal(review.canMigrate, false);
    assert.equal(JSON.parse(review.snapshot).entries.incubators, value);
    assert.equal(f.store.getItem("incubators"), value);
  }
});

test("legacy fallback is sticky across restarts even when native storage fails", async () => {
  const f = fixture();
  await f.coordinator.initialize();
  f.coordinator.useLegacy();
  const runtime = loadRuntime(f.store, async () => {
    throw Error("offline");
  });
  assert.equal((await runtime.storageCoordinator.initialize()).mode, "legacy");
  assert.equal(
    await runtime.invokeForStorage(async () => "legacy")("get_incubators"),
    "legacy",
  );
});

test("snapshot failure prevents all native migration writes", async () => {
  const f = fixture();
  await f.coordinator.initialize();
  f.store.setItem = () => {
    throw Error("Quota exceeded");
  };
  await assert.rejects(f.coordinator.migrate(), /Quota exceeded/);
  assert.ok(!f.calls.includes("migrate_legacy_backup"));
  assert.equal(f.store.getItem(choiceKey), null);
});

test("native data arriving after inspection is not overwritten and no completion is marked", async () => {
  const f = fixture();
  await f.coordinator.initialize();
  f.current = backup({ incubators: [{ ...incubator, id: "other-window" }] });
  await assert.rejects(f.coordinator.migrate(), /contains records/);
  assert.equal(f.current.incubators[0].id, "other-window");
  assert.equal(f.store.getItem(choiceKey), null);
});

test("readback value mismatch cannot mark migration complete", async () => {
  const f = fixture();
  let exports = 0;
  const coordinator = new f.runtime.StorageCoordinator(
    f.store,
    async (command, args) => {
      const result = await f.native(command, args);
      if (command === "export_backup" && ++exports > 1)
        result.incubators[0].temperature = 39;
      return result;
    },
  );
  await coordinator.initialize();
  await assert.rejects(coordinator.migrate(), /readback did not match/);
  assert.equal(f.store.getItem(choiceKey), null);
  assert.equal(coordinator.mode, "review");
});

test("legacy writes during migration prevent completion and preserve both copies", async () => {
  const f = fixture();
  const coordinator = new f.runtime.StorageCoordinator(
    f.store,
    async (command, args) => {
      const result = await f.native(command, args);
      if (command === "migrate_legacy_backup")
        f.store.setItem("incubators", "[]");
      return result;
    },
  );
  await coordinator.initialize();
  await assert.rejects(coordinator.migrate(), /changed during migration/);
  assert.equal(f.store.getItem(choiceKey), null);
  assert.equal(f.current.incubators.length, 1);
});

test("native completion marker does not hide later legacy edits", async () => {
  const f = fixture();
  await f.coordinator.initialize();
  await f.coordinator.migrate();
  f.store.setItem(
    "incubators",
    JSON.stringify([{ ...incubator, name: "Edited by older app" }]),
  );
  const restarted = loadRuntime(f.store, f.native).storageCoordinator;
  assert.equal((await restarted.initialize()).mode, "review");
});

test("comparison tolerates order and absent optional values but detects changed records", () => {
  const { runtime } = fixture();
  const a = backup({ incubators: [incubator, { ...incubator, id: "second" }] });
  const b = backup({
    incubators: [{ ...incubator, id: "second", description: null }, incubator],
  });
  assert.equal(runtime.backupsMatch(a, b), true);
  b.incubators[0].name = "Changed";
  assert.equal(runtime.backupsMatch(a, b), false);
});

test("corrupt native exports do not open or permit a migration", async () => {
  const store = storage();
  const runtime = loadRuntime(store, async () => ({}));
  const result = await runtime.storageCoordinator.initialize();
  assert.equal(result.mode, "review");
  assert.equal(result.canMigrate, false);
  assert.match(result.message, /Invalid desktop backup/);
});

test("record API uses the selected Tauri 2 bridge, never an implicit mock fallback", async () => {
  const f = fixture(
    undefined,
    backup({ incubators: [{ ...incubator, id: "native" }] }),
  );
  const module = { exports: {} };
  const source = ts.transpileModule(
    fs.readFileSync(path.join(root, "src/lib/api.ts"), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
      },
    },
  ).outputText;
  vm.runInNewContext(source, {
    module,
    exports: module.exports,
    localStorage: f.store,
    window: { __TAURI_INTERNALS__: { invoke: f.native } },
    console,
    setTimeout,
    require: (specifier) =>
      specifier === "./storage-runtime" ? f.runtime : {},
  });
  await assert.rejects(
    module.exports.getIncubators(),
    /Choose desktop storage/,
  );
  await f.coordinator.initialize();
  f.coordinator.useNative();
  assert.equal((await module.exports.getIncubators())[0].id, "native");
  assert.equal(JSON.parse(f.store.getItem("incubators"))[0].id, "inc");
});

test("completion-marker failure leaves migration unselected and both copies recoverable", async () => {
  const f = fixture();
  await f.coordinator.initialize();
  const write = f.store.setItem;
  f.store.setItem = (key, value) => {
    if (key === choiceKey) throw Error("Marker write failed");
    write(key, value);
  };
  await assert.rejects(f.coordinator.migrate(), /Marker write failed/);
  assert.equal(f.coordinator.mode, "review");
  assert.equal(f.store.getItem(choiceKey), null);
  assert.equal(f.current.incubators.length, 1);
  assert.equal(JSON.parse(f.store.getItem("incubators")).length, 1);
});

test("concurrent migrations and storage switches cannot race a pending migration", async () => {
  const f = fixture();
  let finish;
  const coordinator = new f.runtime.StorageCoordinator(
    f.store,
    async (command, args) => {
      if (command === "migrate_legacy_backup")
        await new Promise((resolve) => {
          finish = resolve;
        });
      return f.native(command, args);
    },
  );
  await coordinator.initialize();
  const pending = coordinator.migrate();
  await assert.rejects(coordinator.migrate(), /already running/);
  assert.throws(() => coordinator.useLegacy(), /already running/);
  assert.throws(() => coordinator.useNative(), /already running/);
  finish();
  assert.equal((await pending).mode, "native");
});

test("startup calls are deduplicated and late native reads cannot reverse a legacy choice", async () => {
  const store = storage({
    [choiceKey]: JSON.stringify({
      version: 1,
      mode: "native",
      legacyFingerprint: JSON.stringify(keys.map((key) => [key, null])),
    }),
  });
  let finish;
  let calls = 0;
  const runtime = loadRuntime(store, () => {
    calls++;
    return new Promise((resolve) => {
      finish = () => resolve(backup());
    });
  });
  const first = runtime.storageCoordinator.initialize();
  const second = runtime.storageCoordinator.initialize();
  assert.equal(first, second);
  assert.equal(calls, 1);
  runtime.storageCoordinator.useLegacy();
  finish();
  assert.equal((await first).mode, "legacy");
  assert.equal((await second).mode, "legacy");
  assert.equal(runtime.storageCoordinator.mode, "legacy");
  assert.equal(JSON.parse(store.getItem(choiceKey)).mode, "legacy");
});

test("stale inspection results cannot reverse a later storage decision", async () => {
  const f = fixture();
  let finish;
  const coordinator = new f.runtime.StorageCoordinator(
    f.store,
    () =>
      new Promise((resolve) => {
        finish = () => resolve(backup());
      }),
  );
  const pending = coordinator.inspect();
  coordinator.useLegacy();
  finish();
  assert.equal((await pending).mode, "legacy");
  assert.equal(coordinator.mode, "legacy");
});

test("explicit legacy fallback snapshots corrupt bytes before old mock code can replace them", async () => {
  const f = fixture({
    incubators: "{ broken JSON",
    customPreference: "keep exactly",
  });
  const review = await f.coordinator.initialize();
  assert.equal(review.legacyReadable, false);
  assert.equal(f.coordinator.useLegacy().mode, "legacy");
  const saved = [...f.store.values].find(([key]) =>
    key.startsWith(snapshotPrefix),
  );
  assert.equal(JSON.parse(saved[1]).entries.incubators, "{ broken JSON");
  f.store.setItem("incubators", "[]");
  assert.equal(JSON.parse(saved[1]).entries.incubators, "{ broken JSON");
});

for (const desktop of [false, true]) {
  test(
    "denied storage getter renders a recoverable " +
      (desktop ? "desktop" : "browser") +
      " startup",
    async () => {
      const calls = [];
      const native = desktop
        ? async (command) => {
            calls.push(command);
            return backup();
          }
        : null;
      const runtime = loadRuntime(storage(), native, true);
      const review = await runtime.storageCoordinator.initialize();
      assert.equal(review.mode, "review");
      assert.equal(review.legacyReadable, false);
      assert.match(review.message, /Storage access denied/);
      assert.equal(review.canMigrate, false);
      const retry = await runtime.storageCoordinator.inspect();
      assert.equal(retry.mode, "review");
      assert.match(retry.message, /Storage access denied/);
      assert.ok(calls.every((command) => command === "export_backup"));
    },
  );
}
