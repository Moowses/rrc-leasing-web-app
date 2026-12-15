import type { Listing } from './types';

export type Point = { latitude: number; longitude: number };
export type LocationOption = { key: string; label: string; name: string; city?: string; kind: 'area' | 'city'; count: number };
export type LocatedListing = { listing: Listing; distanceKm: number | null };

export const normalizeLocation = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function listingPoint(listing: Pick<Listing, 'latitude' | 'longitude'>): Point | null {
  const { latitude, longitude } = listing;
  return typeof latitude === 'number' && typeof longitude === 'number' && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
}

export function distanceKm(a: Point, b: Point) {
  const radians = (value: number) => value * Math.PI / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const chord = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, chord))));
}

export function locationOptions(listings: Listing[]): LocationOption[] {
  const options = new Map<string, LocationOption>();
  for (const listing of listings) {
    const values: Omit<LocationOption, 'key' | 'count'>[] = [
      { kind: 'area', name: listing.area.trim(), city: listing.city.trim(), label: [listing.area, listing.city].filter(Boolean).join(', ') },
      { kind: 'city', name: listing.city.trim(), label: listing.city.trim() },
    ];
    for (const option of values) {
      if (!option.name) continue;
      const key = `${option.kind}:${normalizeLocation(option.label)}`;
      const current = options.get(key);
      if (current) current.count++;
      else options.set(key, { ...option, key, count: 1 });
    }
  }
  return [...options.values()].sort((a, b) => a.label.localeCompare(b.label, 'en-PH'));
}

function sameLocation(listing: Listing, option: LocationOption) {
  return option.kind === 'city' ? normalizeLocation(listing.city) === normalizeLocation(option.name)
    : normalizeLocation(listing.area) === normalizeLocation(option.name) && normalizeLocation(listing.city) === normalizeLocation(option.city || '');
}

export function searchProperties(listings: Listing[], settings: { query?: string; category?: string; near?: Point | null; radiusKm?: number }) {
  const radius = Math.max(1, Math.min(100, settings.radiusKm ?? 5));
  const eligible = listings.filter(listing => !settings.category || settings.category === 'ALL' || settings.category === listing.type);
  if (settings.near) return eligible.flatMap(listing => {
    const pin = listingPoint(listing);
    if (!pin) return [];
    const distance = distanceKm(settings.near!, pin);
    return distance <= radius ? [{ listing, distanceKm: distance }] : [];
  }).sort((a, b) => a.distanceKm - b.distanceKm);
  const query = normalizeLocation(settings.query || '');
  if (!query) return eligible.map(listing => ({ listing, distanceKm: null }));
  const options = locationOptions(listings);
  const byName = options.filter(option => normalizeLocation(option.name) === query);
  const selected = options.find(option => normalizeLocation(option.label) === query) || (byName.length === 1 ? byName[0] : undefined);
  const anchors = selected ? listings.filter(listing => sameLocation(listing, selected)).map(listingPoint).filter((pin): pin is Point => pin !== null) : [];
  const terms = query.split(' ');
  const matches: LocatedListing[] = [];
  for (const listing of eligible) {
    const text = normalizeLocation([listing.area, listing.city, listing.title, listing.name, listing.id].join(' '));
    if (selected ? sameLocation(listing, selected) : terms.every(term => text.includes(term))) {
      matches.push({ listing, distanceKm: null });
    } else if (anchors.length) {
      const pin = listingPoint(listing);
      if (!pin) continue;
      const distance = Math.min(...anchors.map(anchor => distanceKm(anchor, pin)));
      if (distance <= radius) matches.push({ listing, distanceKm: distance });
    }
  }
  return matches.sort((a, b) => (a.distanceKm ?? -1) - (b.distanceKm ?? -1));
}

export function propertyMapLink(listing: Listing): string | null {
  const point = listingPoint(listing);
  if (point) return `https://www.google.com/maps/search/?api=1&query=${point.latitude},${point.longitude}`;
  if (!listing.mapUrl) return null;
  try {
    const url = new URL(listing.mapUrl);
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return null;
    if (url.hostname === 'maps.app.goo.gl' && /^\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) return url.toString();
    if (url.hostname === 'goo.gl' && /^\/maps\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) return url.toString();
    if (['www.google.com', 'google.com', 'maps.google.com', 'www.google.com.ph', 'maps.google.com.ph'].includes(url.hostname)
      && (/^\/maps(?:\/|$)/.test(url.pathname) || (url.hostname.startsWith('maps.') && url.pathname === '/'))) return url.toString();
  } catch { /* Invalid legacy links must not become public navigation targets. */ }
  return null;
}
