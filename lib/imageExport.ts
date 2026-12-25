import { fontFamilyValue, googleFamilyParam, pickFile } from "./fontLoader";
import { applyCase } from "./textCase";
import type { FontItem, PreviewSettings } from "./types";

/**
 * Renders a specimen to an image. Text is drawn rather than screenshotted, so
 * the output is sharp at any scale and carries no app chrome.
 */

const PADDING = 48;
const SCALE = 2; // Retina-quality raster.

/** letterSpacing is not universally supported; skip it rather than mislead. */
function setLetterSpacing(ctx: CanvasRenderingContext2D, settings: PreviewSettings) {
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${settings.letterSpacing * settings.size}px`;
}

/** Greedy wrap against measured widths, so lines break where they really would. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function cssFont(font: FontItem, settings: PreviewSettings, weight: number) {
  const style = settings.italic && font.hasItalic ? "italic " : "";
  return `${style}${weight} ${settings.size}px ${fontFamilyValue(font)}`;
}

interface Rendered {
  lines: string[];
  width: number;
  height: number;
  lineHeight: number;
}

function layout(
  ctx: CanvasRenderingContext2D,
  font: FontItem,
  settings: PreviewSettings,
  weight: number,
  maxWidth: number,
): Rendered {
  ctx.font = cssFont(font, settings, weight);
  // Before measuring, or wide tracking overflows the computed canvas.
  setLetterSpacing(ctx, settings);
  const text = applyCase(settings.text || " ", settings.textCase);
  const lines = wrap(ctx, text, maxWidth);
  const lineHeight = settings.size * settings.lineHeight;
  const width = Math.max(...lines.map((l) => ctx.measureText(l).width), 1);
  return { lines, width, height: lines.length * lineHeight, lineHeight };
}

function triggerDownload(blobUrl: string, filename: string) {
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function safeName(font: FontItem, extension: string) {
  return `${font.family.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.${extension}`;
}

export async function exportPng(
  font: FontItem,
  settings: PreviewSettings,
  weight: number,
  maxWidth = 1200,
) {
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) return;

  const inner = maxWidth - PADDING * 2;
  const { lines, width, height, lineHeight } = layout(measure, font, settings, weight, inner);

  const canvas = document.createElement("canvas");
  canvas.width = (width + PADDING * 2) * SCALE;
  canvas.height = (height + PADDING * 2) * SCALE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = settings.colorsEnabled ? settings.bgColor : "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = settings.colorsEnabled ? settings.textColor : "#111113";
  ctx.font = cssFont(font, settings, weight);
  ctx.textBaseline = "alphabetic";
  setLetterSpacing(ctx, settings);

  lines.forEach((line, i) => {
    ctx.fillText(line, PADDING, PADDING + lineHeight * (i + 0.78));
  });

  await new Promise<void>((resolve) =>
    canvas.toBlob((blob) => {
      if (blob) {
        const url = URL.createObjectURL(blob);
        triggerDownload(url, safeName(font, "png"));
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
      resolve();
    }, "image/png"),
  );
}

/** Base64 without building the string one byte at a time. */
function toBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/**
 * Fetches the family's actual font file and inlines it, so the SVG renders
 * correctly on a machine that does not have the font installed. Without this a
 * text-based SVG would silently fall back to a system face.
 */
async function embeddableFace(
  font: FontItem,
  weight: number,
  italic: boolean,
  text: string,
): Promise<string | null> {
  try {
    let fileUrl: string | null = null;

    if (font.source === "google") {
      // `text` asks for one file holding exactly these characters. Without it
      // Google returns a file per script, and the first is rarely Latin.
      const css = await fetch(
        `https://fonts.googleapis.com/css2?${googleFamilyParam(
          font,
          italic ? [] : [weight],
          italic ? weight : undefined,
        )}&text=${encodeURIComponent(text)}`,
      ).then((r) => r.text());
      fileUrl = css.match(/url\((https:\/\/fonts\.gstatic\.com[^)]+)\)/)?.[1] ?? null;
    } else if (font.source === "fontshare") {
      fileUrl = pickFile(font.files ?? [], weight, italic)?.url ?? null;
    }
    // Local and uploaded fonts have no fetchable URL; fall back to a plain reference.
    if (!fileUrl) return null;

    const res = await fetch(fileUrl);
    if (!res.ok) return null;
    const base64 = toBase64(await res.arrayBuffer());

    // The family name is interpolated into this SVG's <style> block below,
    // so it must be XML-escaped here just like the sibling rule in
    // exportSvg is — a raw value could otherwise close the <style> tag and
    // inject markup, as verified with a proof-of-concept payload.
    return `@font-face{font-family:"${escapeXml(font.family)}";font-weight:${weight};font-style:${
      italic ? "italic" : "normal"
    };src:url(data:font/woff2;base64,${base64}) format("woff2");}`;
  } catch {
    return null;
  }
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function exportSvg(
  font: FontItem,
  settings: PreviewSettings,
  weight: number,
  maxWidth = 1200,
) {
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) return;

  const inner = maxWidth - PADDING * 2;
  const { lines, width, height, lineHeight } = layout(measure, font, settings, weight, inner);
  const face = await embeddableFace(
    font,
    weight,
    settings.italic && font.hasItalic,
    lines.join(" "),
  );

  const w = Math.round(width + PADDING * 2);
  const h = Math.round(height + PADDING * 2);
  const ink = settings.colorsEnabled ? settings.textColor : "#111113";
  const paper = settings.colorsEnabled ? settings.bgColor : "#ffffff";

  const text = lines
    .map(
      (line, i) =>
        `<text x="${PADDING}" y="${(PADDING + lineHeight * (i + 0.78)).toFixed(
          2,
        )}" fill="${ink}">${escapeXml(line)}</text>`,
    )
    .join("\n    ");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs><style>${face ?? ""}
    text{font-family:${escapeXml(fontFamilyValue(font))};font-size:${settings.size}px;font-weight:${weight};${
      settings.italic && font.hasItalic ? "font-style:italic;" : ""
    }letter-spacing:${settings.letterSpacing}em;}
  </style></defs>
  <rect width="${w}" height="${h}" fill="${paper}"/>
    ${text}
</svg>`;

  const blob = new Blob([svg], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, safeName(font, "svg"));
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
