import fs from "node:fs/promises";
import path from "node:path";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const outputRoot = path.join(rootDir, "docs", "user-guide", "live");
const imageDir = path.join(outputRoot, "images");
const videoDir = path.join(outputRoot, "video");
const tempVideoDir = path.join(videoDir, "tmp");
const markdownPath = path.join(outputRoot, "USER_GUIDE_60S_LIVE.md");
const serverPort = 43197;

const viewport = { width: 1920, height: 1080 };
const videoOutputPath = path.join(videoDir, "cell-culture-tracker-live-guide-60s.webm");

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js") return "text/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".ico") return "image/x-icon";
  return "application/octet-stream";
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function startStaticServer(rootPath) {
  const server = createServer(async (req, res) => {
    try {
      const raw = req.url ? req.url.split("?")[0] : "/";
      const requestPath = raw === "/" ? "/index.html" : raw;
      const normalized = path
        .normalize(decodeURIComponent(requestPath))
        .replace(/^(\.\.[/\\])+/, "");
      let absolutePath = path.resolve(rootPath, `.${normalized}`);

      if (!absolutePath.startsWith(rootPath)) {
        res.statusCode = 403;
        res.end("Forbidden");
        return;
      }

      if (!(await exists(absolutePath))) {
        absolutePath = path.join(rootPath, "index.html");
      }

      const body = await fs.readFile(absolutePath);
      res.statusCode = 200;
      res.setHeader("Content-Type", contentType(absolutePath));
      res.end(body);
    } catch {
      res.statusCode = 404;
      res.end("Not found");
    }
  });

  return new Promise((resolve) => {
    server.listen(serverPort, "127.0.0.1", () => resolve(server));
  });
}

async function latestWebm(dirPath) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".webm"))
    .map((entry) => entry.name);
  if (files.length === 0) {
    return null;
  }
  let newestFile = null;
  let newestTime = -1;
  for (const file of files) {
    const fullPath = path.join(dirPath, file);
    const stat = await fs.stat(fullPath);
    if (stat.mtimeMs > newestTime) {
      newestTime = stat.mtimeMs;
      newestFile = fullPath;
    }
  }
  return newestFile;
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRetries(operation, attempts = 6, delayMs = 250) {
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await sleep(delayMs);
      }
    }
  }
  throw lastError;
}

async function installGuideOverlay(page) {
  await page.addStyleTag({
    content: `
      #guide-cursor {
        position: fixed;
        width: 22px;
        height: 22px;
        border-radius: 50%;
        border: 2px solid #ffffff;
        background: rgba(59, 130, 246, 0.75);
        box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.45), 0 8px 22px rgba(2, 6, 23, 0.45);
        pointer-events: none;
        z-index: 2147483647;
        left: 0;
        top: 0;
        transform: translate(-11px, -11px) scale(1);
        transition: transform 90ms ease;
      }
      #guide-cursor.down {
        transform: translate(-11px, -11px) scale(0.84);
      }
      #guide-caption {
        position: fixed;
        left: 24px;
        bottom: 20px;
        padding: 12px 16px;
        border-radius: 10px;
        border: 1px solid rgba(148, 163, 184, 0.45);
        background: rgba(15, 23, 42, 0.72);
        color: #e2e8f0;
        font-family: Segoe UI, Arial, sans-serif;
        font-size: 18px;
        font-weight: 600;
        letter-spacing: 0.01em;
        pointer-events: none;
        z-index: 2147483646;
        max-width: min(860px, calc(100vw - 60px));
      }
    `,
  });

  await page.evaluate(() => {
    const cursor = document.createElement("div");
    cursor.id = "guide-cursor";
    document.body.appendChild(cursor);

    const caption = document.createElement("div");
    caption.id = "guide-caption";
    caption.textContent = "Preparing demo...";
    document.body.appendChild(caption);

    window.__guideSetCursor = (x, y, down) => {
      cursor.style.left = `${x}px`;
      cursor.style.top = `${y}px`;
      cursor.classList.toggle("down", Boolean(down));
    };
    window.__guideSetCaption = (text) => {
      caption.textContent = text;
    };
  });
}

async function saveMarkdown() {
  const content = `# 60-Second Live User Guide

This guide is generated from the **actual running app UI** with automated cursor interactions.

- Video: [cell-culture-tracker-live-guide-60s.webm](https://github.com/matteobroketa/cell-culture-tracker/releases/latest/download/cell-culture-tracker-live-guide-60s.webm) (attached to each GitHub release; run \`npm run guide:live\` to build it locally)

## Screenshots

![01 Setup](./images/01-setup-cell-line.png)
![02 First Incubator Prompt](./images/02-first-incubator-prompt.png)
![03 Dashboard Empty](./images/03-dashboard-empty-incubator.png)
![04 Flask Created](./images/04-flask-created.png)
![05 Measurement Update](./images/05-measurement-updated.png)
![06 Passage Update](./images/06-passage-updated.png)
![07 Plate Created](./images/07-plate-created.png)
![08 Plate Mapper Assigned](./images/08-plate-mapper-assigned.png)
![09 Final Dashboard](./images/09-final-dashboard.png)
`;
  await fs.writeFile(markdownPath, content, "utf8");
}

function buildGuideTools(page) {
  const state = { x: 140, y: 140 };

  const setCursor = async (x, y, down = false) => {
    await page.evaluate(
      ([nx, ny, isDown]) => {
        if (typeof window.__guideSetCursor === "function") {
          window.__guideSetCursor(nx, ny, isDown);
        }
      },
      [x, y, down],
    );
  };

  const setCaption = async (text) => {
    await page.evaluate((value) => {
      if (typeof window.__guideSetCaption === "function") {
        window.__guideSetCaption(value);
      }
    }, text);
  };

  const moveToPoint = async (x, y, duration = 420) => {
    const steps = Math.max(10, Math.round(duration / 24));
    const startX = state.x;
    const startY = state.y;
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      const nx = startX + (x - startX) * t;
      const ny = startY + (y - startY) * t;
      await page.mouse.move(nx, ny);
      await setCursor(nx, ny, false);
      await page.waitForTimeout(Math.max(8, Math.round(duration / steps)));
    }
    state.x = x;
    state.y = y;
  };

  const centerOf = async (locator) => {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (!box) {
      throw new Error("Could not determine element bounds for cursor movement.");
    }
    return {
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    };
  };

  const click = async (locator, options = {}) => {
    const target = await centerOf(locator);
    await moveToPoint(target.x, target.y, options.moveDuration ?? 420);
    await page.waitForTimeout(70);
    await page.mouse.down();
    await setCursor(target.x, target.y, true);
    await page.waitForTimeout(80);
    await page.mouse.up();
    await setCursor(target.x, target.y, false);
    await page.waitForTimeout(options.after ?? 240);
  };

  const typeInto = async (locator, text) => {
    await click(locator, { moveDuration: 340, after: 80 });
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Backspace");
    await page.keyboard.type(text, { delay: 42 });
    await page.waitForTimeout(120);
  };

  const drag = async (fromLocator, toLocator) => {
    const from = await centerOf(fromLocator);
    const to = await centerOf(toLocator);
    await moveToPoint(from.x, from.y, 430);
    await page.mouse.down();
    await setCursor(from.x, from.y, true);
    const steps = 20;
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      const nx = from.x + (to.x - from.x) * t;
      const ny = from.y + (to.y - from.y) * t;
      await page.mouse.move(nx, ny);
      await setCursor(nx, ny, true);
      await page.waitForTimeout(24);
    }
    await page.mouse.up();
    await setCursor(to.x, to.y, false);
    state.x = to.x;
    state.y = to.y;
    await page.waitForTimeout(230);
  };

  const screenshot = async (name) => {
    await page.screenshot({
      path: path.join(imageDir, `${name}.png`),
      fullPage: false,
    });
  };

  return {
    click,
    drag,
    moveToPoint,
    screenshot,
    setCaption,
    setCursor,
    typeInto,
  };
}

async function runFlow(page) {
  const guide = buildGuideTools(page);
  const field = (labelText) =>
    page
      .locator(`div:has(> label:has-text("${labelText}"))`)
      .locator("input, textarea, select")
      .first();

  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(700);
  await guide.setCursor(140, 140, false);

  await guide.setCaption("1/6 Configure first cell line");
  await page.getByRole("heading", { name: /Welcome to Cell Culture Tracker/i }).waitFor({
    state: "visible",
    timeout: 15000,
  });
  await guide.screenshot("01-setup-cell-line");

  await guide.typeInto(field("Cell Line Name"), "HeLa");
  await guide.click(page.getByRole("button", { name: "24h" }));
  await guide.typeInto(field("Max Density (cells/mL)"), "1500000");
  await guide.click(page.getByRole("button", { name: "Add Cell Line" }));
  await page.getByText("Set Up Your First Incubator").waitFor({ state: "visible", timeout: 15000 });
  await guide.screenshot("02-first-incubator-prompt");

  await guide.setCaption("2/6 Create incubator location");
  await guide.click(page.getByRole("button", { name: "Create First Incubator" }));
  const incubatorDialogHeading = page.getByRole("heading", { name: "New Incubator" });
  await incubatorDialogHeading.waitFor({ state: "visible", timeout: 12000 });
  const incubatorDialog = incubatorDialogHeading.locator(
    'xpath=ancestor::div[contains(@class,"bg-white")][1]',
  );
  await guide.typeInto(field("Incubator Name"), "Main Incubator");
  await guide.click(incubatorDialog.getByRole("button", { name: "Create", exact: true }));
  await page.getByText("Ungrouped Flasks").waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(450);
  await guide.screenshot("03-dashboard-empty-incubator");

  await guide.setCaption("3/6 Add flask and key metadata");
  await guide.click(page.locator('button[title="Add new vessel"]').first());
  await page.getByRole("heading", { name: "New Vessel" }).waitFor({ state: "visible", timeout: 12000 });
  await guide.typeInto(field("Flask Name (optional)"), "Flask A1");
  await guide.typeInto(field("Medium (optional)"), "RPMI + 10% FBS");
  await guide.typeInto(field("Initial Cell Count"), "900000");
  await guide.click(page.getByRole("button", { name: "Create Flask" }));
  await page.locator(".flask-item").first().waitFor({ state: "visible", timeout: 12000 });
  await page.waitForTimeout(420);
  await guide.screenshot("04-flask-created");

  await guide.setCaption("4/6 Record measurement and passage");
  await guide.click(page.locator(".flask-item").first());
  await page.getByRole("heading", { name: "Flask Details" }).waitFor({ state: "visible", timeout: 12000 });
  await guide.click(page.getByRole("button", { name: "Record Measurement" }));
  await page.getByRole("heading", { name: "Record Measurement" }).waitFor({ state: "visible", timeout: 12000 });
  await guide.typeInto(field("Cell Density (cells/mL)"), "1200000");
  await guide.click(page.getByRole("button", { name: "Record", exact: true }));
  await page.waitForTimeout(900);
  await guide.screenshot("05-measurement-updated");

  await guide.click(page.getByRole("button", { name: "Passage Flask" }));
  await page.getByRole("heading", { name: "Passage Flask" }).waitFor({ state: "visible", timeout: 12000 });
  await guide.typeInto(field("Dilution Factor"), "2");
  await guide.click(page.getByRole("button", { name: "Passage", exact: true }));
  await page.waitForTimeout(900);
  await guide.screenshot("06-passage-updated");

  await guide.setCaption("5/6 Add plate and open mapper");
  await guide.click(page.getByTitle("Close panel"));
  await page.waitForTimeout(260);
  await guide.click(page.locator('button[title="Add new vessel"]').first());
  await page.getByRole("heading", { name: "New Vessel" }).waitFor({ state: "visible", timeout: 12000 });
  await guide.click(page.getByRole("button", { name: "Plate" }));
  await guide.typeInto(field("Plate Name"), "Experiment_A1");
  await guide.click(page.getByRole("button", { name: "Create Plate" }));
  await page.getByText("Experiment_A1").first().waitFor({ state: "visible", timeout: 12000 });
  await guide.screenshot("07-plate-created");

  await guide.setCaption("6/6 Bulk assign wells with rectangular lasso");
  await guide.click(page.getByTitle("Open plate mapper").first());
  await page.getByText(/Plate Mapper/i).first().waitFor({ state: "visible", timeout: 12000 });
  await guide.drag(page.locator('button[title="A1"]').first(), page.locator('button[title="B3"]').first());
  await guide.typeInto(field("Seeding Density"), "500000");
  await guide.typeInto(field("Notes"), "HeLa block assignment");
  await guide.click(page.getByRole("button", { name: "Apply to Selected" }));
  await page.waitForTimeout(900);
  await guide.screenshot("08-plate-mapper-assigned");
  await guide.click(
    page
      .locator('div:has(> div > h3:has-text("Experiment_A1"))')
      .getByRole("button", { name: "Close", exact: true }),
  );
  await page.waitForTimeout(350);

  await guide.click(page.getByRole("button", { name: "Dark" }));
  await page.waitForTimeout(500);
  await guide.screenshot("09-final-dashboard");

  await guide.setCaption("Done: incubators, flasks, measurements, passage, plates, and mapping");
  await page.waitForTimeout(1300);
}

async function main() {
  if (!(await exists(path.join(distDir, "index.html")))) {
    throw new Error("dist/index.html not found. Run `npm run build` before generating live guide.");
  }

  await fs.mkdir(imageDir, { recursive: true });
  await fs.mkdir(videoDir, { recursive: true });
  await fs.rm(tempVideoDir, { recursive: true, force: true });
  await fs.mkdir(tempVideoDir, { recursive: true });

  const server = await startStaticServer(distDir);
  const browser = await chromium.launch({ headless: true });

  try {
    const context = await browser.newContext({
      viewport,
      recordVideo: {
        dir: tempVideoDir,
        size: viewport,
      },
    });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${serverPort}/?guide=live-initial`, { waitUntil: "networkidle" });
    await page.evaluate(() => {
      try {
        localStorage.clear();
      } catch {
        // no-op
      }
    });
    await page.goto(`http://127.0.0.1:${serverPort}/?guide=live`, { waitUntil: "networkidle" });
    await installGuideOverlay(page);
    await runFlow(page);
    await context.close();

    const recordedVideo = await latestWebm(tempVideoDir);
    if (!recordedVideo) {
      throw new Error("No recorded video found in temporary output folder.");
    }
    await fs.rm(videoOutputPath, { force: true });
    await withRetries(async () => {
      await fs.rename(recordedVideo, videoOutputPath);
    }, 8, 300);
    await saveMarkdown();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
    try {
      await withRetries(async () => {
        await fs.rm(tempVideoDir, { recursive: true, force: true });
      }, 8, 250);
    } catch (error) {
      console.warn("Temporary video cleanup skipped due to file lock:", error);
    }
  }

  console.log(`Live screenshots: ${imageDir}`);
  console.log(`Live video: ${videoOutputPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
