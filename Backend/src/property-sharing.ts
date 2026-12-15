import { createHash } from 'node:crypto';

// Covers are replaced in place, so their image ID alone cannot version a preview.
export function listingShareVersion(publicListing: Record<string, unknown>, propertyUpdatedAt: Date, unitUpdatedAt?: Date) {
  return createHash('sha256')
    .update(JSON.stringify([1, propertyUpdatedAt.toISOString(), unitUpdatedAt?.toISOString(), publicListing]))
    .digest('hex').slice(0, 24);
}
