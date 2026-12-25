import { NextResponse } from "next/server";
import { CATALOGUE_HEADERS, catalogueError } from "@/lib/catalogue";
import type { FontCategory, FontItem } from "@/lib/types";

// Google's public catalogue metadata. No API key required.
const METADATA_URL = "https://fonts.google.com/metadata/fonts";

// Refresh the catalogue once a day; it changes rarely.
export const revalidate = 86400;

interface GoogleFamily {
  family: string;
  category: string;
  fonts: Record<string, unknown>;
  axes: { tag: string; min: number; max: number; defaultValue: number }[];
  designers: string[];
  popularity: number;
  dateAdded: string;
}

const CATEGORY_MAP: Record<string, FontCategory> = {
  "Sans Serif": "Sans Serif",
  Serif: "Serif",
  Monospace: "Monospace",
  Display: "Display",
  Handwriting: "Handwriting",
};

/**
 * Google keys each style as "400", "400i", "700i" and so on. Split those into
 * the sorted set of numeric weights plus whether any italic style exists.
 */
function parseStyles(fonts: Record<string, unknown>) {
  const weights = new Set<number>();
  const italics = new Set<number>();
  let hasRoman = false;
  for (const key of Object.keys(fonts ?? {})) {
    const weight = Number.parseInt(key, 10);
    if (!Number.isFinite(weight)) continue;
    weights.add(weight);
    if (key.endsWith("i")) italics.add(weight);
    else hasRoman = true;
  }
  const sorted = [...weights].sort((a, b) => a - b);
  return {
    weights: sorted.length ? sorted : [400],
    hasItalic: italics.size > 0,
    italicOnly: (italics.size > 0 && !hasRoman) || undefined,
    // A few families ship italics in fewer weights than their roman; asking
    // Google for one that does not exist fails the whole request.
    italicWeights:
      italics.size > 0 && italics.size < weights.size
        ? [...italics].sort((a, b) => a - b)
        : undefined,
  };
}

export async function GET() {
  try {
    const res = await fetch(METADATA_URL, {
      next: { revalidate },
      headers: { accept: "application/json" },
    });
    if (!res.ok) throw new Error(`Google Fonts metadata returned ${res.status}`);

    const data = (await res.json()) as { familyMetadataList: GoogleFamily[] };

    const fonts: FontItem[] = data.familyMetadataList.map((f) => {
      const { weights, hasItalic, italicWeights, italicOnly } = parseStyles(f.fonts);
      return {
        id: `google:${f.family}`,
        family: f.family,
        source: "google" as const,
        category: CATEGORY_MAP[f.category] ?? "Other",
        weights,
        hasItalic,
        italicWeights,
        italicOnly,
        axes: (f.axes ?? []).map((a) => ({
          tag: a.tag,
          min: a.min,
          max: a.max,
          defaultValue: a.defaultValue,
        })),
        designers: f.designers ?? [],
        popularity: f.popularity,
        dateAdded: f.dateAdded,
        downloadUrl: `https://fonts.google.com/specimen/${encodeURIComponent(
          f.family.replace(/ /g, "+"),
        )}`,
      };
    });

    return NextResponse.json(
      { fonts },
      { headers: CATALOGUE_HEADERS },
    );
  } catch (err) {
    return catalogueError(err);
  }
}
