import { ensureFontReady, resolveStyle } from "./fontLoader";
import { applyCase } from "./textCase";
import type { FontItem, PreviewSettings } from "./types";

/**
 * Prints the current PrintSheet (rendered off-screen, revealed by
 * @media print). A selected font may never have scrolled into view, so its
 * webfont might not be loaded yet — printing too early would come out in a
 * fallback face, so every family is loaded and awaited first.
 */
export async function printSpecimen(fonts: FontItem[], settings: PreviewSettings) {
  const text = applyCase(settings.text, settings.textCase);
  await Promise.all(
    fonts.map((font) => {
      const { weight, italic } = resolveStyle(font, settings);
      return ensureFontReady(font, weight, italic, text);
    }),
  );
  window.print();
}
