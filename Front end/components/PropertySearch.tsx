'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type { Listing } from '@/lib/types';
import { listingPoint, locationOptions, searchProperties } from '@/lib/property-location';
import type { LocatedListing, Point } from '@/lib/property-location';

export default function PropertySearch({ listings, category, enabled, onBrowseAll, children }: {
  listings: Listing[]; category: string; enabled: boolean; onBrowseAll: () => void; children: (results: LocatedListing[], near: boolean) => ReactNode;
}) {
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [radius, setRadius] = useState(5);
  const [near, setNear] = useState<Point | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [approximate, setApproximate] = useState(false);
  const requestId = useRef(0);
  useEffect(() => () => { requestId.current++; }, []);
  const options = useMemo(() => locationOptions(listings), [listings]);
  const results = useMemo(() => searchProperties(listings, { query, category, near, radiusKm: radius }), [listings, query, category, near, radius]);
  const mapped = listings.filter(listing => listingPoint(listing) !== null).length;

  function clear() {
    requestId.current++;
    setDraft(''); setQuery(''); setNear(null); setError(''); setBusy(false); setApproximate(false);
  }
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    requestId.current++;
    setNear(null); setBusy(false); setError(''); setQuery(draft.trim()); setApproximate(false);
  }
  function findNearby() {
    if (!mapped) { setError('Map locations are still being added. Search by area or city for now.'); return; }
    if (!window.isSecureContext || !navigator.geolocation) { setError('Your browser cannot share a location here. Search by area or city instead.'); return; }
    const id = ++requestId.current;
    setBusy(true); setError('');
    navigator.geolocation.getCurrentPosition(position => {
      if (requestId.current !== id) return;
      setNear({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      setApproximate(position.coords.accuracy > 2000);
      setDraft(''); setQuery(''); setBusy(false);
    }, cause => {
      if (requestId.current !== id) return;
      setBusy(false);
      setError(cause.code === 1 ? 'Location access was not allowed. You can still search by area or city.'
        : cause.code === 3 ? 'Finding your location took too long. Try again or search by area.'
        : 'Your location is unavailable. Search by area or city instead.');
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 });
  }

  return <>
    <form className="property-search" role="search" aria-label="Find a leasing property" onSubmit={search}>
      <div className="field property-search-query"><label htmlFor="property-location-search">Where would you like to lease?</label><input id="property-location-search" type="search" list="rrc-location-options" autoComplete="off" placeholder="Area, city or property · e.g. Bajada" value={draft} onChange={event => { if (busy) { requestId.current++; setBusy(false); } setDraft(event.target.value); }} /><datalist id="rrc-location-options">{options.map(option => <option key={option.key} value={option.label}>{option.count} space{option.count === 1 ? '' : 's'}</option>)}</datalist></div>
      <div className="field property-search-radius"><label htmlFor="property-search-radius">Nearby distance</label><select id="property-search-radius" value={radius} onChange={event => setRadius(Number(event.target.value))}>{[5,10,25,50].map(value => <option key={value} value={value}>{value} km</option>)}</select></div>
      <button type="submit" className="btn btn-primary">Search properties</button>
      <button type="button" className="btn btn-secondary property-near-me" disabled={!enabled || busy} onClick={findNearby}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" /><path d="M12 1v4m0 14v4M1 12h4m14 0h4" /></svg>{busy ? 'Finding location…' : 'Near me'}</button>
      <p className="property-search-hint">Choose a saved area for nearby spaces, or use Near me. Your device location is used only for this search.</p>
    </form>
    {error && <p className="property-search-error" role="alert">{error}</p>}
    <div className="property-search-summary" role="status" aria-live="polite"><p>{results.length} space{results.length === 1 ? '' : 's'}{near ? ` within ${radius} km of you · nearest first` : query ? ` matching “${query}” and nearby locations` : category === 'ALL' ? ' available' : ` in ${category.toLowerCase()}`}</p>{(query || near || busy || error) && <button className="property-search-clear" type="button" onClick={clear}>Clear search</button>}</div>
    {near && <p className="property-distance-note">Distances are approximate straight-line distances.{approximate ? ' Your device provided an approximate location.' : ''}{mapped < listings.length ? ' Some properties are still awaiting map locations.' : ''}</p>}
    {query && !near && <p className="property-distance-note">Nearby distances are measured from mapped RRC properties in the selected area.</p>}
    {children(results, Boolean(near))}
    {!results.length && <div className="property-search-empty"><h3>No spaces found here yet</h3><p>Try a nearby area, increase the distance, or browse all available properties.</p><button type="button" className="btn btn-secondary" onClick={() => { clear(); onBrowseAll(); }}>Browse available spaces</button></div>}
  </>;
}
