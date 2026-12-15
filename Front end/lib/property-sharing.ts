import { createHash } from "node:crypto";
import type { Metadata } from "next";
import type { Listing } from "./types";

const siteOrigin = "https://rosefoodrealtycorp.com";
export const shareImageSize = { width: 1200, height: 630 };
export const shareRent = (rent: number) => new Intl.NumberFormat("en-PH", {
  style: "currency", currency: "PHP", minimumFractionDigits: 0, maximumFractionDigits: 2,
}).format(rent);
export const shareLocation = (listing: Listing) => [listing.area, listing.city].filter(Boolean).join(", ");

export function propertyMetadata(listing: Listing): Metadata {
  const title = `${listing.title} | ${listing.id} | Rosefood Realty Corporation`;
  const description = `${listing.kind} for lease in ${shareLocation(listing)}. ${listing.size} m² · ${listing.floor} · ${shareRent(listing.rent)}/month. View photos, request a viewing or apply to lease with RRC.`;
  const url = `${siteOrigin}/properties/${encodeURIComponent(listing.id)}`;
  // A content hash keeps metadata usable briefly during an API-first rolling update.
  const version = listing.shareVersion || createHash("sha256").update(JSON.stringify(listing)).digest("hex").slice(0, 24);
  // Increment the template version when the card's design changes.
  const image = {
    url: `${siteOrigin}/api/public/property-share-images/${encodeURIComponent(listing.id)}?v=2-${version}`,
    ...shareImageSize, type: "image/png", alt: `${listing.title} · ${shareLocation(listing)} · ${shareRent(listing.rent)}/month · RRC`,
  };
  return {
    title, description, alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", siteName: "Rosefood Realty Corporation", locale: "en_PH", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [{ url: image.url, alt: image.alt }] },
  };
}
