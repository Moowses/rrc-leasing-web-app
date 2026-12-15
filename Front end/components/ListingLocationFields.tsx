'use client';

import { useEffect, useRef, useState } from 'react';
import type { Listing } from '@/lib/types';
import { listingPoint, propertyMapLink } from '@/lib/property-location';

export default function ListingLocationFields({ listing, onBusyChange }: { listing?: Listing | null; onBusyChange: (busy: boolean) => void }) {
  const [mapUrl, setMapUrl] = useState(listing?.mapUrl || '');
  const [latitude, setLatitude] = useState(listing?.latitude?.toString() || '');
  const [longitude, setLongitude] = useState(listing?.longitude?.toString() || '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const requestId = useRef(0);
  useEffect(() => () => { requestId.current++; }, []);
  const pin = listingPoint({ latitude: latitude.trim() ? Number(latitude) : null, longitude: longitude.trim() ? Number(longitude) : null });
  const preview = propertyMapLink({ ...listing, latitude: pin?.latitude ?? null, longitude: pin?.longitude ?? null, mapUrl } as Listing);

  async function readPin() {
    const id = ++requestId.current;
    setBusy(true); onBusyChange(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/platform/api/admin/property-location/resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mapUrl }), cache: 'no-store', signal: AbortSignal.timeout(12000) });
      const data = await response.json();
      if (id !== requestId.current) return;
      if (!response.ok) throw new Error(data.error || 'Could not read this map pin.');
      setLatitude(String(data.latitude)); setLongitude(String(data.longitude));
      setMessage('Map pin found. Check the location, then save the listing.');
    } catch (cause) { if (id === requestId.current) setError(cause instanceof Error && ['TimeoutError','AbortError'].includes(cause.name) ? 'The map lookup timed out. Try again or enter the coordinates manually.' : cause instanceof Error ? cause.message : 'Enter the map coordinates manually.'); }
    finally { if (id === requestId.current) { setBusy(false); onBusyChange(false); } }
  }

  function changeMap(value: string) {
    requestId.current++; setBusy(false); onBusyChange(false);
    setMapUrl(value); setLatitude(''); setLongitude(''); setMessage(''); setError('');
  }

  return <section className="field full listing-location-fields" aria-labelledby="listing-location-title">
    <h3 id="listing-location-title">Map location</h3>
    <p>Paste the property’s Google Maps share link and read its pin. A confirmed pin lets visitors find this property with Near me.</p>
    <div className="field"><label htmlFor="listing-map-url">Google Maps link</label><input id="listing-map-url" name="mapUrl" type="url" maxLength={2048} placeholder="https://maps.app.goo.gl/…" value={mapUrl} onChange={event => changeMap(event.target.value)} /><div className="listing-map-actions"><button type="button" className="btn btn-secondary" disabled={busy || !mapUrl.trim()} onClick={() => void readPin()}>{busy ? 'Reading map pin…' : 'Read map pin'}</button>{preview && <a className="btn btn-secondary" href={preview} target="_blank" rel="noopener noreferrer">Check on Google Maps ↗</a>}</div></div>
    {error && <p className="form-error" role="alert">{error}</p>}{message && <p className="form-success" role="status">{message}</p>}
    <div className="form-grid"><div className="field"><label htmlFor="listing-latitude">Latitude</label><input id="listing-latitude" name="latitude" type="number" min="-90" max="90" step="any" disabled={busy} placeholder="e.g. 7.1" value={latitude} onChange={event => { setLatitude(event.target.value); setMessage(''); }} /></div><div className="field"><label htmlFor="listing-longitude">Longitude</label><input id="listing-longitude" name="longitude" type="number" min="-180" max="180" step="any" disabled={busy} placeholder="e.g. 125.6" value={longitude} onChange={event => { setLongitude(event.target.value); setMessage(''); }} /></div></div>
    <small>{pin ? 'Map pin ready. Changes take effect when you save the listing.' : 'Optional. If the share link cannot be read, right-click the exact property in Google Maps and copy both coordinates here.'}</small>
  </section>;
}
