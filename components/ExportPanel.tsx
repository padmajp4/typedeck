"use client";

import { useMemo, useState } from "react";
import {
  fontFamilyValue,
  googleFamilyParam,
  resolveStyle,
  resolveWeight,
} from "@/lib/fontLoader";
import { useBodyScrollLock } from "@/lib/useBodyScrollLock";
import type { FontItem, PreviewSettings } from "@/lib/types";

type Format = "css" | "html" | "list";

/** Hosted stylesheets covering regular, bold and the exact cut being previewed. */
function stylesheetLinks(fonts: FontItem[], settings: PreviewSettings) {
  const google: string[] = [];
  const fontshare: string[] = [];

  for (const font of fonts) {
    const { weight, italic } = resolveStyle(font, settings);
    const weights = [resolveWeight(font, 400), resolveWeight(font, 700)];
    if (!italic) weights.push(weight);

    if (font.source === "google") {
      google.push(googleFamilyParam(font, weights, italic ? weight : undefined));
    } else if (font.source === "fontshare") {
      const slug = font.downloadUrl?.split("/").pop();
      if (!slug) continue;
      // Fontshare numbers an italic as its weight plus one.
      const codes = [...new Set(italic ? [...weights, weight + 1] : weights)];
      fontshare.push(`f[]=${slug}@${codes.sort((a, b) => a - b).join(",")}`);
    }
  }

  const links: string[] = [];
  if (google.length) {
    links.push(`https://fonts.googleapis.com/css2?${google.join("&")}&display=swap`);
  }
  if (fontshare.length) {
    links.push(`https://api.fontshare.com/v2/css?${fontshare.join("&")}&display=swap`);
  }
  return links;
}

function declarations(font: FontItem, settings: PreviewSettings) {
  const { weight, italic } = resolveStyle(font, settings);
  return [
    `font-family: ${fontFamilyValue(font)};`,
    `font-size: ${settings.size}px;`,
    `letter-spacing: ${settings.letterSpacing}em;`,
    `line-height: ${settings.lineHeight};`,
    `font-weight: ${weight};`,
    ...(italic ? ["font-style: italic;"] : []),
  ];
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildCss(fonts: FontItem[], settings: PreviewSettings) {
  const imports = stylesheetLinks(fonts, settings).map((link) => `@import url("${link}");`);
  const rules = fonts.map(
    (font) =>
      `.font-${font.family.toLowerCase().replace(/[^a-z0-9]+/g, "-")} {\n${declarations(
        font,
        settings,
      )
        .map((line) => `  ${line}`)
        .join("\n")}\n}`,
  );
  return [...(imports.length ? [imports.join("\n")] : []), ...rules].join("\n\n");
}

function buildHtml(fonts: FontItem[], settings: PreviewSettings) {
  const head = stylesheetLinks(fonts, settings)
    .map((link) => `<link rel="stylesheet" href="${escapeHtml(link)}">\n`)
    .join("");
  const body = fonts
    .map((font) => {
      // Family names are double-quoted, which would end the style attribute.
      const style = escapeHtml(declarations(font, settings).join(" "));
      return `<p style="${style}">${escapeHtml(settings.text)}</p>`;
    })
    .join("\n");
  return head ? `${head}\n${body}` : body;
}

export default function ExportPanel({
  fonts,
  settings,
  onClose,
}: {
  fonts: FontItem[];
  settings: PreviewSettings;
  onClose: () => void;
}) {
  useBodyScrollLock(true);
  const [format, setFormat] = useState<Format>("css");
  const [copied, setCopied] = useState(false);

  const code = useMemo(() => {
    if (format === "css") return buildCss(fonts, settings);
    if (format === "html") return buildHtml(fonts, settings);
    return fonts.map((f) => f.family).join("\n");
  }, [format, fonts, settings]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard may be blocked; the code stays selectable in the textarea.
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center p-4"
      style={{ background: "rgb(0 0 0 / 0.45)" }}
      role="dialog"
      aria-modal="true"
      aria-label="Export selected fonts"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-2xl flex-col gap-3 rounded-xl border p-4"
        style={{ background: "var(--canvas)", borderColor: "var(--line)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <h2 className="text-[14px] font-semibold">
            Export {fonts.length} font{fonts.length === 1 ? "" : "s"}
          </h2>
          <div className="ml-auto flex gap-1">
            {(["css", "html", "list"] as Format[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFormat(f)}
                aria-pressed={format === f}
                className="rounded-md px-2.5 py-1 text-[12px] uppercase"
                style={{
                  background: format === f ? "var(--accent-soft)" : "var(--surface)",
                  color: format === f ? "var(--accent)" : "var(--muted)",
                }}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <textarea
          readOnly
          value={code}
          aria-label="Generated code"
          className="scroll-thin h-72 w-full resize-none rounded-lg border p-3 font-mono text-[12px] outline-none"
          style={{ borderColor: "var(--line)", background: "var(--surface)", color: "var(--ink)" }}
        />

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border px-3 py-1.5 text-[12px]"
            style={{ borderColor: "var(--line)", color: "var(--muted)" }}
          >
            Close
          </button>
          <button
            type="button"
            onClick={copy}
            className="rounded-lg px-3 py-1.5 text-[12px] font-medium"
            style={{ background: "var(--accent)", color: "#fff" }}
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}
