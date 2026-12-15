import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import { readFile } from 'node:fs/promises';
// Compile the actual pure search helper without coupling frontend tests to API tooling.
const helperSource = await readFile(new URL('../lib/property-location.ts', import.meta.url), 'utf8');
const helperCode = ts.transpileModule(helperSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { distanceKm, listingPoint, locationOptions, normalizeLocation, propertyMapLink, searchProperties } = await import('data:text/javascript;base64,' + Buffer.from(helperCode).toString('base64'));
// Coordinates are mathematical fixtures, not saved or claimed production locations.
const property = (id, area, latitude, longitude, type = 'COMMERCIAL') => ({
    id, area, city: 'Davao City', latitude, longitude, type, name: `${area} building`, title: `${area} space`, kind: 'Retail', rent: 10000, size: 30, floor: 'Ground floor', availability: 'AVAILABLE', publish: true, imageUrl: '', imageAlt: '',
});
const listings = [property('C-001', 'Bajada', 7.1, 125.6), property('C-002', 'Bajada', null, null), property('C-003', 'Nearby', 7.11, 125.6), property('C-004', 'Far away', 8.1, 125.6), property('R-001', 'Nearby', 7.105, 125.6, 'RESIDENTIAL')];
test('area suggestions are deduplicated and searches ignore case and punctuation', () => {
    const options = locationOptions(listings);
    assert.equal(options.find(option => option.name === 'Bajada')?.count, 2);
    assert.equal(normalizeLocation(' BÁJADA, Davao-City '), 'bajada davao city');
    assert.equal(options.filter(option => option.kind === 'city').length, 1);
});
test('area searches retain unpinned local properties and add nearby verified pins', () => {
    const matches = searchProperties(listings, { query: ' BAJADA ', radiusKm: 5, category: 'ALL' });
    assert.deepEqual(matches.map(match => match.listing.id), ['C-001', 'C-002', 'R-001', 'C-003']);
    assert.equal(matches[0]?.distanceKm, null);
    assert.ok(matches[3].distanceKm > 1 && matches[3].distanceKm < 2);
    assert.deepEqual(searchProperties(listings, { query: 'Bajada, Davao City', category: 'RESIDENTIAL' }).map(match => match.listing.id), ['R-001']);
    assert.equal(searchProperties(listings, { query: 'missing area' }).length, 0);
    assert.equal(searchProperties(listings, { query: 'C-004' })[0]?.listing.id, 'C-004');
});
test('near-me results exclude unmapped properties, apply the radius and sort by distance', () => {
    const matches = searchProperties(listings, { near: { latitude: 7.1, longitude: 125.6 }, radiusKm: 5 });
    assert.deepEqual(matches.map(match => match.listing.id), ['C-001', 'R-001', 'C-003']);
    assert.deepEqual(searchProperties(listings, { near: { latitude: 7.1, longitude: 125.6 }, radiusKm: 5, category: 'COMMERCIAL' }).map(match => match.listing.id), ['C-001', 'C-003']);
    assert.equal(searchProperties(listings, { query: '', category: 'ALL' }).length, listings.length);
});
test('distance calculations handle zero coordinates and finite antipodal distances', () => {
    assert.equal(listingPoint({ latitude: 0, longitude: 0 })?.latitude, 0);
    assert.equal(listingPoint({ latitude: null, longitude: 0 }), null);
    assert.equal(listingPoint({ latitude: 91, longitude: 0 }), null);
    assert.equal(distanceKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 0 }), 0);
    assert.ok(Math.abs(distanceKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 }) - 111.195) < 0.01);
    assert.ok(Number.isFinite(distanceKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 180 })));
});
test('property map links prefer the exact pin and reject unsafe legacy URLs', () => {
    assert.equal(propertyMapLink(listings[0]), 'https://www.google.com/maps/search/?api=1&query=7.1,125.6');
    assert.equal(propertyMapLink({ ...listings[1], mapUrl: 'https://maps.app.goo.gl/Abc123' }), 'https://maps.app.goo.gl/Abc123');
    assert.equal(propertyMapLink({ ...listings[1], mapUrl: 'javascript:alert(1)' }), null);
    assert.equal(propertyMapLink({ ...listings[1], mapUrl: 'https://www.google.com.evil.test/maps' }), null);
    assert.equal(propertyMapLink(listings[1]), null);
});
