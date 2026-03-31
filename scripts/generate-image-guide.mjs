import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  GUIDE_HEIGHT,
  GUIDE_SLIDES,
  GUIDE_WIDTH,
  VIDEO_SECONDS_PER_SLIDE,
} from "./guide-content.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const outputDir = path.join(rootDir, "docs", "user-guide");
const imageDir = path.join(outputDir, "images");
const markdownPath = path.join(outputDir, "USER_GUIDE_60S.md");
const manifestPath = path.join(outputDir, "slides.json");

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function renderTimeline(index) {
  const baseX = 1160;
  const y = 980;
  const gap = 95;
  return GUIDE_SLIDES.map((_, dotIndex) => {
    const x = baseX + dotIndex * gap;
    const isActive = dotIndex <= index;
    return `
      <circle cx="${x}" cy="${y}" r="${isActive ? 13 : 9}" fill="${isActive ? "#6EA8FF" : "#4A5A7A"}" />
      <text x="${x}" y="${y + 5}" text-anchor="middle" font-size="13" font-family="Segoe UI, Arial, sans-serif" fill="#F5F7FA" font-weight="700">${dotIndex + 1}</text>
    `;
  }).join("");
}

function renderTipPills(tips) {
  const startX = 130;
  const y = 900;
  const gap = 18;
  const pills = [];
  let cursor = startX;

  for (const tip of tips) {
    const width = 26 + tip.length * 12;
    pills.push(`
      <rect x="${cursor}" y="${y}" width="${width}" height="46" rx="23" fill="#1E2F4D" stroke="#6EA8FF" stroke-opacity="0.45" />
      <text x="${cursor + width / 2}" y="${y + 30}" text-anchor="middle" font-size="22" font-family="Segoe UI, Arial, sans-serif" fill="#DCE9FF">${escapeXml(tip)}</text>
    `);
    cursor += width + gap;
  }
  return pills.join("");
}

function renderBullets(slide) {
  return slide.bullets
    .map((bullet, index) => {
      const y = 385 + index * 120;
      return `
        <rect x="120" y="${y}" width="1210" height="92" rx="16" fill="#12213D" stroke="#6EA8FF" stroke-opacity="0.26" />
        <circle cx="168" cy="${y + 46}" r="12" fill="#6EA8FF" />
        <text x="200" y="${y + 53}" font-size="34" font-family="Segoe UI, Arial, sans-serif" fill="#F2F6FF">${escapeXml(bullet)}</text>
      `;
    })
    .join("");
}

function renderSlide(slide, index) {
  const minuteMark = `${(index * VIDEO_SECONDS_PER_SLIDE).toString().padStart(2, "0")}s`;
  const nextMark = `${((index + 1) * VIDEO_SECONDS_PER_SLIDE).toString().padStart(2, "0")}s`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${GUIDE_WIDTH}" height="${GUIDE_HEIGHT}" viewBox="0 0 ${GUIDE_WIDTH} ${GUIDE_HEIGHT}">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#071225" />
      <stop offset="55%" stop-color="#0B1C38" />
      <stop offset="100%" stop-color="#0E2D57" />
    </linearGradient>
    <linearGradient id="accent" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#66A2FF" />
      <stop offset="100%" stop-color="#52D5CA" />
    </linearGradient>
  </defs>

  <rect x="0" y="0" width="${GUIDE_WIDTH}" height="${GUIDE_HEIGHT}" fill="url(#bg)" />
  <rect x="0" y="0" width="${GUIDE_WIDTH}" height="92" fill="#050F22" />
  <rect x="0" y="92" width="${GUIDE_WIDTH}" height="5" fill="url(#accent)" />

  <text x="68" y="60" font-size="42" font-family="Segoe UI, Arial, sans-serif" fill="#F4F8FF" font-weight="700">Cell Culture Tracker</text>
  <text x="1505" y="58" font-size="30" font-family="Segoe UI, Arial, sans-serif" fill="#B7CCE9">60-Second Onboarding</text>
  <rect x="1732" y="24" width="140" height="44" rx="10" fill="#12213D" stroke="#6EA8FF" stroke-opacity="0.45" />
  <text x="1802" y="53" text-anchor="middle" font-size="24" font-family="Segoe UI, Arial, sans-serif" fill="#D7E7FF">${minuteMark}-${nextMark}</text>

  <rect x="110" y="148" width="1700" height="760" rx="28" fill="#0C1A33" fill-opacity="0.65" stroke="#6EA8FF" stroke-opacity="0.25" />

  <rect x="130" y="178" width="80" height="80" rx="16" fill="#6EA8FF" />
  <text x="170" y="230" text-anchor="middle" font-size="38" font-family="Segoe UI, Arial, sans-serif" fill="#09172B" font-weight="800">${index + 1}</text>

  <text x="235" y="225" font-size="62" font-family="Segoe UI, Arial, sans-serif" fill="#F7FAFF" font-weight="700">${escapeXml(slide.title)}</text>
  <text x="135" y="298" font-size="37" font-family="Segoe UI, Arial, sans-serif" fill="#A9C3E9">${escapeXml(slide.subtitle)}</text>

  ${renderBullets(slide)}

  <rect x="1360" y="372" width="420" height="295" rx="20" fill="#12213D" stroke="#6EA8FF" stroke-opacity="0.3" />
  <text x="1388" y="432" font-size="30" font-family="Segoe UI, Arial, sans-serif" fill="#E8F1FF" font-weight="700">Why It Matters</text>
  <text x="1388" y="484" font-size="29" font-family="Segoe UI, Arial, sans-serif" fill="#C5D8F8">${escapeXml(slide.callout)}</text>

  <text x="130" y="868" font-size="28" font-family="Segoe UI, Arial, sans-serif" fill="#8BAFE0">Quick actions:</text>
  ${renderTipPills(slide.tips)}
  ${renderTimeline(index)}
</svg>
`;
}

async function writeMarkdown() {
  const lines = [];
  lines.push("# 60-Second User Guide");
  lines.push("");
  lines.push("Generated automatically by `npm run guide:images`.");
  lines.push("");
  lines.push(`- Total duration: ${GUIDE_SLIDES.length * VIDEO_SECONDS_PER_SLIDE} seconds`);
  lines.push(`- Slides: ${GUIDE_SLIDES.length}`);
  lines.push("");

  for (const slide of GUIDE_SLIDES) {
    lines.push(`## ${slide.title}`);
    lines.push("");
    lines.push(`![${slide.title}](./images/slide-${slide.id}.svg)`);
    lines.push("");
  }

  await fs.writeFile(markdownPath, `${lines.join("\n")}\n`, "utf8");
}

async function main() {
  await fs.mkdir(imageDir, { recursive: true });

  for (let index = 0; index < GUIDE_SLIDES.length; index += 1) {
    const slide = GUIDE_SLIDES[index];
    const svg = renderSlide(slide, index);
    const outputPath = path.join(imageDir, `slide-${slide.id}.svg`);
    await fs.writeFile(outputPath, svg, "utf8");
  }

  const manifest = {
    version: 1,
    width: GUIDE_WIDTH,
    height: GUIDE_HEIGHT,
    secondsPerSlide: VIDEO_SECONDS_PER_SLIDE,
    totalSeconds: GUIDE_SLIDES.length * VIDEO_SECONDS_PER_SLIDE,
    generatedAt: new Date().toISOString(),
    slides: GUIDE_SLIDES.map((slide) => ({
      id: slide.id,
      title: slide.title,
      subtitle: slide.subtitle,
      file: `images/slide-${slide.id}.svg`,
    })),
  };
  await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  await writeMarkdown();

  console.log(`Guide images generated in: ${outputDir}`);
  console.log(`Slides created: ${GUIDE_SLIDES.length}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
