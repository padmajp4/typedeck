import type { TextCase } from "./types";

/** The string equivalent of the CSS text-transform the previews use. */
export function applyCase(text: string, textCase: TextCase) {
  switch (textCase) {
    case "upper":
      return text.toUpperCase();
    case "lower":
      return text.toLowerCase();
    case "title":
      // Not \b\w: that also capitalises after an apostrophe ("Don'T").
      return text.replace(/(^|[^\p{L}\p{N}\p{M}'’])(\p{L})/gu, (_, before, letter) =>
        before + letter.toUpperCase(),
      );
    default:
      return text;
  }
}
