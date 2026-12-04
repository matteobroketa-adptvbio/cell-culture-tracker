const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Load src/lib/calculations.ts directly; it has no runtime imports.
function loadCalculations() {
  const filename = path.join(__dirname, '..', 'src', 'lib', 'calculations.ts');
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    fileName: filename,
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(source, { module, exports: module.exports, require: () => ({}), Date, Math, Number });
  return module.exports;
}

const c = loadCalculations();
const line = { id: "c", name: "HEK", doublingTime: 24, maxDensity: 1e6, yellowAlertThreshold: 70, redAlertThreshold: 90, createdAt: "" };
const H = 3600e3;
const t0 = new Date("2026-01-01T00:00:00Z");
const at = (h) => new Date(t0.getTime() + h * H);

test("doubles once per doubling time at low density", () => {
  const n = c.projectDensity(1e3, 24, line);
  assert.ok(Math.abs(n / 1e3 - 2) < 0.002, n);
});
test("approaches but never passes max density", () => {
  const n = c.projectDensity(1e5, 1000, line);
  assert.ok(n < 1e6 && n > 0.999e6, n);
});
test("no step overshoot: 10 minutes grows only a little", () => {
  const n = c.projectDensity(1e5, 1 / 6, line);
  assert.ok(n > 1e5 && n < 1e5 * 1.005, n);
});
test("guards bad parameters", () => {
  assert.equal(c.projectDensity(1e5, 10, { ...line, doublingTime: 0 }), 1e5);
  assert.equal(c.projectDensity(0, 10, line), 0);
  assert.equal(c.projectDensity(2e6, 10, line), 2e6);
});
test("hours-to-density inverts the projection", () => {
  const h = c.estimateHoursToDensity(1e5, 7e5, line, 1000);
  assert.ok(Math.abs(c.projectDensity(1e5, h, line) - 7e5) < 1, h);
  assert.equal(c.estimateHoursToDensity(1e5, 1e6, line), null);
  assert.equal(c.estimateHoursToDensity(1e5, 9e5, line, 10), null);
  assert.equal(c.estimateHoursToDensity(8e5, 7e5, line), 0);
});
test("passage after a measurement wins (post-split density)", () => {
  const ms = [{ id: "m", flaskId: "f", timestamp: at(10).toISOString(), measuredCellDensity: 9e5, volume: 10 }];
  const ps = [{ id: "p", flaskId: "f", passageNumber: 2, timestamp: at(11).toISOString(), dilutionFactor: 10, cellDensityAtPassage: 9e4, volume: 10 }];
  const n = c.getCurrentDensity(line, ps, ms, at(12), 5e4, t0);
  assert.equal(n, 9e4); // still inside the 6 h lag
});
test("no lag after a measurement", () => {
  const ms = [{ id: "m", flaskId: "f", timestamp: at(0).toISOString(), measuredCellDensity: 1e4, volume: 10 }];
  const n = c.getCurrentDensity(line, [], ms, at(24), 5e4, at(-1));
  assert.ok(Math.abs(n / 1e4 - 1.98) < 0.005, n);
});
test("lag after seeding", () => {
  const n = c.getCurrentDensity(line, [], [], at(30), 1e4, t0);
  assert.ok(Math.abs(n / 1e4 - 1.98) < 0.005, n);
});
test("chart agrees with current density and skips unknown pre-passage span", () => {
  const ps = [{ id: "p", flaskId: "f", passageNumber: 2, timestamp: at(48).toISOString(), dilutionFactor: 10, cellDensityAtPassage: 5e4, volume: 10 }];
  const pts = c.calculateTheoreticalGrowth(line, t0, 5e4, at(96), [], ps);
  assert.equal(pts[0].timestamp.getTime(), at(48).getTime());
  const last = pts[pts.length - 1];
  assert.equal(last.density, c.getCurrentDensity(line, ps, [], last.timestamp, 5e4, t0));
});
test("chart without passages starts at seeding", () => {
  const pts = c.calculateTheoreticalGrowth(line, t0, 1e4, at(5));
  assert.equal(pts.length, 6);
  assert.equal(pts[0].density, 1e4);
});
