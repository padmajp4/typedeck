import { NextResponse } from "next/server";

/**
 * Browsers may reuse the catalogue for an hour, so moving between pages does
 * not download it again; the CDN holds it for a day.
 */
export const CATALOGUE_HEADERS = {
  "cache-control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
};

/**
 * Next caches whatever a static route returns, error responses included, so
 * returning a 502 while revalidating would replace a good catalogue for a full
 * day. Throwing instead makes Next keep serving the last good copy and retry.
 * During the build there is no earlier copy, and throwing would fail the
 * deploy, so there the error is returned as a response (which is not cached).
 */
export function catalogueError(err: unknown) {
  if (process.env.NEXT_PHASE !== "phase-production-build") throw err;
  const message = err instanceof Error ? err.message : "Unknown error";
  return NextResponse.json({ fonts: [], error: message }, { status: 502 });
}
