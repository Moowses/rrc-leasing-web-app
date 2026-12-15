import { cache } from "react";
import sharp from "sharp";
import type { Listing } from "./types";

const apiOrigin = (process.env.RRC_PLATFORM_API_ORIGIN || "http://127.0.0.1:4180").replace(/\/$/, "");

function localImagePath(value: string) {
  // Also accept the old API's absolute loopback URLs during a rolling update.
  const match = value.match(/\/api\/public\/images\/([A-Za-z0-9_-]{1,80})$/);
  return match ? `/api/public/images/${match[1]}` : /^\/assets\/[\w.-]+$/.test(value) ? value : "";
}

export function publicListing(item: Listing): Listing {
  return {
    ...item,
    imageUrl: localImagePath(item.imageUrl || ""),
    images: (item.images || []).map(image => ({ ...image, url: localImagePath(image.url || "") })).filter(image => image.url),
  };
}

export function fetchPublicListings(reference?: string) {
  const suffix = reference ? `/${encodeURIComponent(reference)}` : "";
  return fetch(`${apiOrigin}/api/public/properties${suffix}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
}

// Request-scoped: metadata and the page share parsed data, never a consumed Response.
export const getPublicListing = cache(async (reference: string): Promise<Listing | null> => {
  if (!/^[A-Z]-\d{3}$/.test(reference)) return null;
  const response = await fetchPublicListings(reference);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Could not load the property.");
  const listing = publicListing(await response.json());
  // Keep legacy published drafts compatible while refusing nonpublic API responses.
  if (!listing.publish || listing.availability !== "AVAILABLE" || listing.status === "UNPUBLISHED" || listing.status === "ARCHIVED") return null;
  return listing;
});

// Use the trusted internal API, avoiding a public-domain/DNS round trip on Windows.
async function fetchSharePhoto(imageUrl: string): Promise<string | null> {
  if (!/^\/api\/public\/images\/[A-Za-z0-9_-]{1,80}$/.test(imageUrl)) return null;
  try {
    const response = await fetch(`${apiOrigin}${imageUrl}`, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3500),
    });
    const type = response.headers.get("content-type")?.split(";")[0];
    if (!response.ok || !type || !["image/jpeg", "image/png", "image/webp"].includes(type)) return null;
    const data = await response.arrayBuffer();
    if (!data.byteLength || data.byteLength > 5 * 1024 * 1024) return null;
    // The OG renderer silently drops WebP. Normalize all supported covers locally,
    // respecting EXIF rotation and bounding decoded pixels before rendering.
    const image = await sharp(Buffer.from(data), { limitInputPixels: 40_000_000 })
      .rotate().resize(1200, 900, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
    return `data:image/png;base64,${image.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function fetchPublicSharePhotos(listing: Listing): Promise<string[]> {
  const paths = [...new Set([listing.imageUrl, ...(listing.images || []).map(photo => photo.url)].filter(Boolean))].slice(0, 3);
  // Only distinct saved photographs; one photo expands instead of being repeated.
  const photos = await Promise.all(paths.map(fetchSharePhoto));
  return photos.filter((photo): photo is string => photo !== null);
}
