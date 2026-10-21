// Synthetic browser/bridge fixtures only. Never launches Tauri or opens a database.
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../dist");
const collections = [
  "incubators",
  "cellLines",
  "flasks",
  "plates",
  "measurements",
  "passages",
  "plateWells",
  "auditEvents",
];
const makeBackup = (name) => ({
  version: "1",
  exportedAt: "2026-10-21",
  ...Object.fromEntries(collections.map((key) => [key, []])),
  ...(name
    ? {
        incubators: [
          { id: name + "-inc", name, temperature: 37, createdAt: "2026-10-21" },
        ],
        cellLines: [
          {
            id: name + "-line",
            name: name + " cells",
            doublingTime: 24,
            maxDensity: 1000000,
            yellowAlertThreshold: 80,
            redAlertThreshold: 100,
            createdAt: "2026-10-21",
          },
        ],
      }
    : {}),
});
async function main() {
  const server = http.createServer(async (req, res) => {
    try {
      const relative = decodeURIComponent(
        new URL(req.url, "http://localhost").pathname,
      );
      const file = path.resolve(
        root,
        "." + (relative === "/" ? "/index.html" : relative),
      );
      if (!file.startsWith(root + path.sep)) {
        res.writeHead(403);
        res.end();
        return;
      }
      const content = await fs.readFile(file);
      res.setHeader(
        "Content-Type",
        file.endsWith(".js")
          ? "text/javascript"
          : file.endsWith(".css")
            ? "text/css"
            : "text/html",
      );
      res.end(content);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    async function fixture(legacy, native, failReadback = false) {
      const context = await browser.newContext({
        viewport: { width: 1100, height: 850 },
      });
      await context.addInitScript(
        ({ legacy, native, collections, failReadback }) => {
          if (!sessionStorage.getItem("fixtureSeeded")) {
            for (const key of collections)
              if (legacy[key] !== undefined)
                localStorage.setItem(key, legacy[key]);
            localStorage.setItem("themePreference", "light");
            sessionStorage.setItem("fixtureNative", JSON.stringify(native));
            sessionStorage.setItem("fixtureSeeded", "true");
          }
          window.fixtureCommands = [];
          window.__TAURI_INTERNALS__ = {
            invoke: async (command, args) => {
              window.fixtureCommands.push(command);
              const current = JSON.parse(
                sessionStorage.getItem("fixtureNative"),
              );
              if (command === "export_backup") return current;
              if (command === "migrate_legacy_backup") {
                if (collections.some((key) => current[key].length))
                  throw Error("Native database contains records");
                const next = structuredClone(args.payload);
                if (failReadback) next.incubators[0].name = "Unexpected value";
                sessionStorage.setItem("fixtureNative", JSON.stringify(next));
                return;
              }
              if (command === "get_incubators") return current.incubators;
              if (command === "get_cell_lines") return current.cellLines;
              if (command === "get_flasks")
                return current.flasks.filter(
                  (record) => record.incubatorId === args.incubatorId,
                );
              if (command === "get_plates")
                return current.plates.filter(
                  (record) => record.incubatorId === args.incubatorId,
                );
              throw Error("Unexpected fixture command: " + command);
            },
          };
        },
        { legacy, native, collections, failReadback },
      );
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(url);
      return { context, page, errors };
    }
    for (const desktop of [false, true]) {
      const context = await browser.newContext();
      await context.addInitScript(
        ({ desktop, backup }) => {
          window.fixtureCommands = [];
          if (desktop)
            window.__TAURI_INTERNALS__ = {
              invoke: async (command) => {
                window.fixtureCommands.push(command);
                if (command === "export_backup") return backup;
                throw Error("Unexpected native write");
              },
            };
          const descriptor = Object.getOwnPropertyDescriptor(
            window,
            "localStorage",
          );
          window.fixtureRestoreStorage = () =>
            Object.defineProperty(window, "localStorage", descriptor);
          Object.defineProperty(window, "localStorage", {
            configurable: true,
            get() {
              throw new DOMException(
                "Storage access denied by fixture",
                "SecurityError",
              );
            },
          });
        },
        { desktop, backup: makeBackup("Native") },
      );
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(url);
      await page
        .getByRole("alert")
        .filter({ hasText: "Storage access denied by fixture" })
        .waitFor({ timeout: 5000 });
      await page.getByRole("button", { name: "Check again" }).click();
      await page
        .getByRole("alert")
        .filter({ hasText: "Storage access denied by fixture" })
        .waitFor();
      assert.deepEqual(errors, []);
      assert.ok(
        (await page.evaluate(() => window.fixtureCommands)).every(
          (command) => command === "export_backup",
        ),
      );
      if (!desktop) {
        await page.evaluate(() => window.fixtureRestoreStorage());
        await page.getByRole("button", { name: "Check again" }).click();
        await page
          .getByText("Welcome to Cell Culture Tracker", { exact: true })
          .waitFor();
        assert.deepEqual(errors, []);
      }
      await context.close();
    }
    const legacy = Object.fromEntries(
      collections.map((key) => [
        key,
        JSON.stringify(makeBackup("Legacy")[key]),
      ]),
    );
    let f = await fixture(legacy, makeBackup());
    await f.page
      .getByRole("button", { name: "Migrate legacy records to desktop" })
      .click();
    await f.page
      .getByText("Using the desktop database.", { exact: true })
      .waitFor();
    assert.equal(
      await f.page.evaluate(
        () => JSON.parse(localStorage.getItem("incubators"))[0].name,
      ),
      "Legacy",
    );
    await f.page.reload();
    await f.page
      .getByText("Using the desktop database.", { exact: true })
      .waitFor();
    assert.deepEqual(f.errors, []);
    await f.context.close();

    f = await fixture(legacy, makeBackup("Native"));
    await f.page
      .getByRole("heading", { name: "Desktop storage & recovery" })
      .waitFor();
    assert.equal(
      await f.page
        .getByRole("button", { name: "Migrate legacy records to desktop" })
        .count(),
      0,
    );
    const downloadEvent = f.page.waitForEvent("download");
    await f.page
      .getByRole("button", { name: "Download legacy recovery" })
      .click();
    const download = await downloadEvent;
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    assert.equal(
      JSON.parse(Buffer.concat(chunks).toString()).entries.incubators,
      legacy.incubators,
    );
    await f.page
      .getByRole("button", { name: "Continue with legacy records" })
      .click();
    await f.page
      .getByText(
        "Using legacy browser storage. Original records remain here.",
        { exact: true },
      )
      .waitFor();
    await f.page.reload();
    await f.page
      .getByText(
        "Using legacy browser storage. Original records remain here.",
        { exact: true },
      )
      .waitFor();
    await f.page
      .getByRole("button", { name: "Storage & recovery", exact: true })
      .click();
    await f.page.getByRole("button", { name: "Use desktop records" }).click();
    await f.page
      .getByText("Using the desktop database.", { exact: true })
      .waitFor();
    assert.equal(
      await f.page.evaluate(
        () =>
          JSON.parse(sessionStorage.getItem("fixtureNative")).incubators[0]
            .name,
      ),
      "Native",
    );
    assert.deepEqual(f.errors, []);
    await f.context.close();

    f = await fixture(legacy, makeBackup(), true);
    await f.page
      .getByRole("button", { name: "Migrate legacy records to desktop" })
      .click();
    await f.page
      .getByRole("alert")
      .filter({ hasText: "readback did not match" })
      .waitFor();
    assert.equal(
      await f.page.evaluate(() =>
        localStorage.getItem("cellCulture.desktopStorageChoice.v1"),
      ),
      null,
    );
    assert.equal(
      await f.page.evaluate(
        () => JSON.parse(localStorage.getItem("incubators"))[0].name,
      ),
      "Legacy",
    );
    assert.deepEqual(f.errors, []);
    await f.context.close();
    f = await fixture({ ...legacy, incubators: "{ broken JSON" }, makeBackup());
    await f.page.setViewportSize({ width: 390, height: 844 });
    await f.page
      .getByRole("heading", { name: "Desktop storage & recovery" })
      .waitFor();
    await f.page.getByText("Unreadable", { exact: true }).waitFor();
    assert.equal(
      await f.page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      true,
    );
    await f.page
      .getByRole("button", { name: "Continue with legacy records" })
      .click();
    await f.page
      .getByText(
        "Using legacy browser storage. Original records remain here.",
        { exact: true },
      )
      .waitFor();
    assert.equal(
      await f.page.evaluate(() => {
        const key = Object.keys(localStorage).find((key) =>
          key.startsWith("cellCulture.desktopRecovery.v1."),
        );
        return JSON.parse(localStorage.getItem(key)).entries.incubators;
      }),
      "{ broken JSON",
    );
    assert.deepEqual(f.errors, []);
    await f.context.close();

    console.log(
      "Storage browser fixtures: migration/restart, conflicts/recovery download/sticky fallback, failed verification, mobile corrupt-data recovery, and denied-storage startup/retry passed.",
    );
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
