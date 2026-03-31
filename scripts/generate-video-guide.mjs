import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { chromium } from "playwright";
import { GUIDE_SLIDES, VIDEO_SECONDS_PER_SLIDE } from "./guide-content.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const guideDir = path.join(rootDir, "docs", "user-guide");
const imageDir = path.join(guideDir, "images");
const videoDir = path.join(guideDir, "video");
const tempVideoDir = path.join(videoDir, "tmp");
const htmlPath = path.join(guideDir, "guide-video.html");
const outputVideoPath = path.join(videoDir, "cell-culture-tracker-guide-60s.webm");
const port = 43195;

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".js") return "text/javascript; charset=utf-8";
  return "application/octet-stream";
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function renderVideoPage() {
  const slideItems = GUIDE_SLIDES.map((slide) => ({
    id: slide.id,
    src: `images/slide-${slide.id}.svg`,
    title: slide.title,
    subtitle: slide.subtitle,
  }));

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Cell Culture Tracker - 60s Guide</title>
    <style>
      :root {
        color-scheme: dark;
      }
      body {
        margin: 0;
        background: #050d1b;
        color: #f4f8ff;
        font-family: Segoe UI, Arial, sans-serif;
        overflow: hidden;
      }
      #stage {
        position: relative;
        width: 1920px;
        height: 1080px;
      }
      .slide {
        position: absolute;
        inset: 0;
        opacity: 0;
        transition: opacity 850ms ease;
      }
      .slide.active {
        opacity: 1;
      }
      .slide img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      #footer {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 70px;
        background: rgba(4, 11, 25, 0.65);
        border-top: 1px solid rgba(120, 160, 220, 0.35);
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 34px;
        box-sizing: border-box;
      }
      #caption {
        font-size: 25px;
        color: #d9e7ff;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 1550px;
      }
      #clock {
        font-size: 22px;
        color: #b7ccef;
      }
      #progressWrap {
        position: absolute;
        bottom: 70px;
        left: 0;
        right: 0;
        height: 5px;
        background: rgba(92, 130, 190, 0.25);
      }
      #progress {
        width: 0%;
        height: 100%;
        background: linear-gradient(90deg, #66a2ff, #52d5ca);
      }
    </style>
  </head>
  <body>
    <div id="stage"></div>
    <div id="progressWrap"><div id="progress"></div></div>
    <div id="footer">
      <div id="caption"></div>
      <div id="clock"></div>
    </div>
    <script>
      const slides = ${JSON.stringify(slideItems)};
      const secondsPerSlide = ${VIDEO_SECONDS_PER_SLIDE};
      const totalSeconds = slides.length * secondsPerSlide;
      const stage = document.getElementById("stage");
      const caption = document.getElementById("caption");
      const clock = document.getElementById("clock");
      const progress = document.getElementById("progress");
      const slideElements = [];
      let activeIndex = 0;
      const startAt = Date.now();

      for (const slide of slides) {
        const wrapper = document.createElement("div");
        wrapper.className = "slide";
        wrapper.dataset.id = slide.id;

        const image = document.createElement("img");
        image.src = slide.src;
        image.alt = slide.title;
        wrapper.appendChild(image);
        stage.appendChild(wrapper);
        slideElements.push(wrapper);
      }

      function render(index) {
        activeIndex = index;
        slideElements.forEach((element, i) => {
          element.classList.toggle("active", i === index);
        });
        const slide = slides[index];
        caption.textContent = slide.title + " - " + slide.subtitle;
      }

      function tick() {
        const elapsed = Math.min(totalSeconds, (Date.now() - startAt) / 1000);
        const index = Math.min(slides.length - 1, Math.floor(elapsed / secondsPerSlide));
        if (index !== activeIndex) {
          render(index);
        }

        const remaining = Math.max(0, Math.ceil(totalSeconds - elapsed));
        const mm = String(Math.floor(remaining / 60)).padStart(2, "0");
        const ss = String(remaining % 60).padStart(2, "0");
        clock.textContent = "T-" + mm + ":" + ss;
        progress.style.width = ((elapsed / totalSeconds) * 100).toFixed(2) + "%";
      }

      render(0);
      tick();
      setInterval(tick, 100);
    </script>
  </body>
</html>
`;
}

function startStaticServer(rootPath) {
  const server = createServer(async (req, res) => {
    try {
      const rawPath = req.url ? req.url.split("?")[0] : "/";
      const requestPath = rawPath === "/" ? "/guide-video.html" : rawPath;
      const normalized = path.normalize(decodeURIComponent(requestPath)).replace(/^(\.\.[/\\])+/, "");
      const absolutePath = path.resolve(rootPath, `.${normalized}`);

      if (!absolutePath.startsWith(rootPath)) {
        res.statusCode = 403;
        res.end("Forbidden");
        return;
      }

      const data = await fs.readFile(absolutePath);
      res.setHeader("Content-Type", contentType(absolutePath));
      res.end(data);
    } catch {
      res.statusCode = 404;
      res.end("Not found");
    }
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => resolve(server));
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

  let newest = null;
  let newestMtime = -1;
  for (const fileName of files) {
    const fullPath = path.join(dirPath, fileName);
    const stat = await fs.stat(fullPath);
    if (stat.mtimeMs > newestMtime) {
      newest = fullPath;
      newestMtime = stat.mtimeMs;
    }
  }
  return newest;
}

async function main() {
  if (!(await fileExists(imageDir))) {
    throw new Error("Missing guide images. Run `npm run guide:images` first.");
  }
  for (const slide of GUIDE_SLIDES) {
    const slidePath = path.join(imageDir, `slide-${slide.id}.svg`);
    if (!(await fileExists(slidePath))) {
      throw new Error(`Missing slide file: ${slidePath}`);
    }
  }

  await fs.mkdir(videoDir, { recursive: true });
  await fs.rm(tempVideoDir, { recursive: true, force: true });
  await fs.mkdir(tempVideoDir, { recursive: true });
  await fs.writeFile(htmlPath, renderVideoPage(), "utf8");

  const server = await startStaticServer(guideDir);
  const browser = await chromium.launch({ headless: true });

  try {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      recordVideo: {
        dir: tempVideoDir,
        size: { width: 1920, height: 1080 },
      },
    });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${port}/guide-video.html?ts=${Date.now()}`, {
      waitUntil: "networkidle",
    });
    await page.waitForTimeout(GUIDE_SLIDES.length * VIDEO_SECONDS_PER_SLIDE * 1000 + 1000);
    await context.close();

    const recorded = await latestWebm(tempVideoDir);
    if (!recorded) {
      throw new Error("No video recording produced.");
    }

    await fs.rm(outputVideoPath, { force: true });
    await fs.rename(recorded, outputVideoPath);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempVideoDir, { recursive: true, force: true });
  }

  console.log(`Guide video generated: ${outputVideoPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
