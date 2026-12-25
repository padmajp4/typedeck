import type { FontFile, FontItem, PreviewSettings } from "./types";

/**
 * Loading every catalogued family at once would mean thousands of network
 * requests, so families are fetched on demand as their cards scroll into view,
 * and only in the specific weight and slant currently being previewed.
 */

/** Identifies one concrete style of one family. */
function styleKey(id: string, weight: number, italic: boolean) {
  return `${id}@${weight}${italic ? "i" : ""}`;
}

const requests = new Map<string, Promise<void>>();
const loaded = new Set<string>();
const listeners = new Set<(key: string) => void>();

export function isStyleLoaded(font: FontItem, weight: number, italic: boolean) {
  return loaded.has(styleKey(font.id, weight, italic));
}

export function onFontLoaded(listener: (key: string) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function markLoaded(key: string) {
  loaded.add(key);
  for (const listener of listeners) listener(key);
}

/**
 * Snap a requested weight to one the family actually ships, so previews show a
 * real cut rather than a browser-synthesised approximation.
 */
export function resolveWeight(font: FontItem, requestedWeight: number, italic = false) {
  if (italic && font.italicWeights) {
    return font.italicWeights.reduce((best, w) =>
      Math.abs(w - requestedWeight) < Math.abs(best - requestedWeight) ? w : best,
    );
  }
  if (font.weights.includes(requestedWeight)) return requestedWeight;
  // Variable fonts interpolate, so any value inside the axis range is real.
  const wght = font.axes.find((a) => a.tag === "wght");
  if (wght && requestedWeight >= wght.min && requestedWeight <= wght.max) {
    return requestedWeight;
  }
  return (
    font.weights.find((w) => w >= requestedWeight) ?? font.weights.at(-1) ?? 400
  );
}

/**
 * One `family=` parameter for a css2 URL. Callers pass weights the family
 * really has; css2 also requires them sorted and free of duplicates.
 */
export function googleFamilyParam(font: FontItem, weights: number[], italicWeight?: number) {
  const roman = [...new Set(weights)].sort((a, b) => a - b);
  const spec = font.italicOnly
    ? `ital,wght@${roman.length ? roman.map((w) => `1,${w}`).join(";") : `1,${italicWeight}`}`
    : italicWeight === undefined
      ? `wght@${roman.join(";")}`
      : `ital,wght@${[...roman.map((w) => `0,${w}`), `1,${italicWeight}`].join(";")}`;
  return `family=${encodeURIComponent(font.family)}:${spec}`;
}

/** The concrete cut of a family that the current settings preview. */
export function resolveStyle(font: FontItem, settings: PreviewSettings) {
  const italic = settings.italic && font.hasItalic;
  return { weight: resolveWeight(font, settings.weight, italic), italic };
}

function googleHref(font: FontItem, weight: number, italic: boolean) {
  // Encoded, not just space-substituted: a family name carrying "&" or "?"
  // would otherwise inject query parameters into the request.
  const family = encodeURIComponent(font.family);
  // css2 requires axis tags in alphabetical order, and `ital` precedes `wght`.
  const spec = italic || font.italicOnly ? `:ital,wght@1,${weight}` : `:wght@${weight}`;
  return `https://fonts.googleapis.com/css2?family=${family}${spec}&display=swap`;
}

function loadGoogle(font: FontItem, weight: number, italic: boolean, key: string) {
  return new Promise<void>((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = googleHref(font, weight, italic);
    const done = () => {
      markLoaded(key);
      resolve();
    };
    link.addEventListener("load", done);
    // A failed family should not leave its card stuck at reduced opacity.
    link.addEventListener("error", done);
    document.head.appendChild(link);
  });
}

/** Pick the shipped file closest to the requested style. */
export function pickFile(files: FontFile[], weight: number, italic: boolean) {
  const matchingSlant = files.filter((f) => f.italic === italic);
  const pool = matchingSlant.length ? matchingSlant : files;
  return pool.reduce<FontFile | undefined>(
    (best, file) =>
      !best || Math.abs(file.weight - weight) < Math.abs(best.weight - weight)
        ? file
        : best,
    undefined,
  );
}

/**
 * The file URL is interpolated into a CSS descriptor, so accept only a plain
 * https URL on the expected CDN. This bounds the damage if the upstream
 * catalogue ever returns something hostile.
 */
function isSafeFontUrl(url: string) {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === "cdn.fontshare.com" &&
      !/["'()\\]/.test(url)
    );
  } catch {
    return false;
  }
}

async function loadFontshare(
  font: FontItem,
  weight: number,
  italic: boolean,
  key: string,
) {
  const file = pickFile(font.files ?? [], weight, italic);
  if (!file || !isSafeFontUrl(file.url)) return markLoaded(key);

  try {
    const face = new FontFace(font.family, `url(${file.url}) format('woff2')`, {
      weight: String(file.weight),
      style: file.italic ? "italic" : "normal",
    });
    await face.load();
    document.fonts.add(face);
  } catch {
    // Ignore: the card falls back to the generic family.
  }
  markLoaded(key);
}

/** Request one style, at most once. Resolves when its @font-face is registered. */
export function loadFont(font: FontItem, weight: number, italic: boolean): Promise<void> {
  const key = styleKey(font.id, weight, italic);
  const existing = requests.get(key);
  if (existing) return existing;

  let request: Promise<void>;
  if (font.source === "google") {
    request = loadGoogle(font, weight, italic, key);
  } else if (font.source === "fontshare") {
    request = loadFontshare(font, weight, italic, key);
  } else {
    // Installed and uploaded fonts are already available; nothing to fetch.
    markLoaded(key);
    request = Promise.resolve();
  }
  requests.set(key, request);
  return request;
}

/**
 * Wait until a style can actually draw `text`. The stylesheet must land first:
 * document.fonts.load() resolves at once, having loaded nothing, when no
 * matching @font-face exists yet. The text matters because Google splits
 * families into subsets that are only fetched for characters in use.
 */
export async function ensureFontReady(
  font: FontItem,
  weight: number,
  italic: boolean,
  text: string,
) {
  await loadFont(font, weight, italic);
  try {
    await document.fonts.load(
      `${italic ? "italic " : ""}${weight} 64px "${font.family.replace(/"/g, "")}"`,
      text || " ",
    );
  } catch {
    // The caller proceeds with the fallback face.
  }
}

/**
 * The CSS `font-family` value for a card, with a category-appropriate generic
 * so an unloaded or failed family still previews sensibly.
 */
export function fontFamilyValue(font: FontItem) {
  const generic =
    font.category === "Monospace"
      ? "monospace"
      : font.category === "Serif"
        ? "serif"
        : font.category === "Handwriting"
          ? "cursive"
          : "sans-serif";
  return `"${font.family.replace(/"/g, "")}", ${generic}`;
}
