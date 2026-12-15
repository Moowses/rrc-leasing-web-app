import { z } from 'zod';

const mapHosts = new Set(['www.google.com', 'google.com', 'maps.google.com', 'www.google.com.ph', 'maps.google.com.ph']);
export function googleMapsUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return null;
    if (url.hostname === 'maps.app.goo.gl' && /^\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) return url;
    if (url.hostname === 'goo.gl' && /^\/maps\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) return url;
    if (mapHosts.has(url.hostname) && (/^\/maps(?:\/|$)/.test(url.pathname) || (url.hostname.startsWith('maps.') && url.pathname === '/'))) return url;
  } catch { /* Invalid URLs are rejected, never fetched. */ }
  return null;
}

export function coordinatesFromMapUrl(value: string) {
  const url = googleMapsUrl(value);
  if (!url) return null;
  const candidates = [url.searchParams.get('query'), url.searchParams.get('q')];
  let decoded = value;
  try { decoded = decodeURIComponent(value); } catch { /* Keep the original. */ }
  const pins = [...decoded.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)];
  if (pins.length) candidates.unshift(`${pins[pins.length - 1]![1]},${pins[pins.length - 1]![2]}`);
  for (const candidate of candidates) {
    const match = candidate?.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (!match) continue;
    const latitude = Number(match[1]);
    const longitude = Number(match[2]);
    if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) return { latitude, longitude };
  }
  // /@lat,lng is only a map viewport, not necessarily the property's pin.
  return null;
}

export const locationShape = {
  mapUrl: z.string().trim().max(2048).refine(value => value === '' || googleMapsUrl(value) !== null, 'Use an HTTPS Google Maps share link.').nullable().optional(),
  latitude: z.number().finite().min(-90).max(90).nullable().optional(),
  longitude: z.number().finite().min(-180).max(180).nullable().optional(),
};

type LocationInput = { mapUrl?: string | null; latitude?: number | null; longitude?: number | null };
export function validateLocationPair(value: LocationInput, context: z.RefinementCtx) {
  if ((value.latitude != null) !== (value.longitude != null)) context.addIssue({ code: 'custom', path: ['latitude'], message: 'Enter both latitude and longitude, or leave both blank.' });
}

export function locationForSave(value: LocationInput) {
  if (value.mapUrl === undefined && value.latitude === undefined && value.longitude === undefined) return {};
  const pin = value.latitude != null && value.longitude != null
    ? { latitude: value.latitude, longitude: value.longitude }
    : value.mapUrl ? coordinatesFromMapUrl(value.mapUrl) : null;
  return { mapUrl: value.mapUrl?.trim() || null, latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null };
}

export async function resolveGoogleMapPin(value: string, fetcher: typeof fetch = fetch) {
  let url = googleMapsUrl(value);
  if (!url) throw new Error('Use an HTTPS Google Maps share link.');
  const signal = AbortSignal.timeout(8000);
  for (let redirects = 0; redirects < 5; redirects++) {
    const pin = coordinatesFromMapUrl(url.toString());
    if (pin) return { ...pin, mapUrl: url.toString() };
    let response: Response;
    try { response = await fetcher(url, { redirect: 'manual', signal, headers: { 'User-Agent': 'RRC-Property-Location/1.0' } }); }
    catch { throw new Error('Google Maps could not be reached. Try again or enter the coordinates manually.'); }
    // Only resolve Google's redirect headers; never scrape pages or arbitrary URLs.
    await response.body?.cancel();
    const destination = response.headers.get('location');
    if (![301,302,303,307,308].includes(response.status) || !destination) break;
    const next = googleMapsUrl(new URL(destination, url).toString());
    if (!next) throw new Error('This link does not redirect to a supported Google Maps pin.');
    url = next;
  }
  throw new Error('The link does not contain a readable property pin. In Google Maps, right-click the exact property and copy its latitude and longitude into the fields below.');
}
